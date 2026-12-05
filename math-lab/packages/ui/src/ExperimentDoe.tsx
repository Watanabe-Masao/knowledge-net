// 実験計画・分散分析の実験室（model: doe。stats2-course の issue 695。段5 の続きの案の順で 11 個目）。
// 起き方は「取る」と「動かす」：
//   取る（fnull・multi・block・break:bigfirst）：実験ごとに種を1つ残し、観察で条件（群の数・店の数・有意水準・規模の効き方）を動かしても、
//     同じ種から起こし直す。比べる2つの側は別々の種で同じ回数ずつ起こす（揺れの行は余事象）。もう一度予測すると新しい種（useRuns の clear(true)）。
//   動かす（split・size）：乱数なし。決まったデータ・似かたのつまみで見る。
// 照らしは予測で聞いた条件の理論（engine の doe.ts。主張 ④-29・36・55・66・82）で決め、観察で動かしても変えない（docs/rollout.md 6）。
// 数える語：店は「店」、群は「群」、店の組は「組」、群の選び方は「通り」、くり返しは「実験」を「回」。
import { useMemo, useState, type ReactNode } from "react";
import {
  anova,
  anyPairSig,
  anyOut,
  bigFirstBias,
  bigFirstEstimate,
  countBand,
  createRandom,
  crdEstimate,
  crdVar,
  drawNull,
  drawShops,
  BONF_REF,
  MULTI_REF,
  exactValues,
  fCrit,
  fMean,
  fPdf,
  fSf as fSfLocal,
  normalCdf,
  pairEstimate,
  pairShopsNeeded,
  pairVar,
  tCdf,
} from "@math-lab/engine";
import { FoundContext, Keys, LabShell } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { about } from "./QuestionParts";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { fmt, nearestChoice, pctIn, sup, useRuns, VerdictHead } from "./probParts";

export type DoeTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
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
type DoeBreak = {
  id: string;
  name: string;
  breaks: string;
  mechanism: { kind: "bigfirst" };
  concept?: string;
  text: string;
  story?: string;
};
export type DoeDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "doe";
  themes: DoeTheme[];
  counterexamples?: DoeBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type DoeForm = "split" | "fnull" | "multi" | "block" | "size";
export const DOE_FORMS: readonly DoeForm[] = ["split", "fnull", "multi", "block", "size"];

/** 規模の効き方（1 順位あたりの売上の伸び。週の揺れの標準偏差は 1 万円）。中は対と全部くじの比が約 0.4 になる値 */
const SCALES = [
  { name: "なし", v: 0 },
  { name: "小", v: 0.1 },
  { name: "中", v: 0.285 },
  { name: "大", v: 0.6 },
] as const;
const SCALE0 = 2;
const G0 = 3,
  N0 = 6; // fnull
const MG = 5,
  MN = 7; // multi
// 2 群ずつの比べの数と、独立とみたときの「どれかが有意」（1−0.95^組の数）。文はここから出す（書き写さない。stats2-course の issue 698）
const PAIRS = (MG * (MG - 1)) / 2;
/** 1 通りあたりの有意水準（② 教材上の設定値）と、ボンフェローニで割った値。文の 5%・0.5% はここから出す（stats2-course の issue 698） */
const ALPHA = 0.05,
  BONF = ALPHA / PAIRS;
const AT = `${Math.round(ALPHA * 100)}%`,
  BT = `${fmt(BONF * 100, 2)}%`;
const INDEP = 1 - (1 - ALPHA) ** PAIRS;
const INDEP_TXT = `1−${fmt(1 - ALPHA, 2)}${sup(PAIRS)}≒${fmt(INDEP * 100, 0)}%`;
const I0 = `${fmt(INDEP * 100, 0)}%`;
const N_CRD = 40,
  SIM0 = 0.75; // size
const OUT2 = 2 * normalCdf(-2);
/** 推定の帯の窓：対の推定は狭いので ±4、大きい店からは中心が 4 前後にずれるので ±8 */
const limOf = (f: string): [number, number] => (f === "block" ? [-4, 4] : [-4, 12]); // 反例の「大」で中心 8.4 まで入る
const f2 = (v: number) => fmt(v, 2);
const pct = (v: number) => (v < 0.001 ? "0.1% 未満" : v > 0.999 ? "99.9% より大きい" : `${fmt(v * 100, 1)}%`);
const meanOf = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const sdOf = (xs: readonly number[]) => {
  if (xs.length < 2) return NaN;
  const m = meanOf(xs);
  return Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / (xs.length - 1));
};
const seedStep = (r: { next(): number }, rec: number[]) => {
  rec.push(Math.floor(r.next() * 4294967296));
};
/** split の決まったデータ：3 群 × 6 店の群の中のずれ（どの群も平均 0・標準偏差 2 にそろえる） */
const SPLIT_DEV = (() => {
  const r = createRandom(6951);
  return [0, 1, 2].map(() => exactValues(r, 6, 0, 2));
})();
/** 上側の二項の確率 P(X≧c)（上側を直接足す） */
const binomUpper = (k: number, p: number, c: number) => {
  let t = 0;
  for (let x = Math.max(0, c); x <= k; x++) t += Math.exp(lnChoose(k, x) + x * Math.log(p) + (k - x) * Math.log(1 - p));
  return Math.min(1, t);
};
const lnChoose = (n: number, x: number) => {
  let s = 0;
  for (let i = 1; i <= x; i++) s += Math.log((n - x + i) / i);
  return s;
};
/** 二項の範囲を割合で（タイルと同じ単位） */
const bandPct = (k: number, p: number) => {
  const b = countBand(k, p);
  return {
    text: `${fmt((b.lo / k) * 100, 1)}〜${fmt((b.hi / k) * 100, 1)}%（入る確率 ${pctIn(b.prob)}。二項分布から）`,
    out: 1 - b.prob,
  };
};

