// データ構造と指標の実験室（model: data。stats2-course の issue 673。渡辺さん 2026-12-04 の設計：起き方は「動かす」と「取る」）。
// 動かす：決まったデータ（場面の数）を学ぶ人が動かし、元のデータと動かしたあとを並べる。乱数を使わないので結果は計算でちょうど決まり、
//   照らしは主張（④-61〜68）の式で出した理論の値で決める。実験の側の値は、動かしたデータから記述統計（engine の describe.ts）で計算し直す。
// 取る：形の違う母集団（正規・指数）から同じ人数ずつ取り、母集団の μ・σ で標準化した値が 2 以上の人数を数える（反例：同じ z でも形で割合が違う）。
// 問いの形：median（いちばん大きい値を動かしたときの中央値の範囲）・pool（2つの店を合わせた平均）・center（ずれの2乗の和が最小になる c）・
//   scale（全部を2倍）・zcap（1日だけを大きくしたときの z）・cv（℃ を K に直したときの変動係数）・break:<反例>（形の違う待ち時間）。
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  anyOut,
  countBand,
  createRandom,
  cvOf,
  dataMean,
  dataMedian,
  dataSd,
  dataVar,
  normal,
  normalCdf,
  sumAbsAbout,
  sumSqAbout,
  zBound,
  zScores,
} from "@math-lab/engine";
import { FoundContext, Keys, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import { VerdictHead } from "./probParts";
import s from "./Experiment.module.css";

export type DataTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
type CatalogItem = {
  id: string;
  title: string;
  finds?: string;
  concept: string;
  related?: string[];
  predict?: string;
  operate?: string;
  judge?: string;
  open?: string;
  retired?: boolean;
};
type DataBreak = {
  id: string;
  name: string;
  breaks: string;
  /** shape：形の違う母集団（指数分布。平均と標準偏差がどちらも mean）から取る。比べる側は平均・標準偏差の違う2つの正規分布 */
  mechanism: { kind: "shape"; mean: number };
  concept?: string;
  text: string;
  story?: string;
};
export type DataDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "data";
  themes: DataTheme[];
  counterexamples?: DataBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type DataForm = "median" | "pool" | "center" | "scale" | "zcap" | "cv";
export const DATA_FORMS: readonly DataForm[] = ["median", "pool", "center", "scale", "zcap", "cv"];

/** 問いごとの場面の数（予測で聞く条件。観察で動かしても照らしは変えない） */
const BUY = [1, 1, 2, 2, 2, 3, 3, 4, 5, 17]; // 10人の購入額（千円）
const BUY_LO = 0,
  BUY_HI = 100;
const SHOP_A = [2, 3, 3, 4]; // 4人の店（千円）
const SHOP_B = [4, 5, 5, 6, 4, 5, 5, 6, 4, 5, 5, 6, 4, 5, 5, 6]; // 16人の店（千円）
const B5 = [4, 7, 10, 13, 16]; // 売場B の5日（個）
const Z_BASE = [10, 10, 10, 10]; // 4日が同じ 10 個
const Z_ASK = 100; // 残り1日を 100 個にしたときを聞く
const TEMPS = [10, 15, 20, 25, 30]; // 5日の気温（℃）
const KELVIN = 273.15;
/** 反例（取る）：待ち時間。条件どおりの2つ（平均・標準偏差の違う正規分布）と、形の違う指数分布 */
const NORM_A = { mu: 30, sd: 5 };
const NORM_B = { mu: 12, sd: 2 };

const fmt = (v: number, d = 2) => String(Number(v.toFixed(d)));
const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;
const PHI2 = 0.022750131948179195; // 標準正規分布で z≧2 の確率（1−Φ(2)）
/** 山の形（正規分布）と指数分布（平均＝標準偏差）で、z 以上の割合がちょうど等しくなる z（1−Φ(z)＝e^(−(1＋z))。二分法）。
 *  文に書き写さない（stats2-course の issue 698） */
const CROSS = (() => {
  let lo = 0.5,
    hi = 2;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (1 - normalCdf(m) > Math.exp(-(1 + m))) lo = m;
    else hi = m;
  }
  return { z: (lo + hi) / 2, p: Math.exp(-(1 + (lo + hi) / 2)) };
})();

