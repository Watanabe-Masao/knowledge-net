// カイ二乗検定の実験室（model: chisq。stats2-course の issue 688。渡辺さん 2026-12-04：段5 の続きの案の順で 9 つ目）。
// 起き方は「取る」と「動かす」：
//   取る（zero・dof・break:pair）：H₀ のとおりに度数を起こし、標本ごとに Σ(O−E)²÷E を計算して分布を作る。
//     標本ごとに1人（1回）ずつの乱数を残し、観察で条件（面の数・表の大きさ・家族の大きさ）を動かしても、同じ記録から数え直す。
//   動かす（square・scale・size）：乱数なし。表の度数・人数の倍率・人数を動かして値を見る。
// 照らしは予測で聞いた条件の理論（engine の chisq.ts。主張 ④-74・④-75・④-76・④-28b/28c）で決め、観察で動かしても変えない（docs/rollout.md 6）。
// 数える語：さいころを振るのは「回」、人は「人」、統計量を1回計算するまとまりは「標本」で「個」（stats2-course の issue 389：「回」を2つの段に使わない）。
import { useMemo, useState, type ReactNode } from "react";
import {
  anyOut,
  chi2Crit,
  chi2Pdf,
  chi2Sf,
  chiStat,
  chiTable,
  countBand,
  gofExpected,
  gofSfExact as gofSfExact0,
  gofMean,
  gofVar,
  normalCdf,
  powerTwoProp,
  tableExpected,
  zTwoProp,
} from "@math-lab/engine";
import { FoundContext, Keys, LabShell } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { about } from "./QuestionParts";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { fmt, nearestChoice, pctIn, useRuns, VerdictHead } from "./probParts";

export type ChisqTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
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
type ChisqBreak = {
  id: string;
  name: string;
  breaks: string;
  /** pair：家族の size 人はみな同じ区分に入る（家族どうしは独立、どの区分に入る割合も H₀ のまま） */
  mechanism: { kind: "pair"; size: number };
  concept?: string;
  text: string;
  story?: string;
};
export type ChisqDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "chisq";
  themes: ChisqTheme[];
  counterexamples?: ChisqBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type ChisqForm = "zero" | "dof" | "square" | "scale" | "size";
export const CHISQ_FORMS: readonly ChisqForm[] = ["zero", "dof", "square", "scale", "size"];

/** さいころ（A-01）・家族（E-01）：60 回・60 人。面・色の数 6 */
const ROLLS = 60;
/** 自由度の問い（B-01）：1行 100 人。表の大きさごとの列の割合（観察で切り替える） */
const ROW_N = 100;
const SIZES = [
  { name: "2×2", rows: 2, probs: [0.3, 0.7] },
  { name: "2×3", rows: 2, probs: [0.2, 0.3, 0.5] },
  { name: "3×3", rows: 3, probs: [0.2, 0.3, 0.5] },
] as const;
/** 2×2 の表（C-01）：クラスごとに 100 人。「はい」の人数 */
const SQ_N = 100,
  SQ_A1 = 30,
  SQ_A2 = 45;
/** 人数と有意（D-01）：商品ごとに 50 人、買った人 10 人と 15 人 */
const SC_BASE = [
  [10, 40],
  [15, 35],
] as const;
/** 要る人数（F-01）：割合 0.2 と 0.35、20 人刻み */
const SZ_P1 = 0.2,
  SZ_P2 = 0.35,
  SZ_STEP = 20;

/** 標本1個の統計量：u は1人（1回）ずつの乱数。k 区分に均等に分け、家族の大きさ m なら、はじめの n/m 個の乱数で家族ごとに区分を決めて m 人ずつ数える */
const gofOf = (u: Float64Array, k: number, m = 1) => {
  const o = Array<number>(k).fill(0);
  for (let f = 0; f < ROLLS / m; f++) o[Math.min(k - 1, Math.floor(u[f]! * k))]! += m;
  return chiStat(o, gofExpected(ROLLS, Array<number>(k).fill(1 / k)));
};
/** 表の標本1個の統計量：u は1行 100 人ずつ（3行ぶん）。列の割合で答えを決める。列の合計が 0 なら null */
const tableOf = (u: Float64Array, rows: number, probs: readonly number[]) => {
  const t = Array.from({ length: rows }, (_, i) => {
    const o = Array<number>(probs.length).fill(0);
    for (let j = 0; j < ROW_N; j++) {
      const x = u[i * ROW_N + j]!;
      let c = 0,
        acc = probs[0]!;
      while (x >= acc && c < probs.length - 1) acc += probs[++c]!;
      o[c]! += 1;
    }
    return o;
  });
  return chiTable(t);
};
/** ちょうどの上側確率は数え上げで数十ミリ秒かかるので、同じ条件は1度だけ求める */
const exactMemo = new Map<string, number>();
const gofSfExact = (n: number, k: number, x: number) => {
  const key = `${n}:${k}:${x}`;
  let v = exactMemo.get(key);
  if (v === undefined) exactMemo.set(key, (v = gofSfExact0(n, k, x)));
  return v;
};
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f2 = (v: number) => fmt(v, 2);
// 画面の文に出す境目・期待度数・平均は計算から出す（書き写さない。値を変えても文がずれない。stats2-course の issue 698）
/** ② 教材上の設定値：有意水準（chi2Crit の既定と同じ）。文の 5%・95% はここから出す（stats2-course の issue 698） */
const ALPHA = 0.05;
const AT = `${Math.round(ALPHA * 100)}%`,
  LT = `${Math.round((1 - ALPHA) * 100)}%`;
/** ③ 実験条件：予測の選び肢のあいだ（6 面の「約 0・約 5・約 10」、家族の「約 7・約 10」） */
const GOF_CUTS = [2.5, 7.5] as const,
  FAM_CUT = 8.5;
/** 列の合計が 0 になる標本の割合の上限（この場面の表の大きさで確かめた値） */
const SKIP_MAX = 0.001;
/** 人数が多いと小さな差でも有意になる例（③ 実験条件） */
const BIG_N = 10_000_000,
  BIG_P = [0.3, 0.301] as const;
