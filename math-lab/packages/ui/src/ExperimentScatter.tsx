// 相関・回帰の実験室（model: scatter。stats2-course の issue 609 の段5 の 4。渡辺さん 2026-12-02）：
// 決めた x に y を種つきで起こした散布図（1組＝n 点）を何組も作り、相関係数 r・回帰直線の傾き b・決定係数 R² を組ごとに出す。
// いちばん新しい組の散布図（点・当てはめた直線・本当の平均の線）と、組ごとの値の分かれ方（ヒストグラム）を理論と比べる。
// 1回の実験の単位の呼び名は「組」。照らしはいつも理論（engine の scatter.ts）から決め、予測や実験の値で決めない。
// 問いの形：spread（散らばりを2倍）・identity（b と r·s_y/s_x）・r2（r と R²）・null（関係がないときの r）・partial（気温をそろえる）・
// design（傾きの揺れ）・break:<反例>（曲がった平均）。
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  anyOut,
  countBand,
  createRandom,
  designX,
  fitLine,
  fitMeanAt,
  fitSdAt,
  medianBand,
  normalCdf,
  partialNullCdf,
  rCdf,
  sdBand,
  meanY,
  rMedian,
  rNullDensity,
  rNullTail,
  scatterSet,
  slopeSd,
  withinR,
  type Fit,
  type ScatterSet,
  type ScatterSpec,
} from "@math-lab/engine";
import { FoundContext, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import { VerdictHead } from "./probParts";
import s from "./Experiment.module.css";

export type ScatterTheme = {
  id: string;
  name: string;
  /** 古いデータの場面の絵文字。画面には出さない（画面の原則 18） */
  icon?: string;
  /** 横軸・縦軸の名前（単位つき） */
  x: string;
  y: string;
  story?: string;
};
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
type ScatterBreak = {
  id: string;
  name: string;
  breaks: string;
  /** curve：y の平均が x の2次で曲がる（y の平均＝α＋βx＋curve·x²）。誤差は正規・独立のまま */
  mechanism: { kind: "curve"; curve: number };
  concept?: string;
  text: string;
  story?: string;
};
export type ScatterDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "scatter";
  themes: ScatterTheme[];
  counterexamples?: ScatterBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type ScatterForm = "spread" | "identity" | "r2" | "null" | "partial" | "design";
export const SCATTER_FORMS: readonly ScatterForm[] = ["spread", "identity", "r2", "null", "partial", "design"];

type Line = Extract<ScatterSpec, { kind: "line" }>;
/** 問いごとに決めた起き方（予測の問いで聞く条件。観察のつまみで動かしても照らしは変えない） */
const BASE: Line = { kind: "line", n: 10, xmin: 0, xmax: 10, alpha: 0, beta: 1, sigma: 1.5 };
const SPREAD_B: Line = { ...BASE, sigma: 3 };
const NULL_N = [10, 30];
const CUT = 0.5;
/** ② 教材上の設定値：有意水準（null の選び肢の「約 5%」と揺れの範囲の外に出る割合）。stats2-course の issue 698 */
const ALPHA = 0.05;
const AT = `${Math.round(ALPHA * 100)}%`;
/** r2 の「なぜ」で並べる r の例（③ 実験条件） */
const R2_EX = [0.7, 0.9] as const;
/** 反例（break）の問いで聞く点の数（観察のつまみの始まり） */
const CURVE_N0 = 10;
/** B-01（決定係数）で見る r とその幅。文・選び肢・タイルはここから出す（stats2-course の issue 698） */
const R2_R = 0.5,
  R2_W = 0.05;
const CONF: Extract<ScatterSpec, { kind: "confound" }> = {
  kind: "confound",
  levels: [20, 25, 30],
  m: 10,
  ax: 0,
  cx: 2,
  sx: 4,
  ay: 0,
  cy: 1,
  sy: 2,
};
const DESIGN_A: Line = { ...BASE, sigma: 3, xmax: 20 };
const DESIGN_B: Line = { ...BASE, sigma: 3, n: 20 };
const CURVE_X0 = 10;

const fmtR = (v: number) => String(Number(v.toFixed(2)));
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const med = (xs: number[]) => {
  if (!xs.length) return undefined;
  const t = [...xs].sort((a, b) => a - b);
  return t.length % 2 ? t[(t.length - 1) / 2]! : (t[t.length / 2 - 1]! + t[t.length / 2]!) / 2;
};
const sdOf = (xs: number[]) => {
  if (xs.length < 2) return undefined;
  const m = xs.reduce((a, v) => a + v, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (xs.length - 1));
};

/** r の値が 0.45〜0.55 になる σ（BASE の x と β で、r の中央値が 0.5）。B-01 で「r が 0.5 くらいの組」を多く作る */
const R2_SPEC: Line = (() => {
  let lo = 1,
    hi = 40;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (rMedian({ ...BASE, sigma: mid }).median > R2_R) lo = mid;
    else hi = mid;
  }
  return { ...BASE, sigma: (lo + hi) / 2 };
})();