/** 点の図：値を点で（同じ値は上に積む）、平均を▲、中央値を縦の線で。lo〜hi は横の窓（2つ並べる図は同じ窓にする） */
function Dots({
  xs,
  lo,
  hi,
  label,
  testid,
  mark,
  cLine,
}: {
  xs: number[];
  lo: number;
  hi: number;
  label: string;
  testid: string;
  mark?: number;
  /** 真ん中 c の位置（B-01）。点線で描く */
  cLine?: number;
}) {
  const W = 320,
    H = 96,
    B = 62,
    L = 10,
    R = 10;
  const X = (v: number) => L + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * (W - L - R);
  const lv = new Map<number, number>();
  const lev = xs.map((x) => {
    const n = lv.get(x) ?? 0;
    lv.set(x, n + 1);
    return n;
  });
  // 同じ値は上に積む。全部の点が図に入るよう、積む間を高さに合わせて詰める（黙って切らない。docs/rollout.md 6）
  const top = Math.max(1, ...lev);
  const gap = Math.min(9, (B - 8) / top);
  const m = xs.length ? dataMean(xs) : 0,
    med = xs.length ? dataMedian(xs) : 0;
  const out = xs.filter((x) => x < lo || x > hi).length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid={testid}>
      <line x1={L} x2={W - R} y1={B + 6} y2={B + 6} className={s.base} />
      <line x1={X(med)} x2={X(med)} y1={6} y2={B + 6} className={s.dtMedian} />
      {xs.map((x, i) => (
        <circle key={i} cx={X(x)} cy={B - lev[i]! * gap} r={4} className={mark === i ? s.dtDotOn : s.dtDot} />
      ))}
      <path d={`M${X(m)},${B + 8}l-5,8h10z`} className={s.dtMean} />
      {cLine !== undefined && (
        <line x1={X(cLine)} x2={X(cLine)} y1={6} y2={B + 6} className={s.dtC} data-testid={`${testid}-c`} />
      )}
      <text x={L} y={H - 4} className={s.tick}>
        {r2(lo)}
      </text>
      <text x={W - R} y={H - 4} textAnchor="end" className={s.tick}>
        {r2(hi)}
        {out > 0 ? `（枠の外 ${out} 個）` : ""}
      </text>
    </svg>
  );
}

/** 取る（反例）を起こし続けるフック。1人ずつ待ち時間を取り、母集団の μ・σ で標準化して 2 以上かを数える */
function useDraws(make: (rng: ReturnType<typeof createRandom>) => number, mu: number, sd: number, seed: number) {
  const rng = useRef(createRandom(seed));
  const [n, setN] = useState(0);
  const [hit, setHit] = useState(0);
  const { start, stop } = useRunner();
  const draw = (m: number) => {
    let h = 0;
    for (let i = 0; i < m; i++) if ((make(rng.current) - mu) / sd >= 2) h++;
    setN((c) => c + m);
    setHit((c) => c + h);
  };
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (c: number) => {
    stop();
    if (c <= 10 || reduced()) return draw(c);
    let done = 0;
    const per = Math.ceil(c / 10);
    start(() => {
      const m = Math.min(per, c - done);
      done += m;
      draw(m);
      return done >= c;
    }, 45);
  };
  const clear = () => {
    stop();
    rng.current = createRandom(seed);
    setN(0);
    setHit(0);
  };
  return { n, hit, run, clear };
}

type QProps = { def: DataDef; item?: CatalogItem; seed?: number; onBack?: () => void };