const BIG_Z = (() => {
  const [a, b] = BIG_P,
    p = (a + b) / 2;
  return (b - a) / Math.sqrt(p * (1 - p) * (2 / BIG_N));
})();
const C1 = f2(chi2Crit(1)); // 自由度1 の上側 5% の点（3.84）
const C5 = f2(chi2Crit(5)); // 6 面（自由度5）の上側 5% の点（11.07）
const Z = f2(Math.sqrt(chi2Crit(1))); // 両側 5% の z の境目（1.96）
const E6 = ROLLS / 6; // 公正なさいころの期待度数
const M6 = gofMean(6); // 1人ずつのときの Σ(O−E)²÷E の平均（面の数−1）
const pr = (r: readonly number[]) => fmt(r[0]! / (r[0]! + r[1]!), 2); // 表の行の割合

export function ChisqQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: {
  def: ChisqDef;
  item?: CatalogItem;
  seed?: number;
  onBack?: () => void;
  form: ChisqForm | "break";
  cx?: ChisqBreak;
}) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [faces, setFaces] = useState(6); // zero：面の数（観察）
  const [size, setSize] = useState(1); // dof：表の大きさ（SIZES の番号。観察）
  const [a1, setA1] = useState(SQ_A1); // square：クラス1 の「はい」
  const [a2, setA2] = useState(SQ_A2); // square：クラス2 の「はい」
  const [mult, setMult] = useState(1); // scale：人数の倍率
  const [nn, setNn] = useState(SZ_STEP); // size：1群の人数
  const m0 = (cx ?? def.counterexamples?.find((c) => c.mechanism.kind === "pair"))?.mechanism.size ?? 2;
  const [fam, setFam] = useState(m0); // break：家族の大きさ（観察）
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);

  // ---- 起こす：標本ごとに乱数を残す（観察で条件を動かしても、同じ記録から数え直す） ----
  const G = useRuns(
    seed0,
    () => [] as Float64Array[],
    (r, rec) => {
      const u = new Float64Array(ROLLS);
      for (let i = 0; i < ROLLS; i++) u[i] = r.next();
      rec.push(u);
    },
  );
  // 家族の側（E-01）は別の乱数で起こす（独立の側と別々。頻度は余事象でまとめる）
  const F = useRuns(
    seed0 + 1,
    () => [] as Float64Array[],
    (r, rec) => {
      const u = new Float64Array(ROLLS);
      for (let i = 0; i < ROLLS; i++) u[i] = r.next();
      rec.push(u);
    },
  );
  const T = useRuns(
    seed0 + 2,
    () => [] as Float64Array[],
    (r, rec) => {
      const u = new Float64Array(3 * ROW_N);
      for (let i = 0; i < 3 * ROW_N; i++) u[i] = r.next();
      rec.push(u);
    },
  );
  const runners = form === "zero" ? [G] : form === "dof" ? [T] : form === "break" ? [G, F] : [];
  const ran = runners.length ? Math.min(...runners.map((R) => R.n)) : 0;
  const need = 100;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setFaces(6);
      setSize(1);
      setA1(SQ_A1);
      setA2(SQ_A2);
      setMult(1);
      setNn(SZ_STEP);
      setFam(m0);
      [G, F, T].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種（観察の中で条件を動かすときは同じ種のまま）
      setGuess(undefined); // 予測を未選択に戻す
    }
    if (i === 2) runners.forEach((R) => R.fill(Math.max(...runners.map((x) => x.count())))); // 2つの側の数をそろえる
    if (i >= 2) [G, F, T].forEach((R) => R.halt()); // 観察へ進んだら数を止める（画面の原則 1）
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  // ---- 数え直す（記録から、いまの条件で） ----
  const gofStats = (k: number) => G.rec.map((u) => gofOf(u, k));
  const famStats = (m: number) => F.rec.map((u) => gofOf(u, 6, m));
  const tabStats = (i: number) => {
    const z = SIZES[i]!;
    const xs = T.rec.map((u) => tableOf(u, z.rows, z.probs));
    return { xs: xs.filter((x): x is number => x !== null), skipped: xs.filter((x) => x === null).length };
  };

  // ---- 予測の選び肢と照らし（予測の条件の理論） ----
  const sqX = chiTable([
    [SQ_A1, SQ_N - SQ_A1],
    [SQ_A2, SQ_N - SQ_A2],
  ])!;
  const sqZ = zTwoProp(SQ_A1, SQ_N, SQ_A2, SQ_N)!;
  const scX = chiTable(SC_BASE.map((r) => [...r]))!;
  const perN =
    chiTable([
      [SZ_P1 * SZ_STEP, (1 - SZ_P1) * SZ_STEP],
      [SZ_P2 * SZ_STEP, (1 - SZ_P2) * SZ_STEP],
    ])! / SZ_STEP; // 1群の人数 1 人あたり（④-76 で人数に比例）
  const szNeed = Math.ceil(chi2Crit(1) / perN / SZ_STEP) * SZ_STEP;

  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "zero":
        return {
          ask: `公正なさいころを ${ROLLS} 回振る。面ごとに出た回数 O と、公正なら出るはずの回数 E（期待度数。どの面も ${ROLLS}÷6＝${E6}）のずれを (O−E)²÷E にして、6 面ぶん足す（Σ(O−E)²÷E）。${ROLLS} 回振った標本を何個も取ったとき、Σ(O−E)²÷E の平均は？`,
          choices: ["約 0", "約 5", "約 10"],
          answer: "",
        };
      case "dof":
        return {
          ask: `2つのクラスで ${ROW_N} 人ずつに、3つの答え A・B・C から1つを選んでもらう。どちらのクラスでも、A・B・C を選ぶ割合は ${SIZES[1].probs.join("・")}（2つのクラスで割合は同じ）。2行3列の表にまとめ、期待度数を 行の合計×列の合計÷総数（列の割合はデータの合計から求める）にして Σ(O−E)²÷E を出す。標本を何個も取ったとき、平均は？`,
          choices: ["約 2", "約 3", "約 5"],
          answer: "",
        };
      case "square":
        return {
          ask: `クラス1 の ${SQ_N} 人のうち ${SQ_A1} 人、クラス2 の ${SQ_N} 人のうち ${SQ_A2} 人が「はい」と答えた。「はい」の割合の差（クラス1−クラス2）を、2つを合わせた割合 ${fmt((SQ_A1 + SQ_A2) / (2 * SQ_N), 3)} で標準化した z は約 ${f2(sqZ)}。同じ表で、期待度数を 行の合計×列の合計÷総数 にした Σ(O−E)²÷E は？`,
          choices: [`約 ${f2(Math.abs(sqZ))}`, `約 ${f2(Math.sqrt(Math.abs(sqZ)))}`, `約 ${fmt(sqX, 1)}`],
          answer: "",
        };
      case "scale":
        return {
          ask: `商品 A を ${SC_BASE[0][0] + SC_BASE[0][1]} 人のうち ${SC_BASE[0][0]} 人、商品 B を ${SC_BASE[1][0] + SC_BASE[1][1]} 人のうち ${SC_BASE[1][0]} 人が買った。この2×2の表の Σ(O−E)²÷E は約 ${f2(scX)}（自由度1 の境目 ${C1} に届かない）。買った割合はそのままで、人数を全部2倍（${(SC_BASE[0][0] + SC_BASE[0][1]) * 2} 人のうち ${SC_BASE[0][0] * 2} 人と ${SC_BASE[1][0] * 2} 人）にすると、Σ(O−E)²÷E は？`,
          choices: [`約 ${f2(2 * scX)}`, `約 ${f2(Math.SQRT2 * scX)}`, `約 ${f2(scX)} のまま`],
          answer: "",
        };
      case "size":
        return {
          ask: `2つの群で買う割合を比べる。どちらも同じ人数ずつ調べ、割合が ${SZ_P1} と ${SZ_P2} だったとすれば、Σ(O−E)²÷E が自由度1 の境目 ${C1} 以上（有意）になる、いちばん少ない人数は？（${SZ_STEP} 人刻みで、1群あたりの人数）`,
          choices: ["40 人", "80 人", "160 人"],
          answer: "",
        };
      case "break":
        return {
          ask: `6 色から好きな色を ${ROLLS} 人に聞く。${ROLLS} 人は ${m0} 人ずつの家族で（${ROLLS / m0} 家族）、家族の ${m0} 人は同じ色を答える。家族どうしは互いに影響せず、どの色も全体では 1/6 の割合で選ばれる（H₀ のとおり）。期待度数はどの色も ${E6}。この標本（${ROLLS} 人の答え）を何個も取ったとき、Σ(O−E)²÷E の平均は？（1人ずつ互いに影響しないなら ${M6}）`,
          choices: [`${M6} のまま`, "約 7", `約 ${gofMean(6, 2)}`],
          answer: "",
        };
    }
  })();
  {
    const theory: Record<string, number> = {
      zero: M6,
      dof: (2 - 1) * (SIZES[1]!.probs.length - 1),
      square: sqX,
      scale: chiTable(SC_BASE.map((r) => r.map((v) => v * 2)))!,
      size: szNeed,
      break: gofMean(6, m0),
    };
    ch.answer = nearestChoice(ch.choices, theory[form]!);
  }
  const actual = ch.choices.indexOf(ch.answer);

  const choiceRow = (names: readonly string[], v: number, set: (i: number) => void, label: string, testid: string) => (
    <div className={s.choice} role="radiogroup" aria-label={label} data-testid={testid}>
      {names.map((n, i) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={v === i}
          onClick={() => {
            haptic();
            set(i);
          }}
        >
          {n}
        </button>
      ))}
    </div>
  );
  const slider = (
    label: string,
    v: number,
    set: (x: number) => void,
    min: number,
    max: number,
    step: number,
    testid: string,
    show: string,
  ) => (
    <label className={s.dtSlider}>
      <span>{label}</span>
      <b>{show}</b>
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

  /** 統計量のヒストグラム（幅1の区切り）。theory を渡すと、χ²(df) を scale 倍した分布の密度の線と境目を重ねる（観察だけ。答えを先に見せない） */
  const hist = (xs: readonly number[], testid: string, theory?: { df: number; scale: number; crit?: number }) => {
    const W = 320,
      HH = 150,
      L = 8,
      R = 8,
      T = 10,
      B = 124;
    const hi = theory ? Math.max(20, Math.ceil(theory.df * theory.scale * 3 + 4)) : 30;
    const bins = Array<number>(hi).fill(0);
    for (const x of xs) bins[Math.min(hi - 1, Math.floor(x))]! += 1;
    const over = xs.filter((x) => x >= hi).length; // 右端の棒にまとめた数（黙って切らない）
    const dens = bins.map((c) => (xs.length ? c / xs.length : 0));
    const th = theory
      ? Array.from({ length: 120 }, (_, i) => {
          const x = ((i + 0.5) * hi) / 120;
          return { x, y: chi2Pdf(x / theory.scale, theory.df) / theory.scale };
        })
      : [];
    const top = Math.max(0.05, ...dens, ...th.map((p) => (Number.isFinite(p.y) ? p.y : 0)));
    const X = (v: number) => L + (v / hi) * (W - L - R);
    const Y = (v: number) => B - (Math.min(v, top) / top) * (B - T);
    const crit = theory ? (theory.crit ?? chi2Crit(theory.df) * theory.scale) : undefined;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${HH}`}
          className={s.svg}
          role="img"
          aria-label={`取った標本の Σ(O−E)²÷E の割合（幅1ずつ、${xs.length.toLocaleString()} 個）`}
          data-testid={testid}
        >
          <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
          {dens.map((d, i) => (
            <rect
              key={i}
              x={X(i) + 0.5}
              y={Y(d)}
              width={Math.max(1, X(1) - X(0) - 1)}
              height={B - Y(d)}
              className={s.pbBar}
            />
          ))}
          {theory && (
            <polyline
              points={th
                .filter((p) => Number.isFinite(p.y))
                .map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`)
                .join(" ")}
              className={s.curveLine}
              data-testid={`${testid}-theory`}
            />
          )}
          {crit !== undefined && crit < hi && (
            <line x1={X(crit)} x2={X(crit)} y1={T} y2={B} className={s.pbTarget} data-testid={`${testid}-crit`} />
          )}
          {[0, Math.round(hi / 2), hi].map((v) => (
            <text
              key={v}
              x={X(v)}
              y={HH - 6}
              textAnchor={v === 0 ? "start" : v === hi ? "end" : "middle"}
              className={s.tick}
            >
              {v}
            </text>
          ))}
        </svg>
        {over > 0 && (
          <p className={s.muted} style={{ margin: 0 }} data-testid={`${testid}-over`}>
            右端の棒には {hi} 以上の {over} 個もまとめて入れた
          </p>
        )}
      </>
    );
  };
  /** 値の点の図（scale・size）：横軸の値ごとの Σ(O−E)²÷E と、境目 3.84 の線 */
  const lineChart = (pts: { x: number; y: number }[], on: number, label: string, testid: string, xTicks: number[]) => {
    const W = 320,
      HH = 150,
      L = 30,
      R = 8,
      T = 12,
      B = 122;
    const x0 = pts[0]!.x,
      x1 = pts.at(-1)!.x;
    const top = Math.max(4.5, ...pts.map((p) => p.y)) * 1.05;
    const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const Y = (v: number) => B - (v / top) * (B - T);
    const c1 = chi2Crit(1);
    return (
      <svg viewBox={`0 0 ${W} ${HH}`} className={s.svg} role="img" aria-label={label} data-testid={testid}>
        <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
        <line x1={L} x2={W - R} y1={Y(c1)} y2={Y(c1)} className={s.pbTarget} />
        {pts.map((p) => (
          <circle
            key={p.x}
            cx={X(p.x)}
            cy={Y(p.y)}
            r={p.x === on ? 5 : 2.5}
            className={p.x === on ? s.pbPtOn : p.y >= c1 ? s.pbPtOk : s.pbPt}
          />
        ))}
        <text x={L - 4} y={Y(c1) + 4} textAnchor="end" className={s.tick}>
          {C1}
        </text>
        <text x={L - 4} y={B + 4} textAnchor="end" className={s.tick}>
          0
        </text>
        {xTicks.map((v) => (
          <text
            key={v}
            x={X(v)}
            y={HH - 6}
            textAnchor={v === x0 ? "start" : v === x1 ? "end" : "middle"}
            className={s.tick}
          >
            {v}
          </text>
        ))}
      </svg>
    );
  };
  /** 2×2 の表（観測と期待度数）。2列（はい・いいえ）に、観測（期待）を並べる */
  const table2 = (t: number[][], names: [string, string], testid: string) => {
    const e = tableExpected(t);
    return (
      <table className={s.cqTable} data-testid={testid}>
        <thead>
          <tr>
            <th />
            <th>はい</th>
            <th>いいえ</th>
          </tr>
        </thead>
        <tbody>
          {t.map((r, i) => (
            <tr key={names[i]}>
              <th>{names[i]}</th>
              {r.map((v, j) => (
                <td key={j}>
                  {v}
                  <i>{e ? `期待 ${fmt(e[i]![j]!, 1)}` : "期待 —"}</i>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };
  /** 期待度数が 5 未満の欄があるか（χ² 分布・正規分布の近似が粗くなる目安。概念の成り立つ条件） */
  const small = (t: number[][]) => (tableExpected(t) ?? [[0]]).flat().some((e) => e < 5);
  const sqTable = (x1: number, x2: number) => [
    [x1, SQ_N - x1],
    [x2, SQ_N - x2],
  ];
  const scTable = (c: number) => SC_BASE.map((r) => r.map((v) => Math.round(v * c * 10) / 10));
  const szTable = (n: number) => [
    [Math.round(SZ_P1 * n), n - Math.round(SZ_P1 * n)],
    [Math.round(SZ_P2 * n), n - Math.round(SZ_P2 * n)],
  ];
  /** 動かす問いの今の値の行と操作（実験と観察で同じ部品。画面の原則 4） */
  const moveCard = () => {
    switch (form) {
      case "square": {
        const t = sqTable(a1, a2);
        const x = chiTable(t),
          z = zTwoProp(a1, SQ_N, a2, SQ_N);
        return (
          <section className={s.card}>
            {table2(t, ["クラス1", "クラス2"], "cq-sq-table")}
            <p className={s.muted} data-testid="cq-sq-now">
              {x === null || z === null
                ? "全員が同じ答え（「はい」が 0 人か、全員）なので、期待度数が 0 の欄ができて計算できない"
                : `Σ(O−E)²÷E＝${f2(x)}　z＝${f2(z)}　z²＝${f2(z * z)}${small(t) ? "（期待度数が 5 未満の欄がある）" : ""}`}
            </p>
            {slider("クラス1 の「はい」", a1, setA1, 0, SQ_N, 1, "cq-a1", `${a1} 人`)}
            {slider("クラス2 の「はい」", a2, setA2, 0, SQ_N, 1, "cq-a2", `${a2} 人`)}
          </section>
        );
      }
      case "scale": {
        const t = scTable(mult);
        const pts = Array.from({ length: 20 }, (_, i) => {
          const c = Math.round((i + 1) * 2) / 10;
          return { x: c, y: chiTable(scTable(c))! };
        });
        return (
          <section className={s.card}>
            {lineChart(pts, mult, `人数の倍率ごとの Σ(O−E)²÷E と、境目 ${C1}`, "cq-sc-chart", [0.2, 2, 4])}
            <Keys
              items={[
                ["点", <>その倍率の Σ(O−E)²÷E（濃い点：{C1} 以上）</>],
                ["点線", <>自由度1 の境目 {C1}</>],
              ]}
            />
            <p className={s.muted} data-testid="cq-sc-now">
              {fmt(mult, 1)} 倍（商品 A {t[0]![0]}/{t[0]![0]! + t[0]![1]!} 人、商品 B {t[1]![0]}/{t[1]![0]! + t[1]![1]!}{" "}
              人。買った割合 0.2 と 0.3 のまま）：Σ(O−E)²÷E＝{f2(chiTable(t)!)}
            </p>
            {slider(
              "人数の倍率",
              mult,
              (v) => setMult(Math.round(v * 10) / 10),
              0.2,
              4,
              0.2,
              "cq-mult",
              `${fmt(mult, 1)} 倍`,
            )}
          </section>
        );
      }
      case "size": {
        const pts = Array.from({ length: 10 }, (_, i) => {
          const n = (i + 1) * SZ_STEP;
          return { x: n, y: chiTable(szTable(n))! };
        });
        const t = szTable(nn);
        return (
          <section className={s.card}>
            {lineChart(pts, nn, `1群の人数ごとの Σ(O−E)²÷E と、境目 ${C1}`, "cq-sz-chart", [20, 100, 200])}
            <Keys
              items={[
                ["点", <>その人数の Σ(O−E)²÷E（濃い点：{C1} 以上）</>],
                ["点線", <>自由度1 の境目 {C1}</>],
              ]}
            />
            <p className={s.muted} data-testid="cq-sz-now">
              {nn} 人ずつ（{t[0]![0]} 人と {t[1]![0]} 人。割合 {SZ_P1} と {SZ_P2}）：Σ(O−E)²÷E＝{f2(chiTable(t)!)}
              {chiTable(t)! >= chi2Crit(1) ? `（${C1} 以上）` : `（${C1} に届かない）`}
            </p>
            {slider("1群の人数", nn, setNn, SZ_STEP, 10 * SZ_STEP, SZ_STEP, "cq-n", `${nn} 人`)}
          </section>
        );
      }
      default:
        return null;
    }
  };

  let body: ReactNode, cta: ReactNode;
  const moving = form === "square" || form === "scale" || form === "size";
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="cq-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="cq-pred">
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
        data-testid="cq-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : moving ? "この予測で動かしてみる" : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1 && moving) {
    body = (
      <>
        {moveCard()}
        <p className={s.muted}>乱数を使わない。度数を決めると Σ(O−E)²÷E がちょうど決まる</p>
      </>
    );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="cq-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    const xs = form === "zero" ? gofStats(6) : form === "dof" ? tabStats(1).xs : famStats(m0);
    body = (
      <section className={s.card}>
        <p className={s.h}>
          取った標本
          <span data-testid="cq-count" style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} 個{form === "break" ? "（1人ずつと家族、同じ個数ずつ別々に）" : ""}
          </span>
        </p>
        {hist(xs, "cq-hist")}
        <p className={s.muted} style={{ margin: 0 }}>
          棒：取った標本の Σ(O−E)²÷E の割合（幅1ずつ）{form === "break" ? "。家族の側" : ""}
        </p>
        {xs.length > 0 && (
          <p className={s.muted} data-testid="cq-last">
            いちばん新しい標本：{f2(xs.at(-1)!)}
          </p>
        )}
      </section>
    );
    cta = (
      <>
        <div className={s.two}>
          <button
            type="button"
            className={s.secondary}
            onClick={() => runners.forEach((R) => R.run(1))}
            data-testid="cq-run-small"
          >
            1 個
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => runners.forEach((R) => R.run(need))}
            data-testid="cq-run-big"
          >
            ▶ {need.toLocaleString()} 個
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < need}
          onClick={() => go(2)}
          data-testid="cq-to-observe"
        >
          {ran < need ? `あと ${(need - ran).toLocaleString()} 個で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const away = {
      zero: { moved: faces !== 6, cond: "6 面のさいころ" },
      dof: { moved: size !== 1, cond: "2×3 の表" },
      square: { moved: a1 !== SQ_A1 || a2 !== SQ_A2, cond: `${SQ_A1} 人と ${SQ_A2} 人の表` },
      scale: { moved: mult !== 2, cond: "人数 2 倍" },
      size: { moved: false, cond: "" },
      break: { moved: fam !== m0, cond: `家族の大きさ ${m0}` },
    }[form];
    const theory = (() => {
      switch (form) {
        case "zero":
          return "面ごとに (O−E)²÷E の平均は 1−1/6＝5/6、6 面で 5＝面の数−1";
        case "dof":
          return "自由度 (2−1)(3−1)＝2 で、平均は 2";
        case "square":
          return `Σ(O−E)²÷E＝${f2(sqX)}＝(${f2(sqZ)})²`;
        case "scale":
          return `人数を2倍にすると Σ(O−E)²÷E も2倍：${f2(scX)}×2＝${f2(2 * scX)}`;
        case "size":
          return `1群の人数 1 人あたり ${fmt(perN, 4)}。${fmt(chi2Crit(1), 2)}÷${fmt(perN, 4)}≒${fmt(chi2Crit(1) / perN, 1)} 人で、${SZ_STEP} 人刻みなら ${szNeed} 人`;
        case "break":
          return `家族の ${m0} 人が同じ答えだと度数のばらつきが ${m0} 倍になり、平均は ${m0}×${M6}＝${gofMean(6, m0)}`;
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
    const notes: string[] = [];
    let ctrl: ReactNode = null;
    let extra: ReactNode = null;
    let band: ReactNode = null;
    /** 平均の揺れの範囲（正規の近似。95%） */
    const meanBand = (name: string, mu: number, v: number, n: number) => {
      const h = Math.sqrt(chi2Crit(1)) * Math.sqrt(v / n);
      return `${name}：${f2(Math.max(0, mu - h))}〜${f2(mu + h)}（約 ${LT}。平均の分布を正規分布で近似）`;
    };
    /** 平均がほかの選び肢の方に近く見える頻度（正規の近似。選び肢の真ん中で分ける） */
    const missMean = (mu: number, v: number, n: number, lo: number, hi: number) => {
      const sd = Math.sqrt(v / n);
      return normalCdf((lo - mu) / sd) + (1 - normalCdf((hi - mu) / sd));
    };
    switch (form) {
      case "zero": {
        const k = faces,
          df = k - 1;
        const xs = gofStats(k);
        const v = gofVar(ROLLS, Array<number>(k).fill(1 / k));
        const c = chi2Crit(df);
        const over = xs.filter((x) => x >= c).length;
        tiles = [
          tile("cq-got-1", `${k} 面：Σ(O−E)²÷E の平均`, f2(mean(xs)), `${df}`),
          tile(
            "cq-got-2",
            `${fmt(c, 2)} 以上の標本`,
            `${fmt((over / xs.length) * 100, 1)}%`,
            about(gofSfExact(ROLLS, k, c)),
          ),
        ];
        extra = (
          <section className={s.card}>
            {hist(xs, "cq-hist", { df, scale: 1 })}
            <Keys
              items={[
                ["曲線", <>自由度 {df} のカイ二乗分布の密度</>],
                [
                  "点線",
                  <>
                    上側 {AT} の点 {fmt(c, 2)}
                  </>,
                ],
              ]}
            />
          </section>
        );
        notes.push(`取った ${xs.length.toLocaleString()} 個の標本`);
        if (k === 6) {
          notes.push(
            `理論どおりでも、標本1個だけなら、選び肢のあいだ ${GOF_CUTS[1]} 以上（「約 10」の側）になるのは ${about(gofSfExact(ROLLS, 6, GOF_CUTS[1]))}、${GOF_CUTS[0]} 未満（「約 0」の側）は ${about(1 - gofSfExact(ROLLS, 6, GOF_CUTS[0]))}。1個だけでは違う選び肢に見えやすい`,
          );
          notes.push(
            `${xs.length.toLocaleString()} 個の平均が、ほかの選び肢（約 0・約 10）の方に近く見えるのは ${about(missMean(5, v, xs.length, 2.5, 7.5))}`,
          );
        }
        const pa = gofSfExact(ROLLS, k, c),
          ba = countBand(xs.length, pa);
        band = (
          <p className={s.muted} data-testid="cq-band">
            理論どおりでも、取るたびに揺れる。ふつうはこの範囲。2
            行は同じ標本から出しているので、どれかが外に出るのは最大で約{" "}
            {(anyOut([ALPHA, 1 - ba.prob], true) * 100).toFixed(1)}%：
            <span className={s.bandLine}>{meanBand(`${k} 面の平均`, df, v, xs.length)}</span>
            <span className={s.bandLine}>
              {`${fmt(c, 2)} 以上：${ba.lo}〜${ba.hi} 個（入る確率 ${pctIn(ba.prob)}。二項分布から）`}
            </span>
          </p>
        );
        ctrl = choiceRow(["2 面", "3 面", "4 面", "5 面", "6 面"], k - 2, (i) => setFaces(i + 2), "面の数", "cq-faces");
        break;
      }
      case "dof": {
        const z = SIZES[size]!;
        const df = (z.rows - 1) * (z.probs.length - 1);
        const { xs, skipped } = tabStats(size);
        const c = chi2Crit(df);
        const over = xs.filter((x) => x >= c).length;
        tiles = [
          tile("cq-got-1", `${z.name} の表：Σ(O−E)²÷E の平均`, f2(mean(xs)), `${df}`),
          tile(
            "cq-got-2",
            `${fmt(c, 2)} 以上の標本`,
            `${fmt((over / Math.max(1, xs.length)) * 100, 1)}%`,
            `約 ${AT}（χ² 分布の近似）`,
          ),
        ];
        extra = <section className={s.card}>{hist(xs, "cq-hist", { df, scale: 1 })}</section>;
        notes.push(
          `欄の数は ${z.rows * z.probs.length}。自由度は (${z.rows}−1)(${z.probs.length}−1)＝${df}（行と列の合計を決めると、自由に決められる欄の数）`,
        );
        notes.push(
          skipped
            ? `ある答えを誰も選ばず列の合計が 0 になった標本は、期待度数が 0 で計算できないので数えない：${skipped} 個`
            : `列の合計が 0 になった標本（期待度数が 0 で計算できない）はなかった。この場面ではどの表の大きさでも ${fmt(SKIP_MAX * 100, 1)}% 未満`,
        );
        if (size === 1)
          notes.push(
            `${xs.length.toLocaleString()} 個の平均が、ほかの選び肢（約 3・約 5）の方に近く見えるのは ${about(missMean(2, 4, xs.length, -Infinity, 2.5))}（分散は χ²(2) の 4 で近似）`,
          );
        band = (
          <p className={s.muted} data-testid="cq-band">
            理論どおりでも、取るたびに揺れる。ふつうはこの範囲。2
            行は同じ標本から出しているので、どれかが外に出るのは最大で約{" "}
            {(anyOut([ALPHA, 1 - countBand(Math.max(1, xs.length), ALPHA).prob], true) * 100).toFixed(1)}%：
            <span className={s.bandLine}>{meanBand(`${z.name} の平均`, df, 2 * df, Math.max(1, xs.length))}</span>
            <span className={s.bandLine}>
              {(() => {
                const b = countBand(Math.max(1, xs.length), ALPHA);
                return `${fmt(c, 2)} 以上：${b.lo}〜${b.hi} 個（入る確率 ${pctIn(b.prob)}。割合を ${AT} として二項分布から）`;
              })()}
            </span>
          </p>
        );
        ctrl = choiceRow(
          SIZES.map((x) => x.name),
          size,
          setSize,
          "表の大きさ",
          "cq-size",
        );
        break;
      }
      case "square": {
        extra = moveCard();
        const x = chiTable(sqTable(a1, a2)),
          z = zTwoProp(a1, SQ_N, a2, SQ_N);
        if (x !== null && z !== null) {
          tiles = [
            tile("cq-got-1", "Σ(O−E)²÷E", f2(x), `z²＝${f2(z * z)}`),
            small(sqTable(a1, a2))
              ? tile("cq-got-2", `判定（${C1} と ${Z}）`, "判定しない", "期待度数が 5 未満の欄がある")
              : tile(
                  "cq-got-2",
                  `判定（${C1} と ${Z}）`,
                  x >= chi2Crit(1) ? "有意" : "有意でない",
                  `|z| ${f2(Math.abs(z))} ${Math.abs(z) >= Number(Z) ? "≧" : "＜"} ${Z}`,
                ),
          ];
          if (small(sqTable(a1, a2))) {
            const emin = Math.min(...tableExpected(sqTable(a1, a2))!.flat());
            notes.push(
              `期待度数が 5 未満の欄がある（いちばん小さい欄 ${fmt(emin, 1)}）。人数が少ない欄では、Σ(O−E)²÷E をカイ二乗分布で（z を正規分布で）近似するのが粗いので、${C1} を超えても有意と判定しない。欄をまとめるか、正確な方法を使う。χ²＝z² の関係は、この表でも成り立つ`,
            );
          }
          notes.push(
            z < 0
              ? "z は負（クラス1 の割合が小さい）。Σ(O−E)²÷E は2乗なので、向きは消える"
              : z > 0
                ? "z は正（クラス1 の割合が大きい）。Σ(O−E)²÷E は同じ大きさの z なら同じ値"
                : "割合が同じなので z も Σ(O−E)²÷E も 0",
          );
        }
        notes.push(
          `χ²(1) の境目 ${C1} は z の境目 ${Z} の2乗なので、2×2 の表のカイ二乗検定と割合の差の両側の z 検定は同じ判定`,
        );
        break;
      }
      case "scale": {
        extra = moveCard();
        const x = chiTable(scTable(mult))!;
        tiles = [
          tile(
            "cq-got-1",
            `いまの倍率 ${fmt(mult, 1)} 倍：Σ(O−E)²÷E`,
            f2(x),
            `${f2(scX)}×${fmt(mult, 1)}＝${f2(scX * mult)}`,
          ),
          ,
          tile("cq-got-2", "人数 2 倍（予測で聞いた値）", f2(chiTable(scTable(2))!), `${f2(scX)}×2＝${f2(2 * scX)}`),
        ];
        notes.push(
          `買った割合の差は ${fmt(Number(pr(SC_BASE[1])) - Number(pr(SC_BASE[0])), 2)} のまま。${C1} を超えるのは ${fmt(Math.ceil((chi2Crit(1) / scX) * 5) / 5, 1)} 倍から（${fmt(chi2Crit(1) / scX, 2)} 倍より上）`,
        );
        break;
      }
      case "size": {
        extra = moveCard();
        const pw = powerTwoProp(SZ_P1, SZ_P2, szNeed);
        notes.push(
          `${szNeed - SZ_STEP} 人ずつでは ${f2(chiTable(szTable(szNeed - SZ_STEP))!)}、${szNeed} 人ずつで ${f2(chiTable(szTable(szNeed))!)}。人数に比例して直線で増える`,
        );
        notes.push(
          `ただし、本当の割合が ${SZ_P1} と ${SZ_P2} でも、${szNeed} 人ずつ調べて有意になるのは約 ${Math.round(pw * 100)}%（出る割合が揺れるので。正規の近似）`,
        );
        break;
      }
      case "break": {
        const xi = gofStats(6),
          xf = famStats(fam);
        const c = chi2Crit(5);
        const oi = xi.filter((x) => x >= c).length,
          of = xf.filter((x) => x >= c).length;
        // ちょうどの値（多項分布を数え上げる）。家族の大きさ fam なら、統計量は fam×（家族の数で数えた値）
        const pI = gofSfExact(ROLLS, 6, c),
          pF = gofSfExact(ROLLS / fam, 6, c / fam);
        tiles = [
          tile("cq-got-1", "1人ずつ：平均", f2(mean(xi)), String(M6)),
          tile("cq-got-2", `家族の大きさ ${fam}：平均`, f2(mean(xf)), `${fam}×${M6}＝${gofMean(6, fam)}`),
          tile("cq-got-3", `1人ずつ：${C5} 以上`, `${fmt((oi / xi.length) * 100, 1)}%`, about(pI)),
          tile("cq-got-4", `家族の大きさ ${fam}：${C5} 以上`, `${fmt((of / xf.length) * 100, 1)}%`, about(pF)),
        ];
        extra = (
          <section className={s.card}>
            {hist(xf, "cq-hist", { df: 5, scale: fam, crit: c })}
            <Keys
              testid="cq-keys"
              items={[
                ["棒", "家族の側の標本"],
                [
                  "曲線",
                  <>
                    家族の大きさ {fam} のときの分布（χ²(5) を {fam} 倍した近似）
                  </>,
                ],
                ["点線", <>1人ずつのときの境目 {C5}</>],
              ]}
            />
          </section>
        );
        const bi = countBand(xi.length, pI),
          bf = countBand(xf.length, pF);
        const rows = [
          { text: `1人ずつ：${C5} 以上 ${bi.lo}〜${bi.hi} 個（入る確率 ${pctIn(bi.prob)}）`, out: 1 - bi.prob },
          { text: meanBand("1人ずつの平均", 5, gofVar(ROLLS, Array<number>(6).fill(1 / 6)), xi.length), out: ALPHA },
          {
            text: meanBand(
              `家族の大きさ ${fam} の平均`,
              5 * fam,
              gofVar(ROLLS, Array<number>(6).fill(1 / 6), fam),
              xf.length,
            ),
            out: ALPHA,
          },
          {
            text: `家族の大きさ ${fam}：${C5} 以上 ${bf.lo}〜${bf.hi} 個（入る確率 ${pctIn(bf.prob)}）`,
            out: 1 - bf.prob,
          },
        ];
        band = (
          <p className={s.muted} data-testid="cq-band">
            理論どおりでも、取るたびに揺れる（{xi.length.toLocaleString()} 個ずつ。ふつうはこの範囲。二項分布から）。2
            つの側は別々に起こしている（同じ側の2行は同じ標本）ので、どれかが外に出るのは最大で約{" "}
            {(
              anyOut([anyOut([rows[0]!.out, rows[1]!.out], true), anyOut([rows[2]!.out, rows[3]!.out], true)], false) *
              100
            ).toFixed(1)}
            %：
            {rows.map((r) => (
              <span key={r.text} className={s.bandLine}>
                {r.text}
              </span>
            ))}
          </p>
        );
        if (fam === m0 && m0 === 2)
          notes.push(
            `理論どおりでも、家族の側の平均が選び肢のあいだ ${FAM_CUT} より小さく（「約 7」の側に）見えるのは、いまの ${xf.length.toLocaleString()} 個で ${about(missMean(10, gofVar(ROLLS, Array<number>(6).fill(1 / 6), 2), xf.length, FAM_CUT, Infinity))}（平均の分布を正規分布で近似）`,
          );
        notes.push(
          fam === 1
            ? "家族の大きさが 1 なら、家族の側も1人ずつと同じ起き方で、理論の平均はどちらも 5。2つの平均の違いは別々に起こした揺れなので、揺れの範囲に入っているかを見る"
            : `全体ではどの色も 1/6 のまま。崩れているのは「1人ずつ互いに影響しない」という条件だけ`,
        );
        ctrl = choiceRow(["1 人", "2 人", "3 人"], fam - 1, (i) => setFam(i + 1), "家族の大きさ", "cq-fam");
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
        {tiles.length > 0 && <div className={s.tiles}>{tiles}</div>}
        {extra}
        {band}
        {notes.length > 0 && (
          <p className={s.muted} data-testid="cq-note">
            {notes.map((n) => (
              <span key={n} className={s.bandLine}>
                {n}
              </span>
            ))}
          </p>
        )}
        {ctrl && <section className={s.card}>{ctrl}</section>}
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
        case "zero":
          return [
            `面ごとの出た回数 O は、${ROLLS} 回のうちその面が出る回数なので二項分布 B(${ROLLS}, 1/6) に従い、平均は E＝${E6}、分散は ${ROLLS}×1/6×5/6＝${f2((ROLLS * 5) / 36)}`,
            "(O−E)² の平均は O の分散 25/3 なので、(O−E)²÷E の平均は (25/3)÷10＝5/6（＝1−1/6）。面ごとに 0 にはならない",
            "6 面を足すと 6×5/6＝5＝面の数−1。面の数が k なら k×(1−1/k)＝k−1 で、振る回数によらない",
            "割合が等しくない区分でも、区分ごとの平均は 1−pᵢ（割合の小さい区分ほど大きい）で、足すと Σ(1−pᵢ)＝k−1",
            `取った標本の分布はカイ二乗分布 χ²(k−1) の形に近く、上側 ${AT} の点（6 面なら ${C5}）を超えるのは H₀ が正しくても約 ${AT}`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "dof":
          return [
            "期待度数を 行の合計×列の合計÷総数 にすると、列の割合をデータの合計から決めている。期待度数が観測に寄るので、ずれは小さめになる",
            "行の合計と列の合計を決めると、2×3 の表で自由に決められる欄は (2−1)(3−1)＝2 つ。残りの欄は合計から決まる",
            `Σ(O−E)²÷E の平均は自由度の 2 で、分布は χ²(2) に近い。上側 ${AT} の点は ${f2(chi2Crit(2))}`,
            `欄の数−1＝5 と数えて ${C5} で判定すると、H₀ が正しくても棄却するのは約 ${fmt(chi2Sf(chi2Crit(5), 2) * 100, 1)}% で、有意水準 ${AT} にならない（自由度の数え違い）`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "square":
          return [
            `表の期待度数は、どの欄も O−E の大きさが同じ（この表では ${fmt(Math.abs(SQ_A1 - (SQ_A1 + SQ_A2) / 2), 1)}）。符号だけが欄で違う`,
            `Σ(O−E)²÷E をまとめると、合わせた割合 ${fmt((SQ_A1 + SQ_A2) / (2 * SQ_N), 3)} で標準化した割合の差 z の2乗になる：${f2(sqX)}＝(${f2(sqZ)})²`,
            `χ²(1) の上側 ${AT} の点 ${C1} は ${Z}² なので、2×2 の表のカイ二乗検定と、割合の差の両側の z 検定は同じ判定になる`,
            "z は向き（どちらの割合が大きいか）を持つが、2乗の Σ(O−E)²÷E では消える。向きを言いたいときは割合の差を見る",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "scale":
          return [
            "どの度数も2倍にすると、行と列の合計も2倍になり、期待度数も2倍になる",
            "(2O−2E)²÷(2E)＝2×(O−E)²÷E なので、欄ごとに2倍、合計も2倍。人数を c 倍すると c 倍",
            `割合の差（${pr(SC_BASE[0])} と ${pr(SC_BASE[1])}）は同じなのに、${f2(scX)} が 2 倍で ${f2(2 * scX)}、3 倍で ${f2(3 * scX)}（${C1} を超える）。有意かどうかは差の大きさだけでなく人数で変わる`,
            `人数が多いと、ごく小さな差でも有意になる。たとえば 1 群 ${(BIG_N / 10_000).toLocaleString()} 万人ずつなら ${fmt(BIG_P[0], 3)} と ${fmt(BIG_P[1], 3)} の差でも z は約 ${fmt(BIG_Z, 1)}。有意から言えるのは「差は 0 ではないらしい」までで、差の大きさは割合の差で別に見る`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "size":
          return [
            `割合を変えずに n 人ずつにすると、Σ(O−E)²÷E は n に比例する（度数を c 倍で c 倍）。1群の人数 1 人あたり ${fmt(perN, 4)}`,
            `${C1} 以上には n≧${C1}÷${fmt(perN, 4)}≒${fmt(chi2Crit(1) / perN, 1)}。${SZ_STEP} 人刻みなら ${szNeed} 人ずつ（${szNeed - SZ_STEP} 人では ${f2(chiTable(szTable(szNeed - SZ_STEP))!)}）`,
            `40 人は境目を ${C1} ではなく ${Z}（z の境目）にしたとき、160 人は2群の合計を「1群あたり」と読んだときの数`,
            `これは「割合がちょうど ${SZ_P1} と ${SZ_P2} で出たとすれば」の人数。本当の割合がそうでも、出る割合は揺れるので、${szNeed} 人ずつで有意になるのは約 ${Math.round(powerTwoProp(SZ_P1, SZ_P2, szNeed) * 100)}%（割合の差の推定量の SD √((${SZ_P1}×${fmt(1 - SZ_P1, 2)}＋${SZ_P2}×${fmt(1 - SZ_P2, 2)})÷${szNeed}) で差 ${fmt(SZ_P2 - SZ_P1, 2)} を割った値と、境目 ${Z} の正規の近似）。確実に見つけたいなら、仮説検定の実験室の F-01（検出力）のように、もっと多く要る`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "break":
          return [
            `家族の ${m0} 人がみな同じ色を答えると、色ごとの度数は「家族の数で数えた度数」の ${m0} 倍になる`,
            `O−E も ${m0} 倍、(O−E)² は ${m0}² 倍、期待度数 E は同じ ${E6} なので、(O−E)²÷E は家族の数で数えたときの ${m0} 倍。平均は ${m0}×${M6}＝${gofMean(6, m0)}`,
            "崩れているのは「1人ずつ互いに影響しない」という条件。全体ではどの色も 1/6 のままでも、度数のばらつきが大きくなる",
            `χ²(5) の ${C5} で判定すると、H₀ が正しいのに ${about(gofSfExact(ROLLS / m0, 6, chi2Crit(5) / m0))} で棄却する（1人ずつなら ${about(gofSfExact(ROLLS, 6, chi2Crit(5)))}。有意が出すぎる）。同じ家族・同じクラス・同じ店から取ったデータでも起きる`,
            `家族の大きさが 3 なら平均は 3×${M6}＝${gofMean(6, 3)}。独立な単位（家族）で数え直すと、平均は ${M6} に戻る`,
            `題の問いへの答え：${ch.answer}`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="cq-reason">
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

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function ChisqEntry(props: {
  def: ChisqDef;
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
    const formOf = (open: string): keyof typeof FORM_NAMES =>
      cxOf(open)
        ? "break"
        : open === "zero" || open === "dof"
          ? "mean"
          : open === "size"
            ? "plan"
            : open === "scale"
              ? "compare"
              : "conv";
    const groups: MenuGroup[] = (def.catalog ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      items: g.items
        .filter((it) => !it.retired)
        .map((it) =>
          it.open && ((CHISQ_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: formOf(it.open), title: it.title }
            : { id: it.id, key: short(it.id), form: "mean" as const, title: it.title, draft: true },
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
  const form: ChisqForm | "break" = cx
    ? "break"
    : (CHISQ_FORMS as readonly string[]).includes(pick)
      ? (pick as ChisqForm)
      : "zero";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <ChisqQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