type Rec = { fit: Fit; extra: number };
/** 組を起こし続けるフック。条件が変わったら、keep のときは前と同じ組の数をすぐ起こし直す（観察の段のつまみ） */
function useSets(spec: ScatterSpec, seed: number, extraOf: (set: ScatterSet, fit: Fit) => number, keep = false) {
  const rng = useRef(createRandom(seed));
  const [recs, setRecs] = useState<Rec[]>([]);
  const [last, setLast] = useState<ScatterSet | undefined>(undefined);
  const count = useRef(0);
  count.current = recs.length;
  const { start, stop } = useRunner();
  const draw = (m: number, cur: Rec[]) => {
    const out = [...cur];
    let set: ScatterSet | undefined;
    for (let i = 0; i < m; i++) {
      set = scatterSet(rng.current, spec);
      const fit = fitLine(set.x, set.y);
      out.push({ fit, extra: extraOf(set, fit) });
    }
    if (set) setLast(set);
    return out;
  };
  useEffect(() => {
    stop();
    rng.current = createRandom(seed);
    setLast(undefined);
    setRecs(draw(keep ? count.current : 0, []));
  }, [JSON.stringify(spec), seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (c: number) => {
    stop();
    if (c <= 10 || reduced()) {
      setRecs((cur) => draw(c, cur));
      return;
    }
    let done = 0;
    const per = Math.ceil(c / 10);
    start(() => {
      const m = Math.min(per, c - done);
      done += m;
      setRecs((cur) => draw(m, cur));
      return done >= c;
    }, 45);
  };
  const clear = () => {
    stop();
    rng.current = createRandom(seed);
    setLast(undefined);
    setRecs([]);
  };
  return { recs, last, run, clear, H: recs.length };
}

/** 散布図：点・当てはめた直線（実線）・本当の平均（点線）。物差しは理論から決め、起こした値で動かさない（原則 1）。
 *  枠の外の点は端に寄せて白抜きで描く（黙って切らない。docs/rollout.md 6） */
let plotSeq = 0;
function Plot({
  set,
  fit,
  xr,
  yr,
  truth,
  groups,
  groupUnit = "",
  xLabel,
  yLabel,
  label,
  pointName = "1組の点",
  fitName = "当てはめた直線",
  truthName = "本当の平均",
}: {
  set?: ScatterSet;
  fit?: Fit;
  xr: [number, number];
  yr: [number, number];
  truth?: (x: number) => number;
  groups?: number[];
  groupUnit?: string;
  xLabel: string;
  yLabel: string;
  label: string;
  pointName?: string;
  fitName?: string;
  truthName?: string;
}) {
  const W = 320,
    H = 230,
    L = 30,
    T = 10,
    R = W - 8,
    B = 168;
  const [clip] = useState(() => `sc-clip-${++plotSeq}`);
  const X = (v: number) => L + ((v - xr[0]) / (xr[1] - xr[0])) * (R - L);
  const Y = (v: number) => B - ((v - yr[0]) / (yr[1] - yr[0])) * (B - T);
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const steps = 40;
  const truthPts = truth
    ? Array.from({ length: steps + 1 }, (_, i) => xr[0] + ((xr[1] - xr[0]) * i) / steps)
        .map((x) => `${X(x)},${Y(truth(x))}`)
        .join(" ")
    : "";
  const shapes = ["circle", "rect", "tri"] as const;
  const lv = groups ? [...new Set(groups)].sort((a, b) => a - b) : [];
  const anyOut = !!set?.x.some((x, i) => x < xr[0] || x > xr[1] || set.y[i]! < yr[0] || set.y[i]! > yr[1]);
  const fmt = (v: number) => (Math.abs(v) >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="sc-plot">
      <defs>
        <clipPath id={clip}>
          <rect x={L} y={T} width={R - L} height={B - T} />
        </clipPath>
      </defs>
      <line x1={L} x2={R} y1={B} y2={B} className={s.base} />
      <line x1={L} x2={L} y1={T} y2={B} className={s.base} />
      {/* 目盛り：両端の値（傾きや範囲を図から読めるように） */}
      <text x={L} y={B + 12} textAnchor="start" className={s.tick}>
        {fmt(xr[0])}
      </text>
      <text x={R} y={B + 12} textAnchor="end" className={s.tick}>
        {fmt(xr[1])}
      </text>
      <text x={L - 3} y={B} textAnchor="end" className={s.tick}>
        {fmt(yr[0])}
      </text>
      <text x={L - 3} y={T + 8} textAnchor="end" className={s.tick}>
        {fmt(yr[1])}
      </text>
      {/* 線は枠で切る（端を縦に寄せると傾きが変わって見える） */}
      <g clipPath={`url(#${clip})`}>
        {truth && <polyline points={truthPts} className={s.scTruth} data-testid="sc-truth" />}
        {fit && (
          <line
            x1={X(xr[0])}
            x2={X(xr[1])}
            y1={Y(fit.a + fit.b * xr[0])}
            y2={Y(fit.a + fit.b * xr[1])}
            className={s.scFit}
            data-testid="sc-fit"
          />
        )}
      </g>
      {set?.x.map((x, i) => {
        const y = set.y[i]!;
        const out = x < xr[0] || x > xr[1] || y < yr[0] || y > yr[1];
        const cx = clamp(X(x), L, R),
          cy = clamp(Y(y), T, B);
        const g = groups ? lv.indexOf(groups[i]!) : 0;
        const shape = shapes[g % 3];
        const cls = out ? s.scOut : groups ? [s.scG0, s.scG1, s.scG2][g % 3] : s.scPt;
        return shape === "rect" ? (
          <rect key={i} x={cx - 3} y={cy - 3} width={6} height={6} className={cls} />
        ) : shape === "tri" ? (
          <polygon key={i} points={`${cx},${cy - 4} ${cx - 4},${cy + 3} ${cx + 4},${cy + 3}`} className={cls} />
        ) : (
          <circle key={i} cx={cx} cy={cy} r={3.2} className={cls} />
        );
      })}
      <text x={L} y={B + 26} className={s.tick}>
        横：{xLabel}　縦：{yLabel}
      </text>
      {/* 凡例は2行：1行目は点（群の形）、2行目は線と枠の外の印。1行にすると 320 の幅を超えて右端で切れる（黙って切らない。公開前のレビュー 3回目） */}
      <g data-testid="sc-legend">
        <text x={L} y={B + 40} className={s.tick}>
          {groups
            ? `点：${pointName}（形は${lv.map((v, i) => `${["●", "■", "▲"][i % 3]}${v}${groupUnit}`).join(" ")}）`
            : `●：${pointName}`}
        </text>
        <text x={L} y={B + 54} className={s.tick}>
          {[fit ? `実線：${fitName}` : "", truth ? `点線：${truthName}` : "", anyOut ? "○：枠の外" : ""]
            .filter(Boolean)
            .join("　")}
        </text>
      </g>
    </svg>
  );
}

/** 組ごとの値の分かれ方。横は理論から決めた範囲で固定し、外に出た値は棒に入れず、凡例に「枠の外 N 組」と数を出す（黙って切らない）。
 *  dens があれば理論の密度を点線で重ね、mark があれば理論の値に縦の線を引く */
function Hist({
  xs,
  lo,
  hi,
  bins,
  dens,
  mark,
  markName = "理論の値",
  hiPred,
  label,
  axis,
}: {
  xs: number[];
  lo: number;
  hi: number;
  bins: number;
  dens?: (v: number) => number;
  mark?: number;
  markName?: string;
  hiPred?: (v: number) => boolean;
  label: string;
  axis: string;
}) {
  const W = 320,
    H = 150,
    T = 10,
    B = 120;
  const w = (hi - lo) / bins;
  const cnt = Array.from({ length: bins }, () => 0);
  let under = 0,
    over = 0;
  for (const v of xs) {
    if (v < lo) under++;
    else if (v >= hi) over++;
    else cnt[Math.min(bins - 1, Math.floor((v - lo) / w))]!++;
  }
  const n = xs.length || 1;
  const dn = cnt.map((c) => c / n / w);
  const dMax = Math.max(
    1e-9,
    ...(dens ? Array.from({ length: 81 }, (_, i) => dens(lo + ((hi - lo) * i) / 80)) : []),
    ...dn,
  );
  const X = (v: number) => ((v - lo) / (hi - lo)) * W;
  const Y = (d: number) => B - (Math.min(d, dMax * 1.15) / (dMax * 1.15)) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="sc-hist">
      {dn.map((d, i) =>
        d > 0 ? (
          <rect
            key={i}
            x={X(lo + i * w) + 0.5}
            y={Y(d)}
            width={Math.max(1, (W * w) / (hi - lo) - 1)}
            height={B - Y(d)}
            className={hiPred?.(lo + (i + 0.5) * w) ? s.cntHi : s.bar}
          />
        ) : null,
      )}
      {dens && (
        <polyline
          points={Array.from({ length: 81 }, (_, i) => lo + ((hi - lo) * i) / 80)
            .map((v) => `${X(v)},${Y(dens(v))}`)
            .join(" ")}
          className={s.scTruth}
        />
      )}
      {mark !== undefined && (
        <g className={s.refLine} data-testid="sc-mark">
          <line x1={X(mark)} x2={X(mark)} y1={T} y2={B} style={{ strokeWidth: 1.6 }} />
        </g>
      )}
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      <text x={0} y={B + 14} className={s.tick}>
        {r2(lo)}
      </text>
      <text x={W} y={B + 14} textAnchor="end" className={s.tick}>
        {r2(hi)}
      </text>
      <text x={W / 2} y={B + 14} textAnchor="middle" className={s.tick}>
        {axis}
      </text>
      <text x={0} y={B + 28} className={s.tick}>
        棒：組の割合{dens ? "　点線：理論" : ""}
        {mark !== undefined ? `　縦線：${markName}` : ""}
        {under + over > 0 ? `　枠の外 ${under + over} 組（端に数えない）` : ""}
      </text>
    </svg>
  );
}

type QProps = { def: ScatterDef; item?: CatalogItem; seed?: number; onBack?: () => void };

export function ScatterQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: QProps & { form: ScatterForm | "break"; cx?: ScatterBreak }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [theme, setTheme] = useState(def.themes[0]!);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [curveN, setCurveN] = useState(CURVE_N0);
  useEffect(() => setGuess(undefined), [theme]);
  const ownScene = form === "null" || form === "partial" || form === "break";
  const curved: Line | undefined = cx ? { ...BASE, sigma: 2, curve: cx.mechanism.curve, xc: 0, n: curveN } : undefined;
  const curvedAsked: Line | undefined = cx ? { ...BASE, sigma: 2, curve: cx.mechanism.curve, xc: 0 } : undefined;
  const conds: { spec: ScatterSpec; name: string }[] = (() => {
    switch (form) {
      case "spread":
        return [
          { spec: BASE, name: `散らばり σ＝${BASE.sigma}` },
          { spec: SPREAD_B, name: `散らばり σ＝${SPREAD_B.sigma}（2倍）` },
        ];
      case "identity":
        return [{ spec: { ...BASE, sigma: 3 }, name: "1組 10 点" }];
      case "r2":
        return [{ spec: R2_SPEC, name: `相関係数が ${R2_R} くらいの組` }];
      case "null":
        // 「組」は作ったデータの数に使うので、1つのデータの数は「点（日分）」と呼ぶ（⑦ の 4）
        return NULL_N.map((n) => ({ spec: { kind: "indep", n } as ScatterSpec, name: `1組 ${n} 点（${n} 日分）` }));
      case "partial":
        return [{ spec: CONF, name: "30 日（気温 20・25・30℃ を 10 日ずつ）" }];
      case "design":
        return [
          { spec: DESIGN_A, name: "x の幅を2倍（0〜20、10 点）" },
          { spec: DESIGN_B, name: "点を2倍（0〜10、20 点）" },
        ];
      case "break":
        return [
          { spec: { ...BASE, sigma: 2, n: curveN }, name: "比べる側（平均が直線）" },
          { spec: curved!, name: cx?.name ?? "" },
        ];
    }
  })();
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const keep = stage === 2;
  const extraOf = (set: ScatterSet, fit: Fit) =>
    form === "partial"
      ? withinR(set)
      : form === "identity"
        ? Math.abs(fit.b - (fit.r * fit.sy) / fit.sx)
        : form === "break"
          ? fit.a + fit.b * CURVE_X0
          : fit.r2;
  // 散らばりを2倍する問い・反例は、2つの条件を同じ乱数（同じ種）で起こす（同じ条件は同じ標本で。docs/rollout.md 6）
  const paired = form === "spread" || form === "break";
  const A = useSets(conds[0]!.spec, seed0, extraOf, keep);
  const Bc = useSets((conds[1] ?? conds[0]!).spec, paired ? seed0 : seed0 + 1, extraOf, keep);
  const two = conds.length === 2;
  const H = two ? Math.min(A.H, Bc.H) : A.H;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      A.clear();
      Bc.clear();
      setCurveN(10);
    }
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };
  // 理論の値（照らしは予測で聞いた条件で決める）
  const mA = rMedian(BASE).median,
    mB = rMedian(SPREAD_B).median;
  const nullP = NULL_N.map((n) => rNullTail(n, CUT));
  const sdA = slopeSd(DESIGN_A),
    sdB = slopeSd(DESIGN_B),
    sd0 = slopeSd({ ...BASE, sigma: 3 });
  const gap = curvedAsked ? fitMeanAt(curvedAsked, CURVE_X0) - meanY(curvedAsked, CURVE_X0) : 0;
  const confR = (() => {
    const L = CONF.levels,
      mz = L.reduce((a, v) => a + v, 0) / L.length;
    const vz = L.reduce((a, v) => a + (v - mz) ** 2, 0) / L.length;
    return (
      (CONF.cx * CONF.cy * vz) / Math.sqrt((CONF.cx ** 2 * vz + CONF.sx ** 2) * (CONF.cy ** 2 * vz + CONF.sy ** 2))
    );
  })();
  const xL = ownScene || form === "design" ? "x" : theme.x,
    yL = ownScene || form === "design" ? "y" : theme.y;
  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "spread": {
        // 選び肢はどれも数を持たせ、よくある誤り（r が半分）も入れる（公開前のレビュー 2026-12-02）。括弧のないものだけが答え、という形にしない（仮説検定の実験室の読み直し 2026-12-02）
        const c1 = `r は約 ${r2(mB)} に下がり、b の中央値は変わらない`,
          c2 = `r は半分の約 ${r2(mA / 2)} になり、b の中央値は変わらない`,
          c3 = `r は約 ${r2(mA)} のまま、b の中央値が半分の約 ${BASE.beta / 2} になる`;
        return {
          ask: `${xL}（0〜10）を 10 点決め、${yL}の平均は傾き 1 の直線（${xL}が 1 増えると平均 1 増える）とする。直線のまわりの散らばり σ を ${BASE.sigma} から ${SPREAD_B.sigma} に2倍にすると、作った組の相関係数 r の中央値（いまは約 ${r2(mA)}）と、回帰直線の傾き b の中央値は？`,
          choices: [c1, c2, c3],
          answer: mB < mA - 0.05 && mB > mA * 0.6 ? c1 : mB <= mA * 0.6 ? c2 : c3,
        };
      }
      case "identity":
        return {
          ask: "1組 10 点の散布図を何組も作る。回帰直線の傾き b と、相関係数 r に標準偏差の比 s_y/s_x を掛けた値は？",
          choices: ["n が大きいと近づく", "どの組でもちょうど等しい", "多くの組の平均でだけ等しい"],
          answer: "どの組でもちょうど等しい",
        };
      case "r2":
        return {
          ask: `相関係数 r が ${R2_R} くらいの組では、${yL}の平方和（平均からのずれの2乗の和）のうち、回帰直線で説明できる割合（決定係数 R²）は？`,
          // 選び肢：r をそのまま・r²（答え）・√r。答えは R²＝r² から選ぶ（書き写さない。stats2-course の issue 698）
          choices: [
            `約 ${Math.round(R2_R * 100)}%`,
            `約 ${Math.round(R2_R ** 2 * 100)}%`,
            `約 ${Math.round(Math.sqrt(R2_R) * 100)}%`,
          ],
          answer: `約 ${Math.round(R2_R ** 2 * 100)}%`,
        };
      case "null": {
        const c1 = `どちらも約 ${AT}`,
          c2 = `10 点で約 ${Math.round(nullP[0]! * 100)}%、30 点で約 ${AT}`,
          c3 = `10 点で約 ${Math.round(nullP[0]! * 100)}%、30 点で約 ${r2(nullP[1]! * 100)}%`;
        return {
          ask: `関係がない（独立な）2つの量を、10 日分（10 点）と 30 日分（30 点）ずつ取って相関係数 r を出すことを、何組もくり返す。|r| が ${CUT} 以上（${CUT} 以上か −${CUT} 以下）になる組の割合は？`,
          choices: [c1, c2, c3],
          answer: nullP[1]! < nullP[0]! / 5 ? c3 : Math.abs(nullP[0]! - ALPHA) < 0.02 ? c1 : c2,
        };
      }
      case "partial": {
        // 実験の作り方（気温だけでつながる）は予測の段に出し、全体と気温をそろえた中の両方を聞く。
        // 作り方だけでは「全体も 0」と取り違えうるので、擬相関の発見が予測に入る（⑦ 2。公開前のレビュー 2回目 2026-12-02）。
        // 「偏相関」の名前は観察の段で出す
        const c1 = `全体も、気温をそろえた中も約 ${confR.toFixed(1)}`,
          c2 = `全体は約 ${confR.toFixed(1)}、気温をそろえた中は 0 のまわり`,
          c3 = "全体も、気温をそろえた中も 0 のまわり";
        return {
          ask: "30 日分を何組も作り、組ごとに、アイスの売上と水の事故の件数の相関係数を2通りに出す：30 日の全体で1つと、同じ気温の日どうし（気温をそろえた中）で1つ。作った組の中央値は？",
          choices: [c1, c2, c3],
          answer: confR > 0.3 ? c2 : c3,
        };
      }
      case "design": {
        const c1 = "x の幅を2倍に広げる（0〜20 に 10 点）",
          c2 = "同じ幅で点を2倍に増やす（0〜10 に 20 点）",
          c3 = "どちらも同じだけ小さくなる";
        return {
          ask: `x を 0〜10 に 10 点、散らばり σ＝3 で回帰直線を当てはめると、傾き b は組ごとに揺れる（標準偏差 約 ${r2(sd0)}）。揺れを小さくするには、どちらが効く？`,
          choices: [c1, c2, c3],
          answer: sdA < sdB - 0.01 ? c1 : sdB < sdA - 0.01 ? c2 : c3,
        };
      }
      case "break":
        return {
          ask: `${cx?.name ?? ""}：y の平均が x について曲がっている（y の平均＝x＋${cx?.mechanism.curve}x²。x＝${CURVE_X0} の本当の平均は ${r2(curvedAsked ? meanY(curvedAsked, CURVE_X0) : 0)}）。10 点に直線を当てはめ、x＝${CURVE_X0} での見込み ŷ を出すことをくり返すと、多くの組の平均で、本当の平均より？`,
          choices: ["同じ（ずれない）", "高い", "低い"],
          answer: gap < -0.5 ? "低い" : gap > 0.5 ? "高い" : "同じ（ずれない）",
        };
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);
  // 散布図の物差し（理論から）
  const ranges = (spec: ScatterSpec): { xr: [number, number]; yr: [number, number] } => {
    if (spec.kind === "indep") return { xr: [-3.2, 3.2], yr: [-3.2, 3.2] };
    if (spec.kind === "confound") {
      const zs = spec.levels;
      const xs = zs.map((z) => spec.ax + spec.cx * z),
        ys = zs.map((z) => spec.ay + spec.cy * z);
      return {
        xr: [Math.min(...xs) - 3 * spec.sx, Math.max(...xs) + 3 * spec.sx],
        yr: [Math.min(...ys) - 3 * spec.sy, Math.max(...ys) + 3 * spec.sy],
      };
    }
    const ms = designX(spec).map((x) => meanY(spec, x));
    return { xr: [spec.xmin, spec.xmax], yr: [Math.min(...ms) - 3 * spec.sigma, Math.max(...ms) + 3 * spec.sigma] };
  };
  const plotCard = (c: { spec: ScatterSpec; name: string }, I: ReturnType<typeof useSets>, testid: string) => {
    const rg = ranges(c.spec);
    const sp = c.spec;
    return (
      <section className={s.card}>
        <p className={s.h}>
          {c.name}
          <span data-testid={testid} style={{ whiteSpace: "nowrap" }}>
            {I.H.toLocaleString()} 組
          </span>
        </p>
        <Plot
          set={I.last}
          fit={I.recs.at(-1)?.fit}
          xr={rg.xr}
          yr={rg.yr}
          truth={sp.kind === "line" ? (x) => meanY(sp, x) : undefined}
          groups={sp.kind === "confound" ? I.last?.z : undefined}
          groupUnit="℃"
          pointName={sp.kind === "confound" ? "1日" : "1組の点"}
          xLabel={sp.kind === "confound" ? "アイスの売上（万円）" : xL}
          yLabel={sp.kind === "confound" ? "水の事故（件）" : yL}
          label={`${c.name}のいちばん新しい組の散布図`}
        />
        {I.recs.length > 0 && (
          <p className={s.muted} data-testid={`${testid}-last`}>
            いちばん新しい組：r＝{r2(I.recs.at(-1)!.fit.r)}　b＝{r2(I.recs.at(-1)!.fit.b)}
            {form === "identity"
              ? `　s_x＝${r2(I.recs.at(-1)!.fit.sx)}　s_y＝${r2(I.recs.at(-1)!.fit.sy)}　r·s_y/s_x＝${r2((I.recs.at(-1)!.fit.r * I.recs.at(-1)!.fit.sy) / I.recs.at(-1)!.fit.sx)}`
              : ""}
            {`　R²＝${r2(I.recs.at(-1)!.fit.r2)}`}
          </p>
        )}
      </section>
    );
  };
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story =
      form === "break"
        ? (cx?.story ?? "")
        : form === "null"
          ? "関係がない2つの量（たとえば、別々の店のある日の来店客数と、別の町の気温）を、同じ日の組にして並べる。"
          : form === "partial"
            ? "夏の30日。気温は 20・25・30℃ の3通りで、10 日ずつ。この実験の作り方：気温が高い日ほどアイスがよく売れ、水の事故も多い。アイスと事故は、気温を通してだけつながる（アイスが事故を起こすことはない）。"
            : form === "design"
              ? "回帰直線の傾きを、組ごとの揺れが小さくなるように調べたい。"
              : (theme.story ?? "");
    body = (
      <>
        {!ownScene && form !== "design" && def.themes.length > 1 && (
          <div className={s.themes} role="radiogroup" aria-label="テーマ">
            {def.themes.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={t.id === theme.id}
                onClick={() => {
                  haptic();
                  setTheme(t);
                }}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="sc-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="sc-pred">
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
        data-testid="sc-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で作ってみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        {plotCard(conds[0]!, A, "sc-h1")}
        {two && plotCard(conds[1]!, Bc, "sc-h2")}
      </>
    );
    const runBoth = (c: number) => {
      A.run(c);
      if (two) Bc.run(c);
    };
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runBoth(1)} data-testid="sc-run-1">
            1 組
          </button>
          <button type="button" className={s.primary} onClick={() => runBoth(1000)} data-testid="sc-run-1000">
            ▶ 1000 組
          </button>
        </div>
        <button type="button" className={s.next} disabled={H < 100} onClick={() => go(2)} data-testid="sc-to-observe">
          {H < 100 ? `あと ${100 - H} 組で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const rs = (I: ReturnType<typeof useSets>) => I.recs.map((x) => x.fit.r);
    const bs = (I: ReturnType<typeof useSets>) => I.recs.map((x) => x.fit.b);
    const ex = (I: ReturnType<typeof useSets>) => I.recs.map((x) => x.extra);
    const num = (v: number | undefined) => (v === undefined ? "—" : r2(v));
    const tile = (id: string, name: string, got: string, th: string) => (
      <div data-testid={id} key={id}>
        {name}
        <b>{got}</b>
        <i>理論 {th}</i>
      </div>
    );
    const theory = (() => {
      switch (form) {
        case "spread":
          return `r の中央値は ${r2(mA)} → ${r2(mB)}、b の中央値はどちらも 1（b の揺れは2倍）`;
        case "identity":
          return "b＝r·s_y/s_x はデータの値についての恒等式";
        case "r2":
          return `単回帰では R²＝r²。r＝${R2_R} なら ${fmtR(R2_R ** 2)}`;
        case "null":
          return `P(|r|≧${CUT}) は 10 点で ${pct(nullP[0]!)}、30 点で ${pct(nullP[1]!)}（t 分布から）`;
        case "partial":
          return `気温をそろえた中の相関（偏相関）は 0、全体の相関は正（日数を限りなく増やすと ${r2(confR)}）`;
        case "design":
          return `b の標準偏差は 幅2倍：${r2(sdA)}（${r2(sdA / sd0)} 倍）・点2倍：${r2(sdB)}（${r2(sdB / sd0)} 倍）`;
        case "break":
          return `x＝${CURVE_X0} の見込みの平均は本当の平均より ${r2(gap)}（データを増やしても縮まない）`;
      }
    })();
    let charts: ReactNode = null;
    let tiles: ReactNode[] = [];
    let band: string[] = [];
    let bandOut: number[] = [];
    switch (form) {
      case "spread":
        charts = (
          <>
            {plotCard(conds[0]!, A, "sc-h1")}
            {plotCard(conds[1]!, Bc, "sc-h2")}
            <section className={s.card}>
              <p className={s.h}>
                組ごとの r（上：σ＝{BASE.sigma}、下：σ＝{SPREAD_B.sigma}）
              </p>
              <Hist xs={rs(A)} lo={0} hi={1} bins={40} mark={mA} label={`σ＝${BASE.sigma} の r の分かれ方`} axis="r" />
              <Hist
                xs={rs(Bc)}
                lo={0}
                hi={1}
                bins={40}
                mark={mB}
                label={`σ＝${SPREAD_B.sigma} の r の分かれ方`}
                axis="r"
              />
            </section>
          </>
        );
        tiles = [
          tile("sc-rmed-1", `r の中央値（σ＝${BASE.sigma}）`, num(med(rs(A))), r2(mA)),
          tile("sc-rmed-2", `r の中央値（σ＝${SPREAD_B.sigma}）`, num(med(rs(Bc))), r2(mB)),
          tile("sc-bmed-1", `b の中央値（σ＝${BASE.sigma}）`, num(med(bs(A))), "1"),
          tile("sc-bmed-2", `b の中央値（σ＝${SPREAD_B.sigma}）`, num(med(bs(Bc))), "1"),
          tile("sc-bsd-1", `b の標準偏差（σ＝${BASE.sigma}）`, num(sdOf(bs(A))), r2(slopeSd(BASE))),
          tile("sc-bsd-2", `b の標準偏差（σ＝${SPREAD_B.sigma}）`, num(sdOf(bs(Bc))), r2(slopeSd(SPREAD_B))),
        ];
        break;
      case "identity":
        charts = plotCard(conds[0]!, A, "sc-h1");
        tiles = [
          tile(
            "sc-diff",
            "|b − r·s_y/s_x| のいちばん大きい組",
            A.H ? (Math.max(...ex(A)) < 1e-9 ? "0" : r2(Math.max(...ex(A)))) : "—",
            "0（どの組でも）",
          ),
          tile("sc-bmed-1", "b の中央値", num(med(bs(A))), "1"),
        ];
        break;
      case "r2": {
        const near = A.recs.filter((x) => Math.abs(x.fit.r - R2_R) <= R2_W);
        const r2m = near.length ? near.reduce((a, x) => a + x.fit.r2, 0) / near.length : undefined;
        charts = (
          <>
            {plotCard(conds[0]!, A, "sc-h1")}
            <section className={s.card}>
              <p className={s.h}>組ごとの (r, R²)（いちばん新しい 300 組。点線は R²＝r²）</p>
              <Plot
                set={{ x: A.recs.slice(-300).map((x) => x.fit.r), y: A.recs.slice(-300).map((x) => x.fit.r2) }}
                xr={[-0.2, 1]}
                yr={[0, 1]}
                truth={(r) => r * r}
                truthName="R²＝r²"
                xLabel="r"
                yLabel="R²"
                label="組ごとの r と R² の散布図"
                pointName="1組"
              />
            </section>
          </>
        );
        tiles = [
          tile(
            "sc-r2near",
            `r が ${fmtR(R2_R - R2_W)}〜${fmtR(R2_R + R2_W)} の組（${near.length} 組）の R² の平均`,
            num(r2m),
            `約 ${fmtR(R2_R ** 2)}`,
          ),
          tile(
            "sc-r2eq",
            "R² と r² のずれのいちばん大きい組",
            A.H ? (Math.max(...A.recs.map((x) => Math.abs(x.fit.r2 - x.fit.r ** 2))) < 1e-9 ? "0" : "≠0") : "—",
            "0（どの組でも）",
          ),
        ];
        break;
      }
      case "null":
        charts = (
          <section className={s.card}>
            <p className={s.h}>組ごとの r（横は −1〜1 で固定。目立たせたのは |r|≧{CUT}）</p>
            {[A, Bc].map((I, i) => (
              <div key={i}>
                <p className={s.muted}>{conds[i]!.name}</p>
                <Hist
                  xs={rs(I)}
                  lo={-1}
                  hi={1}
                  bins={40}
                  dens={(v) => rNullDensity(NULL_N[i]!, v)}
                  hiPred={(v) => Math.abs(v) >= CUT}
                  label={`${conds[i]!.name}の r の分かれ方`}
                  axis="r"
                />
              </div>
            ))}
          </section>
        );
        tiles = [A, Bc].map((I, i) => {
          const sh = I.H ? rs(I).filter((v) => Math.abs(v) >= CUT).length / I.H : undefined;
          return tile(
            `sc-tail-${i + 1}`,
            `|r|≧${CUT} の割合（${conds[i]!.name}）`,
            sh === undefined ? "—" : pct(sh),
            pct(nullP[i]!),
          );
        });
        bandOut = [A, Bc].filter((I) => I.H > 0).map((I, i) => 1 - countBand(I.H, nullP[i]!).prob);
        band = [A, Bc]
          .map((I, i) => {
            if (!I.H) return "";
            const b = countBand(I.H, nullP[i]!);
            return `${conds[i]!.name}：${pct(b.lo / I.H)}〜${pct(b.hi / I.H)}（入る確率 ${pct(b.prob)}）`;
          })
          .filter(Boolean);
        break;
      case "partial":
        charts = (
          <>
            {plotCard(conds[0]!, A, "sc-h1")}
            <section className={s.card}>
              <p className={s.h}>組ごとの r（上：全体、下：気温をそろえた中）</p>
              <Hist
                xs={rs(A)}
                lo={-1}
                hi={1}
                bins={40}
                mark={confR}
                markName="日数を限りなく増やしたときの値"
                label="全体の r の分かれ方"
                axis="全体の r"
              />
              <Hist
                xs={ex(A)}
                lo={-1}
                hi={1}
                bins={40}
                mark={0}
                label="気温をそろえた中の r の分かれ方"
                axis="そろえた中の r"
              />
            </section>
          </>
        );
        tiles = [
          // 全体の r の理論 0.81 は日数を限りなく増やしたときの値（30 日の中央値は少し大きい）。照らしには使わない
          tile("sc-all", "全体の r の中央値", num(med(rs(A))), `日数を限りなく増やすと ${r2(confR)}`),
          tile("sc-within", "気温をそろえた中の r の中央値", num(med(ex(A))), "0"),
        ];
        break;
      case "design":
        charts = (
          <>
            {plotCard(conds[0]!, A, "sc-h1")}
            {plotCard(conds[1]!, Bc, "sc-h2")}
            <section className={s.card}>
              <p className={s.h}>組ごとの b（上：幅2倍、下：点2倍。横は同じ）</p>
              <Hist xs={bs(A)} lo={0} hi={2} bins={40} mark={1} label="幅2倍の b の分かれ方" axis="b" />
              <Hist xs={bs(Bc)} lo={0} hi={2} bins={40} mark={1} label="点2倍の b の分かれ方" axis="b" />
            </section>
          </>
        );
        tiles = [
          tile("sc-bsd-1", "b の標準偏差（幅2倍）", num(sdOf(bs(A))), r2(sdA)),
          tile("sc-bsd-2", "b の標準偏差（点2倍）", num(sdOf(bs(Bc))), r2(sdB)),
        ];
        break;
      case "break": {
        const tA = { ...BASE, sigma: 2, n: curveN };
        const gNow = curved ? fitMeanAt(curved, CURVE_X0) - meanY(curved, CURVE_X0) : 0;
        const diffs = (I: ReturnType<typeof useSets>, sp: Line) => ex(I).map((v) => v - meanY(sp, CURVE_X0));
        charts = (
          <>
            {plotCard(conds[0]!, A, "sc-h1")}
            {plotCard(conds[1]!, Bc, "sc-h2")}
            <section className={s.card}>
              <label className={s.peak}>
                <span>1組の点の数（変えると、同じ組の数で作り直す）</span>
                <b data-testid="sc-n">{curveN} 点</b>
                <input
                  type="range"
                  min={10}
                  max={40}
                  step={5}
                  value={curveN}
                  style={{ "--fill": `${((curveN - 10) / 30) * 100}%` } as CSSProperties}
                  onChange={(e) => setCurveN(Number(e.target.value))}
                  aria-label="1組の点の数"
                />
              </label>
              <p className={s.muted} data-testid="sc-now">
                いまの {curveN} 点では、見込みのずれの理論は {r2(gNow)}
              </p>
              <p className={s.h}>
                x＝{CURVE_X0} の見込み − 本当の平均（上：比べる側、下：{cx?.name}）
              </p>
              <Hist xs={diffs(A, tA)} lo={-15} hi={15} bins={40} mark={0} label="比べる側のずれ" axis="ずれ" />
              <Hist
                xs={diffs(Bc, curved!)}
                lo={-15}
                hi={15}
                bins={40}
                mark={gNow}
                label="曲がった平均のずれ"
                axis="ずれ"
              />
            </section>
          </>
        );
        const meanOf = (xs: number[]) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : undefined);
        tiles = [
          tile("sc-gap-1", "ずれの平均（比べる側）", num(meanOf(diffs(A, tA))), "0"),
          tile("sc-gap-2", `ずれの平均（${cx?.name}）`, num(meanOf(diffs(Bc, curved!))), r2(gNow)),
        ];
        break;
      }
    }
    // 揺れの目安（タイルと同じ量・同じ組の数で。正確な分布から。docs/rollout.md 6）
    // 範囲の両端は、2けたで同じ数になるなら、違いが出るまでけたを増やす（4けたまで）。
    // 組を増やすと範囲が狭くなり、「0.15〜0.15」と幅のない範囲に見えた（iPhone の確かめ 2026-12-02）
    const rng2 = (a: number, b: number) => {
      let d = 2;
      while (d < 4 && a.toFixed(d) === b.toFixed(d)) d++;
      const f = (v: number) => (d === 2 ? r2(v) : v.toFixed(d));
      return `${f(a)}〜${f(b)}`;
    };
    const bandX: string[] = (() => {
      const n1 = A.H,
        n2 = Bc.H;
      if (n1 < 2) return [];
      const bMed = (sp: Line, n: number) => {
        const sd = slopeSd(sp);
        return medianBand(n, (q) => normalCdf((q - sp.beta) / sd), sp.beta - 5 * sd, sp.beta + 5 * sd);
      };
      switch (form) {
        case "spread":
          return [
            `r の中央値（σ＝${BASE.sigma}）：${rng2(...medianBand(n1, (q) => rCdf(BASE, q), 0, 1))}`,
            `r の中央値（σ＝${SPREAD_B.sigma}）：${rng2(...medianBand(n2, (q) => rCdf(SPREAD_B, q), 0, 1))}`,
            `b の中央値（σ＝${BASE.sigma}）：${rng2(...bMed(BASE, n1))}`,
            `b の中央値（σ＝${SPREAD_B.sigma}）：${rng2(...bMed(SPREAD_B, n2))}`,
            `b の標準偏差（σ＝${BASE.sigma}）：${rng2(...sdBand(n1, slopeSd(BASE)))}`,
            `b の標準偏差（σ＝${SPREAD_B.sigma}）：${rng2(...sdBand(n2, slopeSd(SPREAD_B)))}`,
          ];
        case "identity":
          return [`b の中央値：${rng2(...bMed({ ...BASE, sigma: 3 }, n1))}`];
        case "partial": {
          // 0 をはさむ狭い範囲なので、2けたでは丸めで左右が非対称に見える。3けたで出す
          const [lo, hi] = medianBand(n1, (q) => partialNullCdf(30, q), -1, 1);
          return [`気温をそろえた中の r の中央値：${lo.toFixed(3)}〜${hi.toFixed(3)}`];
        }
        case "design":
          return [
            `b の標準偏差（幅2倍）：${rng2(...sdBand(n1, sdA))}`,
            `b の標準偏差（点2倍）：${rng2(...sdBand(n2, sdB))}`,
          ];
        case "break": {
          const tA: Line = { ...BASE, sigma: 2, n: curveN };
          const mean = (sp: Line, n: number) => {
            const m = fitMeanAt(sp, CURVE_X0) - meanY(sp, CURVE_X0),
              e = (1.96 * fitSdAt(sp, CURVE_X0)) / Math.sqrt(n);
            return rng2(m - e, m + e);
          };
          return [`ずれの平均（比べる側）：${mean(tA, n1)}`, `ずれの平均（${cx?.name}）：${mean(curved!, n2)}`];
        }
        default:
          return [];
      }
    })();
    // 行が多いと、どれかが外に出ることは珍しくない（⑦ 2。stats2-course の issue 659）。行ごとの外に出る確率は正確に言える
    // （中央値は 5% 以下の上限、標準偏差は χ² でちょうど 5%、見込みの平均は正規でちょうど 5%）ので、
    // 同じ乱数から出た行は和で抑えた上限（「最大で」）、別々の乱数で作った行は余事象 1−Π(1−外に出る確率) を出す（engine の anyOut）
    const together = paired || conds.length === 1 || bandX.length > conds.length;
    const bandAll =
      bandX.length < 2
        ? ""
        : together
          ? `。${bandX.length} 行のどれかが外に出るのは、最大で約 ${Math.round(
              anyOut(
                bandX.map(() => ALPHA),
                true,
              ) * 100,
            )}%`
          : `。${bandX.length} 行は別々に作るので、どれかが外に出るのは約 ${pct(
              anyOut(
                bandX.map(() => ALPHA),
                false,
              ),
            )}`;
    // C-01 の2行は別々の乱数で作る。行ごとの入る確率は二項分布で正確に出しているので、その値から余事象を出す（固定の「約 9%」にしない）
    const nullAll = bandOut.length === 2 ? `どちらかが外に出るのは約 ${pct(anyOut(bandOut, false))}` : "";
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          {/* 観察で点の数を問いの条件から動かしたら、最初の問いの答え合わせと書く（stats2-course の issue 689） */}
          <VerdictHead moved={form === "break" && curveN !== CURVE_N0} cond={`${CURVE_N0} 点`} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（理論：{theory}）。予測は「
          {ch.choices[guess!]}」。
        </div>
        {charts}
        <div className={s.tiles}>{tiles}</div>
        <p className={s.muted} data-testid="sc-band">
          {band.length > 0 && (
            <>
              {`理論どおりでも、作るたびに揺れる。いまの ${H.toLocaleString()} 組なら、|r|≧${CUT} の割合はふつうこの範囲（二項分布から。2つは別々に作るので、${nullAll}）：`}
              {band.map((l) => (
                <span key={l} className={s.bandLine}>
                  {l}
                </span>
              ))}
            </>
          )}
          {band.length === 0 && bandX.length > 0 && (
            <>
              {`理論どおりでも、作るたびに揺れる。いまの ${H.toLocaleString()} 組なら、ふつうはこの範囲（1行ごとに外に出るのは ${AT} 以下。正確な分布から${bandAll}）：`}
              {bandX.map((l) => (
                <span key={l} className={s.bandLine}>
                  {l}
                </span>
              ))}
            </>
          )}
        </p>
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
        case "spread":
          return [
            "相関係数 r は「点が直線のまわりにどれだけそろっているか」。散らばり σ を大きくすると、同じ傾きでも点が直線から離れ、r は小さくなる",
            "回帰直線の傾き b は「x が 1 増えると y がどれだけ増えると見込むか」。散らばりを大きくしても、y の平均の傾き（1）は変わらないので、b の中央値は 1 のまま",
            "ただし b の揺れ（組ごとのばらつき）は散らばりに比例して2倍になる。同じ乱数で作った2つの組では、b と 1 のずれはちょうど2倍",
            `r は σ を2倍にしても半分にはならない：r の中央値は ${r2(mA)} → ${r2(mB)}（r は x のばらつきと σ の比で決まり、比に比例しない）`,
            `題の問いへの答え：r は約 ${r2(mB)} に下がり、b の中央値は変わらない。相関の強さと傾きは別のもの`,
          ];
        case "identity":
          return [
            "最小二乗の傾きは b＝S_xy／S_xx、相関係数は r＝S_xy／√(S_xx·S_yy)",
            "割ると b／r＝√(S_yy／S_xx)＝s_y／s_x（割る数は比で消える）。だから b＝r·s_y／s_x",
            "これはデータの値についての恒等式なので、平均でも n が大きいときでもなく、どの組でもちょうど成り立つ",
            "A-01「傾きはそのまま、点の散らばりを2倍にすると、相関係数と傾きは？」で r が下がったのに b が保たれたのは、s_y が大きくなって r の下がった分を打ち消したから",
            "題の問いへの答え：どの組でもちょうど等しい",
          ];
        case "r2":
          return [
            "決定係数 R² は「y のばらつき（平方和）のうち、回帰直線で説明できる割合」。残差の2乗の和を引いた残り",
            "単回帰（切片を含む最小二乗）では、R² は相関係数の2乗とどの組でもちょうど等しい",
            `r＝${R2_R} なら R²＝${r2(R2_R ** 2)}。半分そろっているように見えても、直線で説明できるのは4分の1`,
            `r＝${R2_EX[0]} で約 ${r2(R2_EX[0] ** 2)}、r＝${R2_EX[1]} で ${r2(R2_EX[1] ** 2)}。r が小さい所では R² はずっと小さくなる`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "null":
          return [
            "関係がない（独立な）2つの量でも、点の数が少ないと、偶然で点が斜めに並んで r が大きく出ることがある",
            `独立で正規分布に従うなら、T＝r√(n−2)／√(1−r²) は自由度 n−2 の t 分布に従う。そこから P(|r|≧${CUT}) は 10 点で ${pct(nullP[0]!)}、30 点で ${pct(nullP[1]!)}`,
            "r の分散は 1／(n−1)。1組の点を増やすほど 0 の近くに集まる",
            "少ない点で大きな r が出ても、それだけで関係があるとは言えない（無相関の検定は、この分布で考える）。ただし「無相関ならいつでも同じ分布」ではない（独立でない・時系列のつながりがあると違う）",
            `題の問いへの答え：10 点で約 ${Math.round(nullP[0]! * 100)}%、30 点で約 ${r2(nullP[1]! * 100)}%`,
          ];
        case "partial":
          return [
            "全体では、気温が高い日はアイスも事故も多いので、アイスと事故の相関は正になる",
            "この実験では、アイスと事故は気温だけでつながるように作った。同じ気温の日どうしで見ると（気温を取り除くと）、残る相関は 0 のまわり。これを偏相関係数と呼ぶ",
            "ただし 30 日のデータでは、そろえた中の r も揺れる（上の目安）。統計で言えるのは「この 30 日では、気温を除いたあとの相関は 0 と区別できない」まで",
            "現実のデータでは、気温だけでつながるかは分からない。気温が共通の原因かどうか、ほかの変数がないかは、データの外の知識で考える（擬相関と呼ぶのは、その見立てのとき。一般には、z が x から y への途中の通り道のこともある）",
            `題の問いへの答え：全体は正（約 ${confR.toFixed(1)}）、気温をそろえた中は 0 のまわり。全体の相関だけでは、アイスと事故が直接つながるかは分からない`,
          ];
        case "design":
          return [
            "傾き b の標準偏差は σ／√S_xx。S_xx＝Σ(x−x̄)² は x の広がり",
            `x の幅を2倍にすると、どの点も平均から2倍離れるので S_xx は4倍、揺れは 1/2（${r2(sdA / sd0)} 倍）`,
            `同じ幅に点を2倍置くと、S_xx は2倍より少し小さく（点の間が詰まる）、揺れは約 ${r2(sdB / sd0)} 倍`,
            "ただし幅を広げるのは、広げた範囲でも平均が直線のままのときだけ。曲がっていると、反例（曲がった平均）のように見込みがずれる",
            "題の問いへの答え：x の幅を2倍に広げるほうが効く",
          ];
        case "break":
          return [
            "最小二乗は、本当の平均の並びを直線に写した形（いちばん近い直線）を、多くの組の平均で当てる",
            `平均が曲がっていると、写した直線は端で本当の平均より低くなる（この曲がりでは x＝${CURVE_X0} で ${r2(gap)}）`,
            "点を増やしても写す先は同じ直線なので、ずれは縮まない（揺れは小さくなるが、平均のずれは残る）",
            "崩れているのは「x の値ごとの y の平均が1本の直線に乗る」という条件。誤差は正規・独立のまま",
            `題の問いへの答え：見込みは本当の平均より低いまま（多くの組の平均で ${r2(gap)}）`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="sc-reason">
        <p className={s.h}>なぜそうなる？</p>
        <ol className={s.steps}>
          {steps.map((t, i) => (
            <li key={i}>{t}</li>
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

const SCATTER_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  spread: "compare",
  identity: "shape",
  r2: "shape",
  null: "spread",
  partial: "compare",
  design: "prob",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function ScatterEntry(props: {
  def: ScatterDef;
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
          it.open && ((SCATTER_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: SCATTER_FORM_NAME[it.open] ?? "break", title: it.title }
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
  const form: ScatterForm | "break" = cx
    ? "break"
    : (SCATTER_FORMS as readonly string[]).includes(pick)
      ? (pick as ScatterForm)
      : "spread";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <ScatterQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