export function DoeQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: {
  def: DoeDef;
  item?: CatalogItem;
  seed?: number;
  onBack?: () => void;
  form: DoeForm | "break";
  cx?: DoeBreak;
}) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [diff, setDiff] = useState(2); // split：群の平均どうしの差
  const [wMul, setWMul] = useState(1); // split：群の中のばらつきの倍率（観察）
  const [g, setG] = useState(G0); // fnull：群の数（観察）
  const [n, setN] = useState(N0); // fnull：1 群の店の数（観察）
  const [alpha, setAlpha] = useState(ALPHA); // multi：1 通りあたりの有意水準（観察）
  const [sc, setSc] = useState(SCALE0); // block・break：規模の効き方（観察）
  const [sim, setSim] = useState(SIM0); // size：組の中の似かた
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);

  const A = useRuns(seed0, () => [] as number[], seedStep);
  const B = useRuns(seed0 + 1, () => [] as number[], seedStep);
  const two = form === "block" || form === "break";
  const moving = form === "split" || form === "size";
  const runners = moving ? [] : two ? [A, B] : [A];
  const ran = runners.length ? Math.min(...runners.map((R) => R.n)) : 0;
  const need = 100;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setDiff(2);
      setWMul(1);
      setG(G0);
      setN(N0);
      setAlpha(ALPHA);
      setSc(SCALE0);
      setSim(SIM0);
      [A, B].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種
      setGuess(undefined);
    }
    if (i === 2 && runners.length) runners.forEach((R) => R.fill(Math.max(...runners.map((x) => x.count()))));
    if (i >= 2) [A, B].forEach((R) => R.halt());
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  // ---- 種から、いまの条件で ----
  const splitGroups = (d: number, w: number) => SPLIT_DEV.map((dev, i) => dev.map((x) => 10 + i * d + w * x));
  const fOf = (sd: number, gg: number, nn: number) => anova(drawNull(createRandom(sd), gg, nn)).F;
  const multiOf = (sd: number, a: number) => {
    const grp = drawNull(createRandom(sd), MG, MN);
    return { any: anyPairSig(grp, a), F: anova(grp).F };
  };
  const pairOf = (sd: number, b: number) => {
    const r = createRandom(sd);
    return pairEstimate(r, drawShops(r, b));
  };
  const crdOf = (sd: number, b: number) => {
    const r = createRandom(sd);
    return crdEstimate(r, drawShops(r, b));
  };
  const bigOf = (sd: number, b: number) => bigFirstEstimate(drawShops(createRandom(sd), b));

  // ---- 予測の選び肢と照らし ----
  const b0 = SCALES[SCALE0].v;
  const ratio0 = Math.sqrt(pairVar(b0) / crdVar(b0));
  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "split": {
        const a = anova(splitGroups(2, 1)),
          b = anova(splitGroups(6, 1));
        return {
          ask: "3 つの施策をそれぞれ 6 店に入れ、1 週間の売上の伸び（万円）を比べる。群の中のばらつきは同じまま、群の平均どうしの差を大きくすると、群の中の平方和は？",
          choices: ["増える", "減る", "変わらない"],
          answer: Math.abs(a.ssw - b.ssw) < 1e-9 ? "変わらない" : b.ssw > a.ssw ? "増える" : "減る",
        };
      }
      case "fnull":
        return {
          ask: `どの施策も本当は同じ効果（売上の伸びは週の揺れだけ）。${G0} 群 × ${N0} 店で F（群の間の平均平方÷群の中の平均平方）を出す実験を何回もくり返すと、F の平均は？`,
          choices: ["約 1", "約 0", "約 3"],
          answer: nearestChoice(["約 1", "約 0", "約 3"], fMean(G0 * N0 - G0)),
        };
      case "multi":
        return {
          ask: `${MG} つの施策が本当は同じ効果（1 群 ${MN} 店）。2 群ずつ ${PAIRS} 通りの t 検定（その 2 群だけで分散をまとめた t。両側 ${AT}）をする。どれかが有意になる割合は、独立な ${PAIRS} 回の ${INDEP_TXT} と比べて？`,
          choices: [`${I0} より大きい`, `ほぼ ${I0}`, `${I0} より小さい`],
          // 「ほぼ」の幅は ±3 ポイント
          answer:
            MULTI_REF < INDEP - 0.03
              ? `${I0} より小さい`
              : MULTI_REF > INDEP + 0.03
                ? `${I0} より大きい`
                : `ほぼ ${I0}`,
        };
      case "block":
        return {
          ask: "規模の違う 28 店（大きい店ほど売上の伸びが大きい）。規模の順に 2 店ずつ 14 組を作り、組の中でくじを引いて一方に施策を入れる。28 店を全部くじで 14 店ずつに分けるのと比べて、効果の推定の標準誤差は？",
          choices: ["大きい", "小さい", "ほぼ同じ"],
          answer: ratio0 < 0.9 ? "小さい" : ratio0 > 1.1 ? "大きい" : "ほぼ同じ",
        };
      case "size": {
        const k = pairShopsNeeded(N_CRD, SIM0);
        return {
          ask: `規模で 2 店ずつの組を作ると、組の中の似かた（組の中の差の 2 乗の平均÷(2×店の値の分散) を 1 から引いた値）は ${SIM0}。全部くじの ${N_CRD} 店と同じ標準誤差にするには、何店あればよい？（店のばらつきと似かたは店の数によらず同じとみる）`,
          choices: ["20 店", "10 店", `${N_CRD} 店のまま`],
          answer: `${k} 店`,
        };
      }
      case "break":
        return {
          ask: `規模の違う 28 店（大きい店ほど売上の伸びが大きい。規模の効き方は「${SCALES[SCALE0].name}」）で、規模の大きい 14 店に施策を入れた。施策に本当は効果がないとき、「施策の店の平均−ほかの店の平均」の分布の中心は？`,
          choices: ["0 より大きい所", "0 のまわり", "0 より小さい所"],
          answer: bigFirstBias(b0) > 0.05 ? "0 より大きい所" : "0 のまわり",
        };
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);

  const choiceRow = (names: readonly string[], v: number, set: (i: number) => void, label: string, testid: string) => (
    <div className={s.choice} role="radiogroup" aria-label={label} data-testid={testid}>
      {names.map((nm, i) => (
        <button
          key={nm}
          type="button"
          role="radio"
          aria-checked={v === i}
          onClick={() => {
            haptic();
            set(i);
          }}
        >
          {nm}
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
  /** 値の帯（30 の区切りの棒）。curve を渡すと密度の線、marks は縦の目印（観察だけ） */
  const strip = (
    xs: readonly number[],
    lo: number,
    hi: number,
    testid: string,
    label: string,
    marks: { x: number; name: string; strong?: boolean }[] = [],
    curve?: (x: number) => number,
  ) => {
    const W = 320,
      HH = 96,
      L = 8,
      R = 8,
      T = 8,
      B = 70,
      nb = 30;
    const bins = Array<number>(nb).fill(0);
    let outside = 0;
    for (const x of xs) {
      const i = Math.floor(((x - lo) / (hi - lo)) * nb);
      if (i < 0 || i >= nb) outside++;
      else bins[i]! += 1;
    }
    const bw = (W - L - R) / nb;
    const dens = bins.map((c) => (xs.length ? c / xs.length / ((hi - lo) / nb) : 0));
    const cv = curve
      ? Array.from({ length: 90 }, (_, i) => lo + ((i + 0.5) * (hi - lo)) / 90).map((x) => ({ x, y: curve(x) }))
      : [];
    const top = Math.max(1e-9, ...dens, ...cv.map((p) => (Number.isFinite(p.y) ? p.y : 0)));
    const X = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const Y = (v: number) => B - (Math.min(v, top) / top) * (B - T);
    return (
      <>
        <p className={s.muted} style={{ margin: "4px 0 0" }}>
          {label}
        </p>
        <svg
          viewBox={`0 0 ${W} ${HH}`}
          className={s.svg}
          role="img"
          aria-label={`${label}（${xs.length.toLocaleString()} 回）`}
          data-testid={testid}
        >
          <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
          {dens.map((d, i) => (
            <rect
              key={i}
              x={L + i * bw + 0.5}
              y={Y(d)}
              width={Math.max(1, bw - 1)}
              height={B - Y(d)}
              className={s.pbBar}
            />
          ))}
          {curve && (
            <polyline
              points={cv
                .filter((p) => Number.isFinite(p.y))
                .map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`)
                .join(" ")}
              className={s.curveLine}
              data-testid={`${testid}-curve`}
            />
          )}
          {marks
            .filter((m) => m.x >= lo && m.x <= hi)
            .map((m) => (
              <line
                key={m.name}
                x1={X(m.x)}
                x2={X(m.x)}
                y1={T}
                y2={B}
                className={m.strong ? s.pbTarget : s.pbOne}
                data-testid={`${testid}-${m.name}`}
              />
            ))}
          {[lo, (lo + hi) / 2, hi].map((v, i) => (
            <text
              key={i}
              x={X(v)}
              y={HH - 6}
              textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              className={s.tick}
            >
              {fmt(v, 1)}
            </text>
          ))}
        </svg>
        {outside > 0 && (
          <p className={s.muted} style={{ margin: 0 }}>
            図の外（{fmt(lo, 1)} より小さいか {fmt(hi, 1)} 以上）：{outside} 回
          </p>
        )}
      </>
    );
  };
  /** split の今の値の表（全体の平方和は別に計算） */
  const splitCard = (d: number, w: number) => {
    const a = anova(splitGroups(d, w));
    return (
      <section className={s.card}>
        <div className={s.tiles}>
          <div data-testid="dx-sst">
            全体の平方和（別に計算）<b>{f2(a.sst)}</b>
          </div>
          <div data-testid="dx-ssb">
            群の間の平方和<b>{f2(a.ssb)}</b>
          </div>
          <div data-testid="dx-ssw">
            群の中の平方和<b>{f2(a.ssw)}</b>
          </div>
          <div data-testid="dx-f">
            F（自由度 2・15）<b>{f2(a.F)}</b>
          </div>
        </div>
        {slider("群の平均どうしの差", d, setDiff, 0, 6, 1, "dx-diff", `${d} 万円`)}
      </section>
    );
  };
  const sizeCard = () => {
    const W = 320,
      HH = 140,
      L = 30,
      R = 8,
      T = 12,
      B = 112;
    const xs = Array.from({ length: 19 }, (_, i) => i * 0.05);
    const X = (v: number) => L + (v / 0.9) * (W - L - R);
    const Y = (v: number) => B - (v / N_CRD) * (B - T);
    const k = pairShopsNeeded(N_CRD, sim);
    return (
      <section className={s.card}>
        <svg
          viewBox={`0 0 ${W} ${HH}`}
          className={s.svg}
          role="img"
          aria-label={`組の中の似かたごとの、全部くじの ${N_CRD} 店と同じ標準誤差に要る店の数`}
          data-testid="dx-size-chart"
        >
          <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
          <line x1={L} x2={W - R} y1={Y(N_CRD)} y2={Y(N_CRD)} className={s.pbOne} />
          {xs.map((v) => (
            <circle
              key={v}
              cx={X(v)}
              cy={Y(pairShopsNeeded(N_CRD, v))}
              r={Math.abs(v - sim) < 1e-9 ? 5 : 2.5}
              className={Math.abs(v - sim) < 1e-9 ? s.pbPtOn : s.pbPt}
            />
          ))}
          <text x={L - 4} y={Y(N_CRD) + 4} textAnchor="end" className={s.tick}>
            {N_CRD}
          </text>
          <text x={L - 4} y={B + 4} textAnchor="end" className={s.tick}>
            0
          </text>
          {[0, 0.45, 0.9].map((v) => (
            <text
              key={v}
              x={X(v)}
              y={HH - 6}
              textAnchor={v === 0 ? "start" : v === 0.9 ? "end" : "middle"}
              className={s.tick}
            >
              {v}
            </text>
          ))}
        </svg>
        <Keys
          items={[
            ["点", <>その似かたで、全部くじの {N_CRD} 店と同じ標準誤差に要る店の数（組なので偶数）</>],
            ["点線", <>{N_CRD} 店</>],
          ]}
        />
        <p className={s.muted} data-testid="dx-size-now">
          似かた {fmt(sim, 2)}：{k} 店（{k / 2} 組）。対の t の自由度 {k / 2 - 1}、境目 {f2(tCrit(k / 2 - 1))}
          （全部くじの {N_CRD} 店は自由度 {N_CRD - 2}、境目 {f2(tCrit(N_CRD - 2))}）
        </p>
        {/* 店の数のすぐ横に、そろうのは推定の精度だけと出す（「4 店で十分」と読まれないため。渡辺さん 2026-12-04。F-01） */}
        <p className={s.muted} data-testid="dx-size-caveat">
          <b>推定の精度は同程度。差の見つけやすさは別</b>
          {tCrit(k / 2 - 1) > tCrit(N_CRD - 2) + 0.2
            ? `（組が少ないと境目が ${f2(tCrit(k / 2 - 1))} まで上がり、同じ差でも有意になりにくい）`
            : ""}
        </p>
        {slider("組の中の似かた", sim, (v) => setSim(Math.round(v * 100) / 100), 0, 0.9, 0.05, "dx-sim", fmt(sim, 2))}
      </section>
    );
  };

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="dx-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="dx-pred">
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
        data-testid="dx-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : moving ? "この予測で動かしてみる" : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1 && moving) {
    body = (
      <>
        {form === "split" ? splitCard(diff, 1) : sizeCard()}
        <p className={s.muted}>乱数を使わない。値を決めると、平方和や要る店の数がちょうど決まる</p>
      </>
    );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="dx-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    let now: ReactNode = null;
    if (form === "fnull")
      now = strip(
        A.rec.map((sd) => fOf(sd, G0, N0)),
        0,
        8,
        "dx-strip-a",
        "F の値",
      );
    else if (form === "multi") {
      const k = A.rec.length;
      const any = A.rec.filter((sd) => multiOf(sd, 0.05).any).length;
      now = (
        <p className={s.muted} data-testid="dx-multi-now">
          どれかが有意になった実験：{any} 回（{k} 回のうち）
        </p>
      );
    } else {
      const b = SCALES[SCALE0].v;
      const xa = form === "block" ? A.rec.map((sd) => pairOf(sd, b)) : A.rec.map((sd) => crdOf(sd, b));
      const xb = form === "block" ? B.rec.map((sd) => crdOf(sd, b)) : B.rec.map((sd) => bigOf(sd, b));
      now = (
        <>
          {strip(
            xa,
            limOf(form)[0],
            limOf(form)[1],
            "dx-strip-a",
            form === "block" ? "対にした割り付けの推定" : "完全無作為化（14 店ずつ）の推定",
          )}
          {strip(
            xb,
            limOf(form)[0],
            limOf(form)[1],
            "dx-strip-b",
            form === "block" ? "全部くじの推定" : "大きい店から入れた推定",
          )}
        </>
      );
    }
    body = (
      <section className={s.card}>
        <p className={s.h}>
          くり返した実験
          <span data-testid="dx-count" data-seed={A.seed} style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} 回{two ? "（2つの側を同じ回数ずつ、別々に）" : ""}
          </span>
        </p>
        {now}
      </section>
    );
    cta = (
      <>
        <div className={s.two}>
          <button
            type="button"
            className={s.secondary}
            onClick={() => runners.forEach((R) => R.run(10))}
            data-testid="dx-run-small"
          >
            10 回
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => runners.forEach((R) => R.run(need))}
            data-testid="dx-run-big"
          >
            ▶ {need} 回
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < need}
          onClick={() => go(2)}
          data-testid="dx-to-observe"
        >
          {ran < need ? `あと ${need - ran} 回で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const away = {
      split: { moved: wMul !== 1, cond: "群の中のばらつき 1 倍" },
      fnull: { moved: g !== G0 || n !== N0, cond: `${G0} 群 × ${N0} 店` },
      multi: { moved: alpha !== ALPHA, cond: `1 通りあたり ${AT}` },
      block: { moved: sc !== SCALE0, cond: `規模の効き方「${SCALES[SCALE0].name}」` },
      size: { moved: Math.abs(sim - SIM0) > 1e-9, cond: `似かた ${SIM0}` },
      break: { moved: sc !== SCALE0, cond: `規模の効き方「${SCALES[SCALE0].name}」` },
    }[form];
    const theory = (() => {
      switch (form) {
        case "split":
          return "群の中の平方和は群の中の偏差だけで決まり、群の平均どうしの差を動かしても変わらない";
        case "fnull":
          return `F(${G0 - 1}, ${G0 * N0 - G0}) の平均は ${G0 * N0 - G0}÷${G0 * N0 - G0 - 2}≒${f2(fMean(G0 * N0 - G0))}`;
        case "multi":
          return `約 ${fmt(MULTI_REF * 100, 0)}%。同じ群を何度も使うので、独立な ${I0} より小さい`;
        case "block":
          return `この店では、対にした割り付けの標準誤差は全部くじの約 ${fmt(ratio0, 1)} 倍`;
        case "size":
          return `${N_CRD}×(1−${SIM0})＝${f2(N_CRD * (1 - SIM0))} で、${pairShopsNeeded(N_CRD, SIM0)} 店`;
        case "break":
          return `中心は 規模の効き方×14＝${f2(bigFirstBias(b0))} 万円（効果がないのに 0 からずれる）`;
      }
    })();
    // 下の行の見出し：式から出る値は「理論」、閉じた式がなく起こして決めた値は「参考（20 万回）」と分ける（渡辺さん 2026-12-04。B-02）
    const tile = (id: string, name: string, got: string, th: string, label = "理論") => (
      <div data-testid={id} key={id}>
        {name}
        <b>{got}</b>
        <i>
          {label} {th}
        </i>
      </div>
    );
    let tiles: ReactNode[] = [];
    const notes: string[] = [];
    let ctrl: ReactNode = null;
    let extra: ReactNode = null;
    let band: ReactNode = null;
    switch (form) {
      case "split": {
        extra = splitCard(diff, wMul);
        const a = anova(splitGroups(diff, wMul));
        notes.push(
          `全体の平方和 ${f2(a.sst)}＝群の間 ${f2(a.ssb)}＋群の中 ${f2(a.ssw)}（データの分散の分け方を、データの数 18 倍した形）`,
        );
        notes.push(
          wMul !== 1
            ? `群の中のばらつきを ${fmt(wMul, 1)} 倍にすると、群の中の平方和は ${fmt(wMul * wMul, 2)} 倍、F は ${fmt(1 / (wMul * wMul), 2)} 倍`
            : "次に、群の中のばらつきの倍率を動かしてみる",
        );
        ctrl = slider(
          "群の中のばらつきの倍率",
          wMul,
          (v) => setWMul(Math.round(v * 2) / 2),
          0.5,
          3,
          0.5,
          "dx-w",
          `${fmt(wMul, 1)} 倍`,
        );
        break;
      }
      case "fnull": {
        const xs = A.rec.map((sd) => fOf(sd, g, n));
        const d1 = g - 1,
          d2 = g * n - g;
        const c = fCrit(d1, d2);
        const k = xs.length;
        const over = xs.filter((x) => x >= c).length,
          under1 = xs.filter((x) => x < 1).length;
        tiles = [
          tile("dx-got-1", `${g} 群 × ${n} 店：F の平均`, f2(meanOf(xs)), f2(fMean(d2))),
          tile("dx-got-2", `${f2(c)} 以上`, `${fmt((over / k) * 100, 1)}%`, `${AT}`),
          tile("dx-got-3", "1 より小さい", `${fmt((under1 / k) * 100, 1)}%`, pct(1 - fSfLocal(1, d1, d2))),
        ];
        extra = (
          <section className={s.card}>
            {strip(
              xs,
              0,
              8,
              "dx-strip-a",
              `F の値（F(${d1}, ${d2}) の密度の線と、上側 ${AT} の点）`,
              [{ x: c, name: "crit", strong: true }],
              (x) => fPdf(x, d1, d2),
            )}
          </section>
        );
        // 3 行は同じ実験から出すので、どれかが外に出るのは最大で和。F の平均は分散が有限（群の中の自由度が 5 以上）なので正規の近似で
        const fVar = (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) ** 2 * (d2 - 4));
        const hm = 2 * Math.sqrt(fVar / k);
        const r1 = bandPct(k, 0.05),
          r2 = bandPct(k, 1 - fSfLocal(1, d1, d2));
        band = (
          <p className={s.muted} data-testid="dx-band">
            理論どおりでも、取るたびに揺れる。ふつうはこの範囲。3
            行は同じ実験から出しているので、どれかが外に出るのは最大で約{" "}
            {(anyOut([OUT2, r1.out, r2.out], true) * 100).toFixed(1)}%：
            <span className={s.bandLine}>
              F の平均：{f2(fMean(d2) - hm)}〜{f2(fMean(d2) + hm)}（正規の近似。右に長いので上の側に外れやすい）
            </span>
            <span className={s.bandLine}>
              {f2(c)} 以上：{r1.text}
            </span>
            <span className={s.bandLine}>1 より小さい：{r2.text}</span>
          </p>
        );
        notes.push(
          `1 より小さい実験が多いのに、平均は 1 を超える（右に長い）。群の中の自由度が ${d2} のとき平均は ${d2}÷${d2 - 2}`,
        );
        ctrl = (
          <>
            {choiceRow(["2 群", "3 群", "4 群", "5 群"], g - 2, (i) => setG(i + 2), "群の数", "dx-g")}
            {choiceRow(
              ["4 店", "6 店", "8 店", "10 店"],
              [4, 6, 8, 10].indexOf(n),
              (i) => setN([4, 6, 8, 10][i]!),
              "1 群の店の数",
              "dx-n",
            )}
          </>
        );
        break;
      }
      case "multi": {
        const res = A.rec.map((sd) => multiOf(sd, alpha));
        const k = res.length;
        const any = res.filter((x) => x.any).length;
        const fsig = res.filter((x) => x.F >= fCrit(MG - 1, MG * MN - MG)).length;
        tiles = [
          tile(
            "dx-got-1",
            `1 通りあたり ${fmt(alpha * 100, 1)}%：どれかが有意`,
            `${fmt((any / k) * 100, 1)}%`,
            alpha === ALPHA
              ? `約 ${fmt(MULTI_REF * 100, 0)}%（独立なら理論 ${fmt(INDEP * 100, 1)}%）`
              : `約 ${fmt(BONF_REF * 100, 0)}%（理論では ${AT} 以下。ボンフェローニ）`,
            "参考（20 万回）",
          ),
          tile("dx-got-2", `F 検定 1 回（${AT}）`, `${fmt((fsig / k) * 100, 1)}%`, `${AT}`),
        ];
        band = (
          <p className={s.muted} data-testid="dx-band">
            理論どおりでも、取るたびに揺れる。ふつうはこの範囲：
            {(() => {
              // 2 行は同じ実験から出すので、どれかが外に出るのは最大で和。「どれかが有意」の割合は参考の値で
              const ref = alpha === ALPHA ? MULTI_REF : BONF_REF;
              const ra = bandPct(k, ref),
                rf = bandPct(k, 0.05);
              return (
                <>
                  2 行は同じ実験から出しているので、どちらかが外に出るのは最大で約{" "}
                  {(anyOut([ra.out, rf.out], true) * 100).toFixed(1)}%：
                  <span className={s.bandLine}>どれかが有意：{ra.text}</span>
                  <span className={s.bandLine}>F 検定で有意：{rf.text}</span>
                  <span className={s.bandLine}>
                    {alpha === ALPHA
                      ? `いまの ${k} 回で、独立な ${I0} 以上に見えるのは ${about(binomUpper(k, MULTI_REF, Math.ceil(INDEP * k)))}`
                      : `ボンフェローニでも、いまの ${k} 回で ${AT} を超えて見えるのは ${about(binomUpper(k, BONF_REF, Math.floor(ALPHA * k) + 1))}`}
                  </span>
                </>
              );
            })()}
          </p>
        );
        notes.push(
          alpha === ALPHA
            ? `同じ群を何度も使う両側の比べなので、有意が同じ実験に重なって出やすく、どれかが有意になる割合は独立な ${I0} より小さい`
            : `1 通り ${BT} なら、独立な ${PAIRS} 回でも 1−${fmt(1 - BONF, 3)}${sup(PAIRS)}≒${fmt((1 - (1 - BONF) ** PAIRS) * 100, 1)}%。ボンフェローニは、どれかが有意を ${AT} 以下に抑える`,
        );
        ctrl = choiceRow(
          [AT, `${BT}（ボンフェローニ）`],
          alpha === ALPHA ? 0 : 1,
          (i) => setAlpha(i === 0 ? ALPHA : BONF),
          "1 通りあたりの有意水準",
          "dx-alpha",
        );
        break;
      }
      default: {
        // block・break
        const b = SCALES[sc]!.v;
        const xa = form === "block" ? A.rec.map((sd) => pairOf(sd, b)) : A.rec.map((sd) => crdOf(sd, b));
        const xb = form === "block" ? B.rec.map((sd) => crdOf(sd, b)) : B.rec.map((sd) => bigOf(sd, b));
        const k = Math.min(xa.length, xb.length);
        const nameA = form === "block" ? "対にした割り付け" : "完全無作為化（14 店ずつ）";
        const nameB = form === "block" ? "全部くじ（完全無作為化）" : "大きい店から入れた";
        const seA = Math.sqrt(form === "block" ? pairVar(b) : crdVar(b)),
          seB = Math.sqrt(form === "block" ? crdVar(b) : 4 / 28);
        const cB = form === "block" ? 0 : bigFirstBias(b);
        if (form === "block") {
          tiles = [
            tile("dx-got-1", `${nameA}：推定値の標準偏差`, f2(sdOf(xa)), `標準誤差 ${f2(seA)}`),
            tile("dx-got-2", `${nameB}：推定値の標準偏差`, f2(sdOf(xb)), `標準誤差 ${f2(seB)}`),
          ];
          notes.push(
            `比：${f2(seA / seB)} 倍（理論の標準誤差の比）。${b === 0 ? "規模の効き方が 0 なら、組にしても全部くじとほぼ同じ" : "規模の違いは組の中の差にほとんど入らない"}`,
          );
          const v = (x: number) => (x * x) / (2 * (k - 1));
          const z = (seB - seA) / Math.sqrt(v(seA) + v(seB));
          notes.push(
            Math.abs(seA - seB) / Math.max(seA, seB) < 0.05
              ? `理論の標準誤差がほぼ同じなので、${k} 回ずつでは大小がどちらにも見える`
              : `理論どおりでも、2つの標準偏差の大小が逆に見えるのは、いまの ${k} 回ずつで ${about(normalCdf(-Math.abs(z)))}（正規の近似）`,
          );
        } else {
          tiles = [
            tile("dx-got-1", `${nameA}：中心`, f2(meanOf(xa)), "0"),
            tile("dx-got-2", `${nameB}：中心`, f2(meanOf(xb)), f2(cB)),
          ];
          notes.push(
            b === 0
              ? "規模の効き方が 0 なら、大きい店から入れても中心は 0 のまま（差は出ない）"
              : "規模の効果が施策の効果に混ざり（交絡）、くり返しても中心はずれたまま",
          );
          if (b > 0)
            notes.push(
              `理論どおりでも、大きい店から入れた側の中心が 0 のまわり（${f2(cB / 2)} より小さく）に見えるのは、いまの ${k} 回で ${about(normalCdf((cB / 2 - cB) / (seB / Math.sqrt(k))))}`,
            );
        }
        const rel = 2 / Math.sqrt(2 * (k - 1));
        const rows =
          form === "block"
            ? [
                { text: `${nameA}の標準偏差：${f2(seA * (1 - rel))}〜${f2(seA * (1 + rel))}`, out: OUT2 },
                { text: `${nameB}の標準偏差：${f2(seB * (1 - rel))}〜${f2(seB * (1 + rel))}`, out: OUT2 },
              ]
            : [
                {
                  text: `${nameA}の中心：${f2((-2 * seA) / Math.sqrt(k))}〜${f2((2 * seA) / Math.sqrt(k))}`,
                  out: OUT2,
                },
                {
                  text: `${nameB}の中心：${f2(cB - (2 * seB) / Math.sqrt(k))}〜${f2(cB + (2 * seB) / Math.sqrt(k))}`,
                  out: OUT2,
                },
              ];
        extra = (
          <section className={s.card}>
            {strip(xa, limOf(form)[0], limOf(form)[1], "dx-strip-a", nameA, [{ x: 0, name: "th", strong: true }])}
            {strip(xb, limOf(form)[0], limOf(form)[1], "dx-strip-b", nameB, [{ x: cB, name: "th", strong: true }])}
            <p className={s.muted} style={{ margin: 0 }}>
              点線：理論の中心
            </p>
          </section>
        );
        band = (
          <p className={s.muted} data-testid="dx-band">
            理論どおりでも、取るたびに揺れる（{k} 回ずつ。ふつうはこの範囲。正規の近似）。2
            行は別々に起こしているので、どちらかが外に出るのは約{" "}
            {(
              anyOut(
                rows.map((r) => r.out),
                false,
              ) * 100
            ).toFixed(1)}
            %：
            {rows.map((r) => (
              <span key={r.text} className={s.bandLine}>
                {r.text}
              </span>
            ))}
          </p>
        );
        ctrl = choiceRow(
          SCALES.map((x) => x.name),
          sc,
          setSc,
          "規模の効き方",
          "dx-scale",
        );
        break;
      }
      case "size":
        extra = sizeCard();
        notes.push(
          "店の数を減らせるのは標準誤差の話だけ。対の t は自由度が「組の数−1」に減るので、店が少ないと境目が大きくなる",
        );
        break;
    }
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <VerdictHead moved={away.moved} cond={away.cond} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（
          {form === "multi" ? "参考（20 万回起こした値）" : "理論"}：{theory}）。予測は「
          {ch.choices[guess!]}」。
        </div>
        {tiles.length > 0 && <div className={s.tiles}>{tiles}</div>}
        {extra}
        {band}
        {notes.length > 0 && (
          <p className={s.muted} data-testid="dx-note">
            {notes.map((x) => (
              <span key={x} className={s.bandLine}>
                {x}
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
        case "split":
          return [
            "データの分散は「群の中の分散の平均」と「群の平均どうしの分散」の和に分かれる。データの数を掛けると、全体の平方和＝群の中の平方和＋群の間の平方和",
            "群の中の平方和は、各店の値と自分の群の平均との差だけで決まる。群の平均を動かしても、群の中の差は変わらない",
            "群の平均どうしの差を大きくすると、増えるのは群の間の平方和だけ。F＝群の間の平均平方÷群の中の平均平方は大きくなる",
            "群の中のばらつきを 2 倍にすると、群の中の平方和は 4 倍、F は 1/4 になる",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "fnull":
          return [
            "効果が同じでも、群の平均は週の揺れで少しずつ違うので、群の間の平方和は 0 にならない",
            "F は、群の間から見積もった σ² と群の中から見積もった σ² の比。H₀ のもとではどちらも同じ σ² を見積もるので、比は 1 のまわりに散らばる",
            `比の分母が揺れるぶん右に長く、平均は ${G0 * N0 - G0}÷${G0 * N0 - G0 - 2}≒${f2(fMean(G0 * N0 - G0))}（群の中の自由度が大きいほど 1 に近い）。1 より小さい実験の方が多い`,
            "カイ二乗検定の実験室 chisq-A-01「公正なさいころを 60 回振る。Σ(O−E)²÷E は、平均するといくつ？」では統計量の平均が自由度で増えたが、F は2つの見積もりを自由度で割った比なので、群の数を増やしても平均は 1 付近のまま",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "multi":
          return [
            `1 通りずつは ${AT} でも、${PAIRS} 通りもすると、どれかが有意になる割合は ${AT} よりずっと大きい`,
            `独立な ${PAIRS} 回なら ${INDEP_TXT}。2 群ずつの比べは同じ群を何度も使うので独立でなく、有意が同じ実験に重なって出やすい。その分、どれかが有意の割合は ${I0} より小さい（参考 約 ${fmt(MULTI_REF * 100, 0)}%）`,
            `F 検定 1 回で「どこかに差があるか」を調べれば ${AT}。${PAIRS} 通りをそれぞれ ${BT} で行う（ボンフェローニ）と、どれかが有意は ${AT} 以下`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "block":
          return [
            "全部くじでは、施策の群とほかの群に入る店の規模がくじで偏り、その偏りが推定のばらつきに入る",
            "規模の近い 2 店の組の中でくじを引くと、効果は組の中の差で測る。規模の違いは組の中の差にほとんど入らないので、推定のばらつきはほぼ週の揺れの分だけになる",
            `この店では、対にした割り付けの標準誤差は全部くじの約 ${fmt(ratio0, 1)} 倍。規模の効き方が 0 なら、組にしてもほぼ同じ`,
            "組にしたのに分析で組を無視して 2 群の t を使うと、標準誤差を大きく見積もり、差を見落としやすい",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "size":
          return [
            "対にした割り付けの分散は、全部くじの (1−似かた) 倍。標準誤差を同じにするには、店の数を (1−似かた) 倍にすればよい",
            `${N_CRD}×(1−${SIM0})＝${f2(N_CRD * (1 - SIM0))} 店。${f2(N_CRD * Math.sqrt(1 - SIM0))} 店は標準誤差の比 √(1−${SIM0})＝${f2(Math.sqrt(1 - SIM0))} を店の数にそのまま掛けた値`,
            `ただし ${pairShopsNeeded(N_CRD, SIM0)} 店（${pairShopsNeeded(N_CRD, SIM0) / 2} 組）の対の t は自由度 ${pairShopsNeeded(N_CRD, SIM0) / 2 - 1} で境目 ${f2(tCrit(pairShopsNeeded(N_CRD, SIM0) / 2 - 1))}、${N_CRD} 店なら ${f2(tCrit(N_CRD - 2))}。同じなのは標準誤差だけ`,
            "似かたが 0 なら、組にしても店は減らず、自由度だけが減って損になる",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "break":
          return [
            "完全無作為化では、どの店も施策に入る確率が同じなので、割り付けを引き直した平均で、2 群の規模の差は 0（1 回では差が残る）",
            `大きい店から入れると、施策の群はいつも大きい店。規模の効果（効き方×順位の差 14＝${f2(bigFirstBias(b0))} 万円）が施策の効果に混ざる（交絡）`,
            "何回くり返しても同じ店の組み合わせなので、中心はずれたまま。くり返しても中心は動かない",
            "規模は測ってあれば組を作れる。測っていない要因（店長の熱意など）も規模と関係するかもしれないので、割り付けはくじで決める",
            `題の問いへの答え：${ch.answer}`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="dx-reason">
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

/** t(df) の両側 5% の点（二分法） */
function tCrit(df: number) {
  let lo = 0,
    hi = 50;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (tSfTwo(m, df) > 0.05) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
const tSfTwo = (t: number, df: number) => 2 * (1 - tCdf(t, df));

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function DoeEntry(props: {
  def: DoeDef;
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
        : open === "fnull"
          ? "shape"
          : open === "multi"
            ? "prob"
            : open === "block"
              ? "spread"
              : open === "size"
                ? "plan"
                : "var";
    const groups: MenuGroup[] = (def.catalog ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      items: g.items
        .filter((it) => !it.retired)
        .map((it) =>
          it.open && ((DOE_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: formOf(it.open), title: it.title }
            : { id: it.id, key: short(it.id), form: "var" as const, title: it.title, draft: true },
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
  const form: DoeForm | "break" = cx
    ? "break"
    : (DOE_FORMS as readonly string[]).includes(pick)
      ? (pick as DoeForm)
      : "split";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <DoeQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