export function DataQ({ def, item, seed, onBack, form, cx }: QProps & { form: DataForm | "break"; cx?: DataBreak }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  // 動かす操作の値（問いごと）。予測で聞いた条件は定数（照らしはこちらで決める）
  const [t, setT] = useState(BUY[BUY.length - 1]!); // median：いちばん大きい額
  const [seen, setSeen] = useState<[number, number]>([dataMedian(BUY), dataMedian(BUY)]); // median：動かした間の中央値の最小・最大
  const [nB, setNB] = useState(SHOP_B.length); // pool：16人の店の人数（観察で動かす）
  const [c, setC] = useState(dataMedian(BUY)); // center：真ん中 c
  const [a, setA] = useState(1); // scale：掛ける数
  const [x5, setX5] = useState(20); // zcap：5日目
  const [kelvin, setKelvin] = useState(false); // cv：K に直したか
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const mean0 = cx?.mechanism.mean ?? 10;
  const expo = (r: ReturnType<typeof createRandom>) => -mean0 * Math.log(1 - r.next());
  const DA = useDraws((r) => NORM_A.mu + NORM_A.sd * normal(r), NORM_A.mu, NORM_A.sd, seed0);
  const DB = useDraws((r) => NORM_B.mu + NORM_B.sd * normal(r), NORM_B.mu, NORM_B.sd, seed0 + 1);
  const DE = useDraws(expo, mean0, mean0, seed0 + 2);
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setT(BUY[BUY.length - 1]!);
      setSeen([dataMedian(BUY), dataMedian(BUY)]);
      setNB(SHOP_B.length);
      setC(dataMedian(BUY));
      setA(1);
      setX5(20);
      setKelvin(false);
      DA.clear();
      DB.clear();
      DE.clear();
    }
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };
  const unit = form === "zcap" || form === "scale" ? "個" : form === "cv" ? "" : "千円";

  // ---- 理論の値（主張の式から。実験の側は動かしたデータから記述統計で計算し直す） ----
  const withT = (v: number) => [...BUY.slice(0, -1), v];
  // ④-65 の場面の式：17 千円の客の額 t で、中央値は t≦2 なら 2、2＜t＜3 なら (2＋t)÷2、t≧3 なら 2.5（並べた5番目と6番目）
  const medianAt = (v: number) => {
    const r = [...BUY.slice(0, -1)].sort((p, q) => p - q);
    const a5 = r[4]!,
      b6 = r[5]!;
    return v <= a5 ? (r[3]! >= v ? (r[3]! + a5) / 2 : (v + a5) / 2) : v < b6 ? (a5 + v) / 2 : (a5 + b6) / 2;
  };
  // ④-65：1つの値 t をどこへ動かしても、中央値は残りの値の中の、真ん中の2つにはさまれる。0〜100 での範囲を総当たりで（刻み 0.5）
  const medRange = (() => {
    let lo = Infinity,
      hi = -Infinity;
    for (let v = BUY_LO; v <= BUY_HI; v += 0.5) {
      const m = dataMedian(withT(v));
      lo = Math.min(lo, m);
      hi = Math.max(hi, m);
    }
    return [lo, hi] as const;
  })();
  const poolTheory =
    (SHOP_A.length * dataMean(SHOP_A) + SHOP_B.length * dataMean(SHOP_B)) / (SHOP_A.length + SHOP_B.length); // ④-66
  const centerTheory = dataMean(BUY); // ④-61
  const scaleV = 4 * dataVar(B5), // ④-63：分散は a²＝4 倍、標準偏差は |a|＝2 倍
    scaleS = 2 * dataSd(B5);
  const zTheory = zBound(5); // ④-68：4日が等しいとき、5日目の z はちょうど √(n−1)
  const cvC = cvOf(TEMPS),
    cvK = cvOf(TEMPS.map((x) => x + KELVIN)); // ④-64
  const pExpo = Math.exp(-3); // 指数分布で平均＋2σ（＝3×平均）を超える確率

  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "median": {
        const rest = BUY.slice(0, -1);
        const c0 = `${fmt(Math.min(...rest))}〜${fmt(Math.max(...rest))} 千円の間だけ動く`,
          c1 = `${fmt(medRange[0])}〜${fmt(medRange[1])} 千円の間だけ動く`,
          c2 = `${fmt(dataMedian(BUY))} 千円のまま動かない`,
          c3 = "額といっしょに、いくらでも動く";
        return {
          ask: `10人の購入額（千円）は ${BUY.join("・")}。${BUY.at(-1)} 千円の客の額を、${BUY_LO} から ${BUY_HI} 千円まで動かす。中央値は？（いまの中央値は ${fmt(dataMedian(BUY))} 千円）`,
          choices: [c0, c1, c2, c3],
          answer: medRange[1] > medRange[0] ? c1 : c2,
        };
      }
      case "pool": {
        const cs = [3.4, 4.0, 4.6, 5.0].map((v) => `${v.toFixed(1)} 千円`);
        return {
          ask: `4人の店の購入額は平均 ${fmt(dataMean(SHOP_A))} 千円、16人の店は平均 ${fmt(dataMean(SHOP_B))} 千円。2つの店の 20 人を合わせると、平均は？`,
          choices: cs,
          answer: cs.find((x) => Math.abs(parseFloat(x) - poolTheory) < 0.05) ?? cs[2]!,
        };
      }
      case "center": {
        const cs = [2, 2.5, 4].map((v) => `${v.toFixed(1)} 千円`);
        return {
          ask: `10人の購入額（千円）は ${BUY.join("・")}。真ん中を c と決めて、それぞれの額と c の差を2乗して足す（Σ(x−c)²）。この和がいちばん小さくなる c は？`,
          choices: cs,
          answer: cs.find((x) => Math.abs(parseFloat(x) - centerTheory) < 0.05) ?? cs[2]!,
        };
      }
      case "scale": {
        const v0 = dataVar(B5),
          s0 = dataSd(B5);
        const c1 = `分散 ${fmt(2 * v0, 1)}・標準偏差 ${(2 * s0).toFixed(2)}`,
          c2 = `分散 ${fmt(scaleV, 1)}・標準偏差 ${scaleS.toFixed(2)}`,
          c3 = `分散 ${fmt(scaleV, 1)}・標準偏差 ${(4 * s0).toFixed(2)}`;
        return {
          ask: `売場B の5日の販売数（個）は ${B5.join("・")}。いまのデータの分散（n で割る）は ${fmt(v0, 1)}、データの標準偏差 S は ${s0.toFixed(2)}。全部の値を2倍にすると？`,
          choices: [c1, c2, c3],
          answer: c2,
        };
      }
      case "zcap": {
        const big = [...Z_BASE, Z_ASK];
        const wrongOld = (Z_ASK - dataMean(big)) / dataSd([...Z_BASE, 20]); // 20 個のときの標準偏差で割り続けた取り違え
        const c1 = `${zTheory.toFixed(1)} のまま`,
          c2 = `約 ${Math.round(wrongOld)}`,
          c3 = `約 ${Math.round(Z_ASK - dataMean(big))}`;
        return {
          ask: `5日の販売数（個）のうち4日が ${Z_BASE[0]} 個。残り1日が 20 個なら、その日の z（データの標準偏差 S〔n で割る分散の平方根〕で割った z）は ${zScores(
            [...Z_BASE, 20],
          )
            .at(-1)!
            .toFixed(1)}。残り1日を ${Z_ASK} 個にすると、その日の z は？`,
          choices: [c1, c2, c3],
          answer: c1,
        };
      }
      case "cv": {
        const c1 = "大きくなる",
          c2 = "小さくなる",
          c3 = "変わらない";
        return {
          ask: `5日の最高気温は ${TEMPS.join("・")}℃。変動係数（s÷平均。s は不偏分散の平方根）は ${cvC.toFixed(3)}。同じ5日を K（絶対温度。℃ に ${KELVIN} を足す）で表すと、変動係数は？`,
          choices: [c1, c2, c3],
          answer: cvK < cvC - 1e-9 ? c2 : cvK > cvC + 1e-9 ? c1 : c3,
        };
      }
      case "break": {
        const c1 = "約 2 人",
          c2 = "約 5 人",
          c3 = "約 16 人";
        return {
          ask: `窓口C の待ち時間は指数分布（平均 ${mean0} 分・標準偏差 ${mean0} 分。すぐ終わる人が多く、ときどき長く待つ人がいる形）に従う。平均＋標準偏差2つ分（${mean0 * 3} 分）以上待つのは、100 人あたり？（比べる側：形が山〔正規分布〕の窓口A〔平均 ${NORM_A.mu} 分・標準偏差 ${NORM_A.sd} 分〕と窓口B〔平均 ${NORM_B.mu} 分・標準偏差 ${NORM_B.sd} 分〕）`,
          choices: [c1, c2, c3],
          answer: pExpo * 100 > 3.5 && pExpo * 100 < 10 ? c2 : pExpo * 100 <= 3.5 ? c1 : c3,
        };
      }
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);

  // ---- 動かしたデータ（実験の側） ----
  const cur = (() => {
    switch (form) {
      case "median":
        return withT(t);
      case "pool":
        return [...SHOP_A, ...SHOP_B.slice(0, nB)];
      case "center":
        return BUY;
      case "scale":
        return B5.map((x) => a * x);
      case "zcap":
        return [...Z_BASE, x5];
      case "cv":
        return kelvin ? TEMPS.map((x) => x + KELVIN) : TEMPS;
      default:
        return [];
    }
  })();
  const base = (() => {
    switch (form) {
      case "median":
      case "center":
        return BUY;
      case "pool":
        return SHOP_A;
      case "scale":
        return B5;
      case "zcap":
        return [...Z_BASE, 20];
      case "cv":
        return TEMPS;
      default:
        return [];
    }
  })();
  // 横の窓は問いの条件から決めて、動かした結果では動かさない（docs/rollout.md 6）
  const range = (
    {
      median: [BUY_LO, BUY_HI],
      pool: [0, 8],
      center: [0, 20],
      scale: [0, 3 * Math.max(...B5)],
      zcap: [0, 200],
      cv: [0, 320],
      break: [0, 1],
    } as Record<DataForm | "break", [number, number]>
  )[form];
  const word = form === "scale" || form === "zcap" || form === "cv" ? "日" : "人";
  const setTSeen = (v: number) => {
    setT(v);
    const m = dataMedian(withT(v));
    setSeen(([l, h]) => [Math.min(l, m), Math.max(h, m)]);
  };
  const slider = (
    label: string,
    v: number,
    set: (x: number) => void,
    min: number,
    max: number,
    step: number,
    testid: string,
  ) => (
    <label className={s.dtSlider}>
      <span>{label}</span>
      <b>{fmt(v, 2)}</b>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        aria-label={label}
        data-testid={testid}
        onChange={(e) => {
          haptic();
          set(Number(e.target.value));
        }}
      />
    </label>
  );
  const ctrl = (() => {
    switch (form) {
      case "median":
        return slider(`${BUY.at(-1)} 千円の客の額（千円）`, t, setTSeen, BUY_LO, BUY_HI, 0.5, "dt-t");
      case "pool":
        return slider(
          "16人の店から入れる人数（4人ずつ）",
          nB,
          (v) => setNB(Math.round(v / 4) * 4),
          0,
          SHOP_B.length,
          4,
          "dt-nb",
        );
      case "center":
        return slider("真ん中 c（千円）", c, setC, 0, 8, 0.1, "dt-c");
      case "scale":
        return slider("全部に掛ける数 a", a, setA, 1, 3, 0.5, "dt-a");
      case "zcap":
        return slider("5日目の販売数（個）", x5, (v) => setX5(Math.round(v)), 0, 200, 1, "dt-x5");
      case "cv":
        return (
          <div className={s.two}>
            <button
              type="button"
              className={kelvin ? s.secondary : s.primary}
              onClick={() => setKelvin(false)}
              data-testid="dt-celsius"
            >
              ℃ で見る
            </button>
            <button
              type="button"
              className={kelvin ? s.primary : s.secondary}
              onClick={() => setKelvin(true)}
              data-testid="dt-kelvin"
            >
              K に直す（＋{KELVIN}）
            </button>
          </div>
        );
      default:
        return null;
    }
  })();
  const summary = (xs: number[]) =>
    form === "center"
      ? `Σ(x−c)²＝${fmt(sumSqAbout(xs, c), 1)}・Σ|x−c|＝${fmt(sumAbsAbout(xs, c), 1)}`
      : form === "zcap"
        ? `平均 ${fmt(dataMean(xs))}・S ${fmt(dataSd(xs))}・最後の日の z＝${fmt(zScores(xs).at(-1)!, 3)}`
        : form === "cv"
          ? `平均 ${fmt(dataMean(xs))}・s ${fmt(Math.sqrt(dataVar(xs) * (xs.length / (xs.length - 1))))}・変動係数 ${fmt(cvOf(xs), 3)}`
          : form === "scale"
            ? `平均 ${fmt(dataMean(xs))}・分散（n で割る）${fmt(dataVar(xs))}・標準偏差 ${fmt(dataSd(xs))}`
            : `平均 ${fmt(dataMean(xs))}・中央値 ${fmt(dataMedian(xs))}`;
  const dataCard = (xs: number[], name: string, testid: string, mark?: number) => (
    <section className={s.card} key={testid}>
      <p className={s.h}>
        {name}
        <span className={s.muted}>
          　{xs.length} {word}
        </span>
      </p>
      <Dots
        xs={xs}
        lo={range[0]}
        hi={range[1]}
        label={`${name}の点の図`}
        testid={`${testid}-dots`}
        mark={mark}
        cLine={form === "center" ? c : undefined}
      />
      <Keys
        items={[
          ["●", "値"],
          ["▲", "平均"],
          ["縦の線", "中央値"],
          ...(form === "center" ? [["点線", "c"] as const] : []),
        ]}
      />
      <p className={s.muted} data-testid={`${testid}-sum`}>
        {summary(xs)}
      </p>
    </section>
  );

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="dt-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="dt-pred">
            {ch.choices.map((d, i) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={guess === i}
                onClick={() => {
                  haptic();
                  setGuess(i);
                }}
              >
                {d}
              </button>
            ))}
          </div>
        </section>
      </>
    );
    cta = (
      <button
        type="button"
        className={s.primary}
        disabled={guess === undefined}
        onClick={() => go(1)}
        data-testid="dt-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : form === "break" ? "この予測で取ってみる" : "この予測で動かしてみる"}
      </button>
    );
  } else if (stage === 1 && form !== "break") {
    const label: Record<DataForm, [string, string]> = {
      median: ["元のデータ", `${BUY.at(-1)} 千円の客の額を動かしたあと`],
      pool: ["4人の店だけ", "2つの店を合わせたあと"],
      center: ["10人の購入額", "10人の購入額（c を動かす）"],
      scale: ["元のデータ", `全部を ${fmt(a, 1)} 倍したあと`],
      zcap: ["5日目が 20 個", "5日目を動かしたあと"],
      cv: ["℃ のデータ", kelvin ? "K に直したあと" : "（K に直すボタンを押す）"],
    };
    const [n1, n2] = label[form as DataForm];
    const mark = form === "median" ? BUY.length - 1 : form === "zcap" ? 4 : undefined;
    body = (
      <>
        {form !== "center" && dataCard(base, n1, "dt-h1", mark)}
        {dataCard(cur, n2, "dt-h2", mark)}
        <section className={s.card}>{ctrl}</section>
        <p className={s.muted}>乱数を使わないので、同じように動かせば何度やっても同じ結果になる</p>
      </>
    );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="dt-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    const H = Math.min(DA.n, DB.n, DE.n);
    const card3 = (D: ReturnType<typeof useDraws>, name: string, testid: string) => (
      <section className={s.card} key={testid}>
        <p className={s.h}>
          {name}
          <span data-testid={testid} style={{ whiteSpace: "nowrap" }}>
            　{D.n.toLocaleString()} 人
          </span>
        </p>
        <p className={s.muted} data-testid={`${testid}-hit`}>
          平均＋標準偏差2つ分以上：{D.hit.toLocaleString()} 人
          {D.n ? `（100 人あたり ${fmt((D.hit / D.n) * 100, 1)} 人）` : ""}
        </p>
      </section>
    );
    body = (
      <>
        {card3(DA, `窓口A（山の形。平均 ${NORM_A.mu} 分・標準偏差 ${NORM_A.sd} 分）`, "dt-h1")}
        {card3(DB, `窓口B（山の形。平均 ${NORM_B.mu} 分・標準偏差 ${NORM_B.sd} 分）`, "dt-h2")}
        {card3(DE, `${cx?.name ?? "窓口C"}（平均 ${mean0} 分・標準偏差 ${mean0} 分）`, "dt-h3")}
      </>
    );
    const runAll = (k: number) => [DA, DB, DE].forEach((D) => D.run(k));
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runAll(1)} data-testid="dt-run-1">
            1 人ずつ
          </button>
          <button type="button" className={s.primary} onClick={() => runAll(1000)} data-testid="dt-run-1000">
            ▶ 1000 人ずつ
          </button>
        </div>
        <button type="button" className={s.next} disabled={H < 100} onClick={() => go(2)} data-testid="dt-to-observe">
          {H < 100 ? `あと ${100 - H} 人で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    // 観察でつまみを問いの条件から動かしたら、答え合わせは最初の問いの条件のものと書く（stats2-course の issue 689。⑦ の 2）
    const away =
      form === "pool"
        ? { moved: nB !== SHOP_B.length, cond: `${SHOP_B.length}人の店の全員` }
        : form === "scale"
          ? { moved: a !== 2, cond: "全部を 2 倍" }
          : form === "zcap"
            ? { moved: x5 !== 20, cond: "5日目が 20 個" }
            : { moved: false, cond: "" };
    const theory = (() => {
      switch (form) {
        case "median":
          return `中央値は ${fmt(medRange[0])}〜${fmt(medRange[1])} 千円の間だけ動く（平均は ${fmt(dataMean(withT(BUY_LO)))} から ${fmt(dataMean(withT(BUY_HI)))} 千円まで動く）`;
        case "pool":
          return `合わせた平均は、人数で重みを付けた平均 (4×${fmt(dataMean(SHOP_A))}＋16×${fmt(dataMean(SHOP_B))})÷20＝${fmt(poolTheory)} 千円`;
        case "center":
          return `Σ(x−c)² がいちばん小さくなるのは c＝平均＝${fmt(centerTheory)} 千円`;
        case "scale":
          return `分散は 2²＝4 倍の ${fmt(scaleV, 1)}、標準偏差は 2 倍の ${fmt(scaleS, 2)}`;
        case "zcap":
          return `4日が等しいとき、5日目の z（S で割る）はいつもちょうど √(5−1)＝${fmt(zTheory, 1)}`;
        case "cv":
          return `変動係数は ${fmt(cvC, 3)} から ${fmt(cvK, 3)} に小さくなる`;
        case "break":
          return `100 人あたり、窓口A・B は約 ${fmt(PHI2 * 100, 1)} 人、窓口C は約 ${fmt(pExpo * 100, 1)} 人`;
      }
    })();
    const tile = (id: string, name: string, got: string, th: string) => (
      <div data-testid={id} key={id}>
        {name}
        <b>{got}</b>
        <i>理論 {th}</i>
      </div>
    );
    let tiles: ReactNode[] = [];
    let band: ReactNode = null;
    let note = "";
    switch (form) {
      case "median":
        tiles = [
          tile(
            "dt-got-1",
            `いまの中央値（${fmt(t)} 千円のとき）`,
            `${fmt(dataMedian(cur))} 千円`,
            `${fmt(medianAt(t))} 千円`,
          ),
          tile(
            "dt-got-2",
            `いまの平均（${fmt(t)} 千円のとき）`,
            `${fmt(dataMean(cur))} 千円`,
            `${fmt((BUY.slice(0, -1).reduce((p, q) => p + q, 0) + t) / BUY.length)} 千円`,
          ),
        ];
        note = `つまみで見た中央値の範囲：${fmt(seen[0])}〜${fmt(seen[1])} 千円（0〜100 千円で動ける範囲は ${fmt(medRange[0])}〜${fmt(medRange[1])} 千円。つまみを 2 千円より左まで動かすと、見た範囲が広がる）`;
        break;
      case "pool":
        tiles = [
          tile(
            "dt-got-1",
            `合わせた平均（${cur.length} 人をまとめて計算）`,
            `${fmt(dataMean(cur))} 千円`,
            `${fmt((SHOP_A.length * dataMean(SHOP_A) + (nB ? nB * dataMean(SHOP_B.slice(0, nB)) : 0)) / (SHOP_A.length + nB))} 千円（人数の重み）`,
          ),
        ];
        break;
      case "center":
        tiles = [
          tile(
            "dt-got-1",
            `いまの c＝${fmt(c, 1)} での Σ(x−c)²`,
            fmt(sumSqAbout(BUY, c), 1),
            `${fmt(sumSqAbout(BUY) + BUY.length * (centerTheory - c) ** 2, 1)}（${fmt(sumSqAbout(BUY), 1)}＋10×(${fmt(centerTheory)}−c)²）`,
          ),
        ];
        note = `いちばん小さいのは c＝${fmt(centerTheory)}（平均）で ${fmt(sumSqAbout(BUY), 1)}。いまの c での Σ|x−c| は ${fmt(sumAbsAbout(BUY, c), 1)}（いちばん小さいのは c が 2〜3 のとき〔中央値の側〕で ${fmt(sumAbsAbout(BUY, dataMedian(BUY)), 1)}）`;
        break;
      case "scale":
        tiles = [
          tile("dt-got-1", `分散（${fmt(a, 1)} 倍したデータ）`, fmt(dataVar(cur), 2), fmt(a * a * dataVar(B5), 2)),
          tile("dt-got-2", "標準偏差", fmt(dataSd(cur), 2), fmt(a * dataSd(B5), 2)),
        ];
        break;
      case "zcap":
        tiles = [
          tile(
            "dt-got-1",
            `5日目＝${x5} 個の z`,
            dataSd(cur) > 0 ? fmt(zScores(cur).at(-1)!, 3) : "決まらない",
            x5 === Z_BASE[0] ? "決まらない（5日とも同じ値）" : fmt(Math.sign(x5 - Z_BASE[0]!) * zTheory, 3),
          ),
        ];
        break;
      case "cv":
        tiles = [
          tile("dt-got-1", "℃ の変動係数", fmt(cvOf(TEMPS), 3), fmt(cvC, 3)),
          tile("dt-got-2", "K の変動係数", fmt(cvOf(TEMPS.map((x) => x + KELVIN)), 3), fmt(cvK, 3)),
        ];
        break;
      case "break": {
        const rows = [
          { D: DA, p: PHI2, name: "窓口A" },
          { D: DB, p: PHI2, name: "窓口B" },
          { D: DE, p: pExpo, name: cx?.name ?? "窓口C" },
        ];
        tiles = rows.map((r, i) =>
          tile(
            `dt-rate-${i + 1}`,
            `${r.name}：100 人あたり`,
            r.D.n ? `${fmt((r.D.hit / r.D.n) * 100, 1)} 人` : "—",
            `${fmt(r.p * 100, 1)} 人`,
          ),
        );
        const lines = rows
          .filter((r) => r.D.n > 0)
          .map((r) => {
            const b = countBand(r.D.n, r.p);
            const f = (k: number) => fmt((k / r.D.n) * 100, 1);
            return {
              text: `${r.name}：100 人あたり ${f(b.lo)}〜${f(b.hi)} 人（入る確率 ${pct1(b.prob)}）`,
              out: 1 - b.prob,
            };
          });
        if (lines.length)
          band = (
            <p className={s.muted} data-testid="dt-band">
              {`理論どおりでも、取るたびに揺れる。いまの各 ${Math.min(DA.n, DB.n, DE.n).toLocaleString()} 人なら、ふつうはこの範囲（二項分布から。${lines.length} 行は別々に取るので、どれかが外に出るのは約 ${pct1(
                anyOut(
                  lines.map((l) => l.out),
                  false,
                ),
              )}）：`}
              {lines.map((l) => (
                <span key={l.text} className={s.bandLine}>
                  {l.text}
                </span>
              ))}
            </p>
          );
        break;
      }
    }
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <VerdictHead moved={away.moved} cond={away.cond} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（理論：{theory}）。予測は「
          {ch.choices[guess!]}」。
        </div>
        <div className={s.tiles}>{tiles}</div>
        {band ?? (
          <p className={s.muted} data-testid="dt-band">
            乱数を使わないので揺れはない。タイルの値は動かしたデータから計算し直した値、理論は同じ条件を性質の式で出した値で、同じ条件ならちょうど一致する
          </p>
        )}
        {note && (
          <p className={s.muted} data-testid="dt-note">
            {note}
          </p>
        )}
        {form !== "break" && <section className={s.card}>{ctrl}</section>}
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜそうなる？ 理由を考える
      </button>
    );
  } else {
    const steps: string[] = (() => {
      switch (form) {
        case "median":
          return [
            "中央値は、小さい順に並べた真ん中の値（10人なら5番目と6番目の平均）",
            `いちばん多い額をどれだけ大きくしても、並べた順の最後に来るだけで、5番目と6番目は ${BUY[4]}・${BUY[5]} 千円のまま。だから中央値は ${fmt(dataMedian(BUY))} 千円から動かない`,
            `小さくしていくと、並べた中での位置が変わる。この客の額を t として、t が ${BUY[5]} 以上なら中央値は ${fmt(dataMedian(BUY))}、${BUY[4]} と ${BUY[5]} の間なら (${BUY[4]}＋t)÷2、${BUY[4]} 以下なら ${BUY[4]} になる`,
            "平均は全部の額を足して割るので、1人の額の変化がそのまま 1/10 ずつ効き、いくらでも動く",
            `題の問いへの答え：${fmt(medRange[0])}〜${fmt(medRange[1])} 千円の間だけ動く（外れた1人に引っぱられにくいのが中央値）`,
          ];
        case "pool":
          return [
            "合わせた平均は、20 人全部の額の合計を 20 で割る",
            `合計は 4人の店が 4×${fmt(dataMean(SHOP_A))}＝${fmt(4 * dataMean(SHOP_A))}、16人の店が 16×${fmt(dataMean(SHOP_B))}＝${fmt(16 * dataMean(SHOP_B))}。足して ${fmt(4 * dataMean(SHOP_A) + 16 * dataMean(SHOP_B))}`,
            `だから ${fmt(4 * dataMean(SHOP_A) + 16 * dataMean(SHOP_B))}÷20＝${fmt(poolTheory)}。2つの平均の真ん中（${((dataMean(SHOP_A) + dataMean(SHOP_B)) / 2).toFixed(1)}）ではなく、人の多い店の平均に寄る（人数で重みを付けた平均）`,
            "観察で16人の店から入れる人数を4人ずつ減らすと（どの4人も平均 5 千円）、合わせた平均は 4人の店の平均 3 千円の方へ動く。重みが人数だから",
            `題の問いへの答え：${fmt(poolTheory)} 千円`,
          ];
        case "center":
          return [
            `Σ(x−c)² は、Σ(x−x̄)²＋n(x̄−c)² と2つに分けられる（x̄ は平均 ${fmt(centerTheory)}）`,
            "前の項は c によらない。後ろの項 n(x̄−c)² は c＝x̄ のときだけ 0 になり、ほかでは正。だから和がいちばん小さいのは c が平均のとき",
            `差の絶対値の和 Σ|x−c| なら、いちばん小さくなるのは中央値（この10人なら 2〜3 千円のどこでも）。2乗で測ると、平均から遠い 17 千円の客が強く効く`,
            "分散を「平均からのずれの2乗」で測る理由の1つは、平均がこの和をいちばん小さくする真ん中だから",
            `題の問いへの答え：c＝${fmt(centerTheory)} 千円（平均）`,
          ];
        case "scale":
          return [
            "全部を2倍すると、平均も2倍になり、平均からのずれ（偏差）もちょうど2倍になる",
            "分散は偏差の2乗の平均なので、2²＝4 倍になる",
            "標準偏差は分散の平方根なので、√4＝2 倍。元の単位に戻した量なので、値と同じ倍率で伸びる",
            "全部に同じ数を足すと、平均は動くが偏差は変わらないので、分散と標準偏差は変わらない（足し算で変動係数が変わることは E-02「気温（℃）の変動係数を、K（絶対温度）に直すと？」で確かめる）",
            `題の問いへの答え：分散 ${fmt(scaleV, 1)}・標準偏差 ${scaleS.toFixed(2)}`,
          ];
        case "zcap":
          return [
            "5日目を大きくすると、5日目と平均の差（分子）も大きくなるが、平均も標準偏差 S（分母）も一緒に大きくなる",
            "残り4日の値 10 と5日目の差を d とすると、平均は 10＋d÷5 なので、5日目の偏差は 4d÷5、S は 2|d|÷5。だから z＝(4d÷5)÷(2|d|÷5) は、d が正ならいつもちょうど 2（負なら −2）",
            `5つの値の z は、S で割るなら √(5−1)＝2 を超えられない（s で割るなら (5−1)/√5≒${fmt(zBound(5, "s"), 2)}）。4日が等しいとき、ちょうどその上限に届く`,
            `4日が等しくないと、5日目の z は 2 より小さくなる（たとえば 8・10・10・12 と 100 なら ${fmt(zScores([8, 10, 10, 12, 100]).at(-1)!, 3)}）。「z が 2 を超えたら珍しい」という目安は、データが少ないと届かない`,
            `題の問いへの答え：${zTheory.toFixed(1)} のまま`,
          ];
        case "cv":
          return [
            `℃ を K に直すと、どの値にも ${KELVIN} を足すことになる`,
            `全部に同じ数を足すと、標準偏差 s は変わらないが、平均は ${KELVIN} だけ大きくなる`,
            `変動係数は s÷平均なので、分母だけが大きくなって小さくなる（${fmt(cvC, 3)} → ${fmt(cvK, 3)}）`,
            "℃ の0は「温度がない」ではないので、平均で割った比に意味がない。変動係数は、0 に意味がある量（長さ・重さ・金額・個数）で比べる",
            "題の問いへの答え：小さくなる",
          ];
        case "break":
          return [
            `窓口A と B は、平均も標準偏差も違うが、どちらも山の形（正規分布）。山の形どうしは、ずらして伸ばすと重なるので、標準化した値 z の分かれ方が同じになり、z≧2 の割合はどちらも約 ${fmt(PHI2 * 100, 1)}%`,
            `窓口C（${cx?.name ?? ""}）は形が違う。すぐ終わる人が多く、右に長い裾がある。平均＋2σ＝${mean0 * 3} 分以上は e^(−3)≒${fmt(pExpo * 100, 1)}%`,
            "崩れているのは「2つの分布が、ずらして伸ばすと重なる（1次式で同じ分布）」という条件。同じ z でも、どれだけ珍しいかは分布の形で決まる",
            `形が違っても、ちょうど同じ割合になる所もある（z が約 ${fmt(CROSS.z, 2)} では、山の形も窓口C も約 ${fmt(CROSS.p * 100, 1)}%）。どこでも違うわけではないので、割合を言うときはその分布で確かめる`,
            `題の問いへの答え：同じとは限らない。山の形どうしなら約 ${fmt(PHI2 * 100, 1)}%、窓口C は約 ${fmt(pExpo * 100, 1)}%（100 人あたり約 ${Math.round(pExpo * 100)} 人）`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="dt-reason">
        <p className={s.h}>なぜそうなる？</p>
        <ol className={s.steps}>
          {steps.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ol>
      </section>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(0)}>
        もう一度予測する
      </button>
    );
  }
  void unit;
  return (
    <LabShell
      title={def.title}
      question={item?.title ?? def.question}
      stage={stage}
      reached={reached}
      go={go}
      onBack={onBack}
      stages={STAGES}
      body={body}
      cta={cta}
    />
  );
}

const DATA_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  median: "mean",
  pool: "mean",
  center: "var",
  scale: "var",
  zcap: "spread",
  cv: "var",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function DataEntry(props: {
  def: DataDef;
  seed?: number;
  onBack?: () => void;
  open?: string;
  found?: (item?: CatalogItem) => ReactNode;
}) {
  const { def } = props;
  const cxOf = (open: string) =>
    open.startsWith("break:") ? def.counterexamples?.find((c) => c.id === open.slice(6)) : undefined;
  const [pick, setPick] = useState<string | null>(props.open ?? null);
  const [grp, setGrp] = useState<string | null>(null);
  const item = pick ? def.catalog?.flatMap((g) => g.items).find((it) => it.open === pick && !it.retired) : undefined;
  if (pick === null) {
    const short = (id: string) => id.replace(/^.*-([A-Z]-\d+)$/, "$1");
    const groups: MenuGroup[] = (def.catalog ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      items: g.items
        .filter((it) => !it.retired)
        .map((it) =>
          it.open && ((DATA_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: DATA_FORM_NAME[it.open] ?? "break", title: it.title }
            : { id: it.id, key: short(it.id), form: "shape" as const, title: it.title, draft: true },
        ),
    }));
    return (
      <QuestionMenu
        title={def.title}
        groups={groups}
        group={grp ?? undefined}
        onGroup={setGrp}
        onPick={setPick}
        onBack={props.onBack}
      />
    );
  }
  const back = props.open ? props.onBack : () => setPick(null);
  const cx = cxOf(pick);
  const form: DataForm | "break" = cx
    ? "break"
    : (DATA_FORMS as readonly string[]).includes(pick)
      ? (pick as DataForm)
      : "median";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <DataQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
