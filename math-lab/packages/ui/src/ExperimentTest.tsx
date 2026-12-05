// 仮説検定の実験室（model: test。stats2-course の issue 609 の段5 の 5。渡辺さん 2026-12-02）：
// σ が分かっている両側の z 検定を、種つきで何回もくり返す。1回の検定ごとに z・p 値・棄却したかを出し、
// 棄却した回の割合を理論（第1種の過誤の確率 α・検出力）と比べる。照らしはいつも理論（engine の htest.ts）から決め、予測や実験の値で決めない。
// 1回の実験の単位の呼び名は「回」（1回＝n 袋を取って1回検定する）。C-01 は1回＝1台、D-01 は1回＝10 台をまとめて検定する。
// 問いの形：alpha（H₀ どおりで棄却の割合）・n（袋の数と検出力）・level（有意水準と見逃し）・share（棄却した中のずれていない台）・
// multi（10 台のどれかが有意）・size（要る袋の数）・break:<反例>（同じロットの袋）。
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  anyOut,
  anyRejectProb,
  countBand,
  createRandom,
  falseShareAmongRejected,
  incBeta,
  levelOf,
  nForPower,
  normalQuantile,
  rejectProb,
  rejectProbAt,
  testOnce,
  type TestOne,
  type TestSpec,
} from "@math-lab/engine";
import { FoundContext, LabShell, PCT_EDGE, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import { sup, VerdictHead } from "./probParts";
import s from "./Experiment.module.css";

export type TestTheme = {
  id: string;
  name: string;
  icon?: string;
  /** 量の単位（g など）と、1つの値を数える語（袋など） */
  unit: string;
  item?: string;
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
type TestBreak = {
  id: string;
  name: string;
  breaks: string;
  /** lot：1回の検定の n 個が同じロットから来て、ロットのずれ L～N(0, lotSd²) をみな共有する（1つの値は N(μ, σ²) のまま） */
  mechanism: { kind: "lot"; lotSd: number };
  concept?: string;
  text: string;
  story?: string;
};
export type TestDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "test";
  themes: TestTheme[];
  counterexamples?: TestBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type TestForm = "alpha" | "n" | "level" | "share" | "multi" | "size";
export const TEST_FORMS: readonly TestForm[] = ["alpha", "n", "level", "share", "multi", "size"];

/** 問いごとに決めた起き方（予測の問いで聞く条件。観察のつまみで動かしても照らしは変えない） */
const MU0 = 500,
  SIG = 4,
  SHIFT = 502;
const BASE: TestSpec = { mu0: MU0, mu: MU0, sigma: SIG, n: 16, alpha: 0.05 };
const N_PAIR = [10, 40];
const LEVELS = [0.05, 0.01];
const MIX = 0.1;
const MACHINES = 10;
const SIZES = [24, 32, 40];
const POWER_GOAL = 0.8;
/** 文に出す有意水準・境目・検出力の数は、設定値から出す（書き写さない。stats2-course の issue 698：② 教材上の設定値・④ 計算結果） */
const ALPHA2 = 0.01; // 有意水準を下げる問い（type2）の、下げた先
const AL = `${Math.round(BASE.alpha * 100)}%`,
  AL2 = `${Math.round(ALPHA2 * 100)}%`,
  CONF = `${Math.round((1 - BASE.alpha) * 100)}%`,
  KEEP = String(Number((1 - BASE.alpha).toFixed(2))); // 1台が棄却されない確率 0.95
const ZT = String(Number(normalQuantile(1 - BASE.alpha / 2).toFixed(2))), // 両側の境目 1.96
  ZB = String(Number(normalQuantile(POWER_GOAL).toFixed(2))); // 検出力の目標の点 0.84
const fmt1 = (v: number) => String(Number(v.toFixed(1)));
const OFF = String(Number(((MACHINES - 1) * BASE.alpha).toFixed(3))); // ずれていない台からの棄却（台分）0.45
const SQRT_N = ((normalQuantile(1 - BASE.alpha / 2) + normalQuantile(POWER_GOAL)) * SIG) / (SHIFT - MU0); // 検出力の目標に要る √n
/** break の問いで聞く1回の数（観察のつまみの始まり） */
const LOT_N0 = 16;
const LOT_NS = [1, 2, 4, 8, 16, 32, 64];

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const pct0 = (p: number) => `${Math.round(p * 100)}%`;
/** p 値の出し方：0 に丸めない・境目（0.05）の近くで丸めて判定と食い違って見せない（⑦ の 2） */
const pFmt = (p: number) =>
  p >= 0.1 ? p.toFixed(2) : p >= 0.045 && p <= 0.055 ? p.toFixed(4) : p >= PCT_EDGE ? p.toFixed(3) : `${PCT_EDGE} 未満`;
/** 目安の範囲の % は小数1けたにそろえる（69%〜74.5% のように桁が混ざらない） */
const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;

/** 検定を起こし続けるフック。条件が変わったら、keep のときは前と同じ回数をすぐ起こし直す（観察の段のつまみ） */
function useTests(spec: TestSpec, seed: number, keep = false) {
  const rng = useRef(createRandom(seed));
  const [recs, setRecs] = useState<TestOne[][]>([]);
  const count = useRef(0);
  count.current = recs.length;
  const { start, stop } = useRunner();
  const draw = (m: number, cur: TestOne[][]) => {
    const out = [...cur];
    for (let i = 0; i < m; i++) out.push(testOnce(rng.current, spec));
    return out;
  };
  useEffect(() => {
    stop();
    rng.current = createRandom(seed);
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
    setRecs([]);
  };
  return { recs, run, clear, H: recs.length };
}

/** z の数直線：棄却域（|z|≧c）を塗り、いちばん新しい z に印。zs があれば、その分かれ方を棒にして理論の密度 N(d, k²) を点線で重ねる。
 *  横は理論から決めた範囲で固定し、外に出た値は棒に入れず「枠の外 N 回」と数を出す（黙って切らない。docs/rollout.md 6） */
function ZPlot({
  c,
  lo,
  hi,
  last,
  zs,
  d = 0,
  k = 1,
  mix,
  label,
  unit,
}: {
  c: number;
  lo: number;
  hi: number;
  last?: number[];
  zs?: number[];
  d?: number;
  k?: number;
  /** 混ぜた起き方（C-01）：割合 w で N(d, k²)、残りは N(0, 1) */
  mix?: number;
  label: string;
  unit: string;
}) {
  const W = 320,
    H = 158,
    T = 10,
    B = 112;
  const X = (v: number) => ((v - lo) / (hi - lo)) * W;
  const bins = 40,
    w = (hi - lo) / bins;
  const cnt = Array.from({ length: bins }, () => 0);
  let outside = 0;
  for (const v of zs ?? []) {
    if (v < lo || v >= hi) outside++;
    else cnt[Math.min(bins - 1, Math.floor((v - lo) / w))]!++;
  }
  const n = zs?.length || 1;
  const g = (v: number, m: number, sd: number) => Math.exp(-(((v - m) / sd) ** 2) / 2) / (sd * Math.sqrt(2 * Math.PI));
  const dens = (v: number) => (mix === undefined ? g(v, d, k) : mix * g(v, d, k) + (1 - mix) * g(v, 0, 1));
  const dn = cnt.map((x) => x / n / w);
  const dMax = Math.max(1e-9, dens(d), dens(0), ...dn);
  const Y = (v: number) => B - (Math.min(v, dMax * 1.15) / (dMax * 1.15)) * (B - T);
  const xc1 = X(Math.max(lo, -c)),
    xc2 = X(Math.min(hi, c));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="ht-z">
      {/* 棄却域：|z|≧c（前もって決めた範囲。CLM-22 の棄却域） */}
      <rect x={0} y={T} width={Math.max(0, xc1)} height={B - T} className={s.htReject} />
      <rect x={xc2} y={T} width={Math.max(0, W - xc2)} height={B - T} className={s.htReject} />
      {zs &&
        dn.map((v, i) =>
          v > 0 ? (
            <rect
              key={i}
              x={X(lo + i * w) + 0.5}
              y={Y(v)}
              width={Math.max(1, (W * w) / (hi - lo) - 1)}
              height={B - Y(v)}
              className={Math.abs(lo + (i + 0.5) * w) >= c ? s.cntHi : s.bar}
            />
          ) : null,
        )}
      {zs && (
        <polyline
          points={Array.from({ length: 81 }, (_, i) => lo + ((hi - lo) * i) / 80)
            .map((v) => `${X(v)},${Y(dens(v))}`)
            .join(" ")}
          className={s.scTruth}
        />
      )}
      {/* いちばん新しい回の z は実線（点線は理論の曲線に使うので、形を分ける。原則 8）。
          10 台のときは台ごとに段を分けて点で置く（z が近い台の線が重なって、10 本に見えなかった。iPhone の確かめ 2026-12-02） */}
      {last && last.length === 1 && (
        <g className={s.refLine} data-testid="ht-last-mark">
          <line
            x1={X(Math.max(lo, Math.min(hi, last[0]!)))}
            x2={X(Math.max(lo, Math.min(hi, last[0]!)))}
            y1={T}
            y2={B}
            style={{ strokeWidth: 2, strokeDasharray: "none" }}
          />
        </g>
      )}
      {last &&
        last.length > 1 &&
        last.map((z, i) => {
          const y = T + ((i + 0.5) * (B - T)) / last.length;
          return (
            <circle
              key={i}
              cx={X(Math.max(lo, Math.min(hi, z)))}
              cy={y}
              r={4}
              className={Math.abs(z) >= c ? s.cntHi : s.bar}
              data-testid="ht-last-mark"
            />
          );
        })}
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      <text x={0} y={B + 13} className={s.tick}>
        {r2(lo)}
      </text>
      <text x={X(0)} y={B + 13} textAnchor="middle" className={s.tick}>
        0
      </text>
      <text x={W} y={B + 13} textAnchor="end" className={s.tick}>
        {r2(hi)}
      </text>
      <text x={0} y={B + 26} className={s.tick}>
        {`塗った所：棄却域（|z|≧${r2(c)}）`}
        {last !== undefined && zs === undefined
          ? last.length > 1
            ? `　点：${last.length} 台の z（1段に1台）`
            : "　実線：いちばん新しい回の z"
          : ""}
      </text>
      {zs && (
        <text x={0} y={B + 38} className={s.tick}>
          {`棒：${unit}の割合　点線：理論`}
          {outside > 0 ? `　枠の外 ${outside} ${unit}（端に数えない）` : ""}
        </text>
      )}
    </svg>
  );
}

/** 0〜m の数ごとの回の割合（棒）と理論の確率（点）。D-01 の「1回のうち棄却された台の数」 */
function CountBars({ xs, m, pmf, label }: { xs: number[]; m: number; pmf: number[]; label: string }) {
  const W = 320,
    H = 140,
    T = 10,
    B = 110;
  const n = xs.length || 1;
  const fr = Array.from({ length: m + 1 }, (_, k) => xs.filter((x) => x === k).length / n);
  const top = Math.max(1e-9, ...fr, ...pmf) * 1.1;
  const bw = W / (m + 1);
  const Y = (v: number) => B - (v / top) * (B - T);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="ht-count">
      {fr.map((f, k) => (
        <rect key={k} x={k * bw + 2} y={Y(f)} width={bw - 4} height={B - Y(f)} className={k > 0 ? s.cntHi : s.bar} />
      ))}
      {pmf.map((p, k) => (
        <circle key={k} cx={k * bw + bw / 2} cy={Y(p)} r={2.6} className={s.dot} />
      ))}
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      {fr.map((_, k) => (
        <text key={k} x={k * bw + bw / 2} y={B + 12} textAnchor="middle" className={s.tick}>
          {k}
        </text>
      ))}
      <text x={0} y={B + 26} className={s.tick}>
        横：1回で棄却された台の数　棒：回の割合　●：理論
      </text>
    </svg>
  );
}

type QProps = { def: TestDef; item?: CatalogItem; seed?: number; onBack?: () => void };

export function TestQ({ def, item, seed, onBack, form, cx }: QProps & { form: TestForm | "break"; cx?: TestBreak }) {
  const theme = def.themes[0]!;
  const unit = theme.unit;
  const bag = theme.item ?? "袋";
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [lotN, setLotN] = useState(LOT_N0);
  const lotSd = cx?.mechanism.lotSd ?? 2;
  const runUnit = "回";
  const conds: { spec: TestSpec; name: string }[] = (() => {
    switch (form) {
      case "alpha":
        return [{ spec: BASE, name: `H₀ どおり（平均 ${MU0} ${unit}）・${BASE.n} ${bag}` }];
      case "n":
        return N_PAIR.map((n) => ({ spec: { ...BASE, mu: SHIFT, n }, name: `本当は ${SHIFT} ${unit}・${n} ${bag}` }));
      case "level":
        return LEVELS.map((a) => ({
          spec: { ...BASE, mu: SHIFT, alpha: a },
          name: `有意水準 ${pct0(a)}（本当は ${SHIFT} ${unit}・${BASE.n} ${bag}）`,
        }));
      case "share":
        return [{ spec: { ...BASE, mu: SHIFT, mix: MIX }, name: `10 台から1台を選んで検定・1台 ${BASE.n} ${bag}` }];
      case "multi":
        return [{ spec: { ...BASE, tests: MACHINES }, name: `${MACHINES} 台を別々に検定（どれも H₀ どおり）` }];
      case "size":
        // 3つの袋の数を同じ回数ずつ検定して並べる（⑦ の 2：選んだ条件だけでなく、比べる条件も起こす）
        return SIZES.map((n) => ({ spec: { ...BASE, mu: SHIFT, n }, name: `本当は ${SHIFT} ${unit}・${n} ${bag}` }));
      case "break":
        return [
          { spec: { ...BASE, n: lotN }, name: `比べる側（ばらばらのロット）・${lotN} ${bag}` },
          { spec: { ...BASE, n: lotN, lotSd }, name: `${cx?.name ?? ""}・${lotN} ${bag}` },
        ];
    }
  })();
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const keep = stage === 2;
  // 有意水準を下げる問いは、同じデータを2つの水準で判定する（同じ条件は同じ標本で。docs/rollout.md 6）
  const paired = form === "level";
  const A = useTests(conds[0]!.spec, seed0, keep);
  const Bc = useTests((conds[1] ?? conds[0]!).spec, paired ? seed0 : seed0 + 1, keep);
  const Cc = useTests((conds[2] ?? conds[0]!).spec, seed0 + 2, keep);
  const hooks = [A, Bc, Cc].slice(0, conds.length);
  const H = Math.min(...hooks.map((I) => I.H));
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      A.clear();
      Bc.clear();
      Cc.clear();
      setLotN(16);
    }
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };
  // 理論の値（照らしは予測で聞いた条件で決める）
  const pA = rejectProb(BASE);
  const pN = N_PAIR.map((n) => rejectProb({ ...BASE, mu: SHIFT, n }));
  const miss = LEVELS.map((a) => 1 - rejectProb({ ...BASE, mu: SHIFT, alpha: a }));
  const share = falseShareAmongRejected({ ...BASE, mu: SHIFT, mix: MIX });
  const anyM = anyRejectProb({ ...BASE, tests: MACHINES });
  const need = nForPower(SHIFT - MU0, SIG, BASE.alpha, POWER_GOAL);
  const pSizes = SIZES.map((n) => rejectProb({ ...BASE, mu: SHIFT, n }));
  const pLotAsked = rejectProb({ ...BASE, n: LOT_N0, lotSd });
  const sigmaNote = `1${bag}の重さのばらつき（標準偏差）は σ＝${SIG} ${unit}と分かっている`;
  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "alpha": {
        const c1 = `約 ${Math.round(pA * 100)} 回`,
          c2 = "0 回",
          c3 = "約 50 回";
        return {
          ask: `H₀：平均＝${MU0} ${unit}。本当の平均はちょうど ${MU0} ${unit}（H₀ が正しい）。${sigmaNote}。${BASE.n} ${bag}を取って有意水準 ${AL} の両側の検定をすることを 100 回くり返すと、棄却するのは何回くらい？`,
          choices: [c1, c2, c3],
          answer: pA > 0.02 && pA < 0.2 ? c1 : pA <= 0.02 ? c2 : c3,
        };
      }
      case "n": {
        const c1 = `約 ${pct0(pN[0]!)} のまま`,
          c2 = `約 ${pct0(Math.min(1, 2 * pN[0]!))}`,
          c3 = `約 ${pct0(pN[1]!)}`;
        return {
          ask: `本当の平均は ${SHIFT} ${unit}（${SHIFT - MU0} ${unit}重い）。${sigmaNote}。${N_PAIR[0]} ${bag}で有意水準 ${AL} の検定をすると、棄却されるのは約 ${pct0(pN[0]!)}（検出力）。${N_PAIR[1]} ${bag}にすると？`,
          choices: [c1, c2, c3],
          answer: pN[1]! > 2 * pN[0]! + 0.05 ? c3 : pN[1]! > pN[0]! + 0.05 ? c2 : c1,
        };
      }
      case "level": {
        const c1 = `約 ${pct0(miss[0]! - (miss[1]! - miss[0]!) * 0.75)} に減る`,
          c2 = `約 ${pct0(miss[1]!)} に増える`,
          c3 = `約 ${pct0(miss[0]!)} のまま`;
        return {
          ask: `本当の平均は ${SHIFT} ${unit}。${sigmaNote}。${BASE.n} ${bag}で検定すると、有意水準 ${AL} では見逃す（棄却しない）のが約 ${pct0(miss[0]!)}（第2種の過誤）。同じデータを有意水準 ${AL2} で判定すると、見逃しは？`,
          choices: [c1, c2, c3],
          answer: miss[1]! > miss[0]! + 0.05 ? c2 : miss[1]! < miss[0]! - 0.05 ? c1 : c3,
        };
      }
      case "share": {
        // 引っかけも別の誤ったモデルから計算した数にする（見当で「半端な数」を選べないように。公開前のレビュー 2026-12-02）。
        // 選び肢に理由の括弧は付けない（括弧のないものだけが答え、という形で当たるため。理由は考察で言う）：
        // 約 5%＝有意水準をそのまま誤りの割合と読む、約 31%＝ずれた台は必ず棄却されると考える（0.45÷1.45）
        const wrongAll = ((1 - MIX) * BASE.alpha) / ((1 - MIX) * BASE.alpha + MIX);
        const c1 = `約 ${AL}`,
          c2 = `約 ${pct0(share)}`,
          c3 = `約 ${pct0(wrongAll)}`;
        return {
          ask: `機械が ${MACHINES} 台あり、この場面では 1 台だけが本当は ${SHIFT} ${unit}（${SHIFT - MU0} ${unit}重い）。どれがずれているかは分からない。${sigmaNote}。1回ごとに ${MACHINES} 台から1台を無作為に選び、その台の ${BASE.n} ${bag}で H₀：平均＝${MU0} ${unit}を有意水準 ${AL} で検定する。棄却された回のうち、選んだ台が本当はずれていなかった割合は？`,
          choices: [c1, c2, c3],
          answer: share > 0.2 && share < 0.75 ? c2 : share <= 0.2 ? c1 : c3,
        };
      }
      case "multi": {
        const c1 = `約 ${pct0(anyM)}`,
          c2 = `約 ${AL}`,
          c3 = `約 ${pct0(MACHINES * BASE.alpha)}`;
        return {
          ask: `${MACHINES} 台の機械が、どれも本当は ${MU0} ${unit}（どの台も H₀ が正しい）。${sigmaNote}。台ごとに別々の ${BASE.n} ${bag}を取り、1台ずつ有意水準 ${AL} で検定する。${MACHINES} 台のうち、どれか1台でも棄却される回の割合は？`,
          choices: [c1, c2, c3],
          answer: Math.abs(anyM - BASE.alpha) < 0.02 ? c2 : Math.abs(anyM - MACHINES * BASE.alpha) < 0.03 ? c3 : c1,
        };
      }
      case "size": {
        const cs = SIZES.map((n) => `${n} ${bag}`);
        return {
          ask: `本当は ${SHIFT} ${unit}（${SHIFT - MU0} ${unit}重い）。${sigmaNote}。有意水準 ${AL} の検定で、${pct0(POWER_GOAL)} 以上の確率で棄却したい（検出力 ${pct0(POWER_GOAL)} 以上）。そのための、いちばん少ない${bag}の数は？`,
          choices: cs,
          answer: cs[SIZES.indexOf(need)] ?? cs[SIZES.findIndex((n) => n >= need)] ?? cs[2]!,
        };
      }
      case "break": {
        // 予測の段には τ を出さないので、数でなく向きで聞く（どれも予測の段の情報から決まる。公開前のレビュー 2026-12-02）。
        // 「似ている → 散らばりが小さい → 棄却が減る」はよくある誤解なので、1つ目に置く（理由の括弧は付けない。考察で答える）
        const c1 = `${AL} より小さい`,
          c2 = `約 ${AL}`,
          c3 = `${AL} より大きい`;
        return {
          ask: `どの${bag}も1つずつ見れば平均 ${MU0} ${unit}・標準偏差 ${SIG} ${unit}（ロットの違いも含めた全部の${bag}の散らばり）。検定は σ＝${SIG} ${unit}を使う（分かっている）。H₀ は「どのロットも合わせた機械全体の平均が ${MU0} ${unit}」で、これは正しい。1回の検定の 16 ${bag}を同じロットから取ると、棄却される割合は？（比べる側は、ばらばらのロットから 16 ${bag}）`,
          choices: [c1, c2, c3],
          answer: pLotAsked > 0.07 ? c3 : pLotAsked < 0.03 ? c1 : c2,
        };
      }
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);
  const zRange = (sp: TestSpec): [number, number] => {
    const d = ((sp.mu - sp.mu0) * Math.sqrt(sp.n)) / sp.sigma;
    const tau2 = (sp.lotSd ?? 0) ** 2;
    const k = Math.sqrt((tau2 + (sp.sigma ** 2 - tau2) / sp.n) / (sp.sigma ** 2 / sp.n));
    const lo = Math.min(-4, Math.floor(d - 4 * k)),
      hi = Math.max(4, Math.ceil(d + 4 * k));
    const m = Math.max(-lo, hi);
    return [lo, hi].map((v) => (form === "break" ? Math.sign(v) * m : v)) as [number, number];
  };
  const zOf = (sp: TestSpec) => ({
    d: ((sp.mu - sp.mu0) * Math.sqrt(sp.n)) / sp.sigma,
    k: Math.sqrt((((sp.lotSd ?? 0) ** 2 + (sp.sigma ** 2 - (sp.lotSd ?? 0) ** 2) / sp.n) * sp.n) / sp.sigma ** 2),
  });
  const crit = (sp: TestSpec) => normalQuantile(1 - levelOf(sp) / 2);
  const rejOf = (I: ReturnType<typeof useTests>) => I.recs.reduce((a, r) => a + r.filter((x) => x.reject).length, 0);
  const lastOf = (I: ReturnType<typeof useTests>) => I.recs.at(-1);
  const card = (
    c: { spec: TestSpec; name: string },
    I: ReturnType<typeof useTests>,
    testid: string,
    withZs = false,
  ) => {
    // 条件を2つ以上並べる問いは、どれも同じ横軸にする（全部の条件が入る範囲。B-01 は 10 袋と 40 袋で横軸が −4〜6 と −4〜8 に分かれ、中心のずれが比べにくかった。iPhone の確かめ 2026-12-03）
    const rs = conds.map((cc) => zRange(cc.spec));
    const lo = Math.min(...rs.map((r) => r[0])),
      hi = Math.max(...rs.map((r) => r[1]));
    const zz = zOf(c.spec);
    const lastRun = lastOf(I);
    const last = lastRun?.[0];
    const all = I.recs.flatMap((r) => r.map((x) => x.z));
    return (
      <section className={s.card} key={testid}>
        <p className={s.h}>
          {c.name}
          <span data-testid={testid} style={{ whiteSpace: "nowrap" }}>
            {I.H.toLocaleString()} {runUnit}
          </span>
        </p>
        <ZPlot
          c={crit(c.spec)}
          lo={lo}
          hi={hi}
          last={withZs ? undefined : lastRun?.map((x) => x.z)}
          zs={withZs ? all : undefined}
          d={zz.d}
          k={zz.k}
          mix={c.spec.mix}
          unit={form === "multi" ? "台" : runUnit}
          label={`${c.name}の検定統計量 z`}
        />
        {last && lastRun && (
          <p className={s.muted} data-testid={`${testid}-last`}>
            {form === "multi"
              ? `いちばん新しい回：${MACHINES} 台のうち棄却 ${lastRun.filter((x) => x.reject).length} 台（点は 10 台の z。棄却域の点は色を変えた）`
              : `いちばん新しい回：X̄＝${last.xbar.toFixed(2)} ${unit}　z＝(${last.xbar.toFixed(2)}−${MU0})÷(${SIG}÷√${c.spec.n})＝${last.z.toFixed(2)}　p 値＝${pFmt(last.p)}　→ ${last.reject ? "棄却する" : "棄却しない"}`}
            {form === "share" ? `（選んだ台は本当は${last.shifted ? "ずれている" : "ずれていない"}）` : ""}
          </p>
        )}
        {I.H > 0 && (
          <p className={s.muted} data-testid={`${testid}-tally`}>
            棄却した{form === "multi" ? "台" : runUnit}：{rejOf(I).toLocaleString()}／
            {(I.H * (c.spec.tests ?? 1)).toLocaleString()}
          </p>
        )}
      </section>
    );
  };
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : (theme.story ?? "");
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="ht-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="ht-pred">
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
        data-testid="ht-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で検定してみる"}
      </button>
    );
  } else if (stage === 1) {
    body = <>{conds.map((c, i) => card(c, hooks[i]!, `ht-h${i + 1}`))}</>;
    const runBoth = (c: number) => hooks.forEach((I) => I.run(c));
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runBoth(1)} data-testid="ht-run-1">
            1 {runUnit}
          </button>
          <button type="button" className={s.primary} onClick={() => runBoth(1000)} data-testid="ht-run-1000">
            ▶ 1000 {runUnit}
          </button>
        </div>
        <button type="button" className={s.next} disabled={H < 100} onClick={() => go(2)} data-testid="ht-to-observe">
          {H < 100 ? `あと ${100 - H} ${runUnit}で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const num = (v: number | undefined) => (v === undefined ? "—" : pct1(v));
    const tile = (id: string, name: string, got: string, th: string) => (
      <div data-testid={id} key={id}>
        {name}
        <b>{got}</b>
        <i>理論 {th}</i>
      </div>
    );
    const rate = (I: ReturnType<typeof useTests>, tests = 1) => (I.H ? rejOf(I) / (I.H * tests) : undefined);
    const theory = (() => {
      switch (form) {
        case "alpha":
          return `H₀ が正しいとき、棄却する確率は ${pct0(BASE.alpha)}（100 回で約 ${Math.round(pA * 100)} 回）`;
        case "n":
          return `検出力は ${N_PAIR[0]} ${bag}で ${pct(pN[0]!)}、${N_PAIR[1]} ${bag}で ${pct(pN[1]!)}`;
        case "level":
          return `見逃しは有意水準 ${AL} で ${pct(miss[0]!)}、${AL2} で ${pct(miss[1]!)}`;
        case "share":
          return `棄却された回のうち、選んだ台がずれていなかったのは ${pct(share)}`;
        case "multi":
          return `どれか1台でも棄却されるのは ${pct(anyM)}`;
        case "size":
          return `検出力 ${pct0(POWER_GOAL)} 以上になるいちばん少ない${bag}の数は ${need}（${SIZES.map((n, i) => `${n} ${bag}で ${pct(pSizes[i]!)}`).join("・")}）`;
        case "break":
          return `同じロットの 16 ${bag}では、棄却される割合は ${pct(pLotAsked)}（比べる側は ${pct(BASE.alpha)}）`;
      }
    })();
    let charts: ReactNode = null;
    let tiles: ReactNode[] = [];
    // 揺れの目安の行（行ごとの外に出る確率つき）。together＝同じデータから出した行
    let rows: { text: string; out: number }[] = [];
    let together = false;
    const bandRow = (name: string, N: number, p: number) => {
      const b = countBand(N, p);
      const f = (x: number) => pct1(x / N);
      return {
        text: `${name}：${b.lo === b.hi ? f(b.lo) : `${f(b.lo)}〜${f(b.hi)}`}（入る確率 ${pct1(b.prob)}）`,
        out: 1 - b.prob,
      };
    };
    switch (form) {
      case "alpha":
        charts = card(conds[0]!, A, "ht-h1", true);
        tiles = [
          tile(
            "ht-rate-1",
            A.H ? `棄却した回の割合（100 回あたり ${Math.round(rate(A)! * 100)} 回）` : "棄却した回の割合",
            num(rate(A)),
            `${pct(pA)}（100 回あたり ${Math.round(pA * 100)} 回）`,
          ),
        ];
        rows = A.H ? [bandRow("棄却した回の割合", A.H, pA)] : [];
        break;
      case "n":
        charts = (
          <>
            {card(conds[0]!, A, "ht-h1", true)}
            {card(conds[1]!, Bc, "ht-h2", true)}
          </>
        );
        tiles = [
          tile("ht-rate-1", `棄却の割合（${N_PAIR[0]} ${bag}）`, num(rate(A)), pct(pN[0]!)),
          tile("ht-rate-2", `棄却の割合（${N_PAIR[1]} ${bag}）`, num(rate(Bc)), pct(pN[1]!)),
        ];
        rows =
          A.H && Bc.H
            ? [bandRow(`${N_PAIR[0]} ${bag}`, A.H, pN[0]!), bandRow(`${N_PAIR[1]} ${bag}`, Bc.H, pN[1]!)]
            : [];
        break;
      case "level": {
        charts = (
          <>
            {card(conds[0]!, A, "ht-h1", true)}
            {card(conds[1]!, Bc, "ht-h2", true)}
          </>
        );
        const mr = (I: ReturnType<typeof useTests>) => (I.H ? 1 - rejOf(I) / I.H : undefined);
        tiles = [
          tile("ht-miss-1", `見逃しの割合（${AL}）`, num(mr(A)), pct(miss[0]!)),
          tile("ht-miss-2", `見逃しの割合（${AL2}）`, num(mr(Bc)), pct(miss[1]!)),
        ];
        rows =
          A.H && Bc.H ? [bandRow(`${AL} の見逃し`, A.H, miss[0]!), bandRow(`${AL2} の見逃し`, Bc.H, miss[1]!)] : [];
        together = true;
        break;
      }
      case "share": {
        charts = card(conds[0]!, A, "ht-h1", true);
        const rej = A.recs.filter((r) => r[0]!.reject);
        const fal = rej.filter((r) => !r[0]!.shifted).length;
        tiles = [
          tile("ht-rej", "棄却された回の割合", A.H ? pct(rej.length / A.H) : "—", pct(rejectProb(conds[0]!.spec))),
          tile(
            "ht-share",
            "そのうち選んだ台がずれていなかった回",
            rej.length ? pct(fal / rej.length) : "—",
            pct(share),
          ),
        ];
        // 1回ごとに台を無作為に選ぶので回どうしは独立。棄却された回の数 R を決めると、ずれていなかった回の数は二項分布 B(R, 理論の割合) に従う
        // 理論と並べたタイルには、どれにも目安の行を付ける（iPhone の確かめ 2026-12-03：棄却された回の割合 11.7%〔理論 9.7%〕に範囲がなく、揺れか分からなかった）
        rows = rej.length
          ? [
              bandRow("棄却された回の割合", A.H, rejectProb(conds[0]!.spec)),
              bandRow(
                `棄却された ${rej.length.toLocaleString()} 回のうち選んだ台がずれていなかった回`,
                rej.length,
                share,
              ),
            ]
          : [];
        together = true;
        break;
      }
      case "multi": {
        const ks = A.recs.map((r) => r.filter((x) => x.reject).length);
        const q = rejectProb(BASE);
        const pmf = Array.from({ length: MACHINES + 1 }, (_, k) => {
          let c = 1;
          for (let i = 0; i < k; i++) c = (c * (MACHINES - i)) / (i + 1);
          return c * q ** k * (1 - q) ** (MACHINES - k);
        });
        charts = (
          <section className={s.card}>
            <p className={s.h}>
              1回（{MACHINES} 台）のうち棄却された台の数
              <span data-testid="ht-h1" style={{ whiteSpace: "nowrap" }}>
                {A.H.toLocaleString()} 回
              </span>
            </p>
            <CountBars xs={ks} m={MACHINES} pmf={pmf} label="1回のうち棄却された台の数の分かれ方" />
          </section>
        );
        const anyGot = A.H ? ks.filter((k) => k > 0).length / A.H : undefined;
        tiles = [
          tile("ht-any", "どれか1台でも棄却された回", num(anyGot), pct(anyM)),
          tile("ht-rate-1", "1台ずつの棄却の割合", num(rate(A, MACHINES)), pct(q)),
        ];
        // 1台ずつの棄却の割合にも目安を付ける。台はみな独立なので、棄却された台の数は二項分布 B(回数×${MACHINES}, 5%)
        rows = A.H
          ? [bandRow("どれか1台でも棄却された回", A.H, anyM), bandRow("1台ずつの棄却の割合", A.H * MACHINES, q)]
          : [];
        together = true;
        break;
      }
      case "size": {
        charts = <>{conds.map((c, i) => card(c, hooks[i]!, `ht-h${i + 1}`, true))}</>;
        tiles = SIZES.map((n, i) =>
          tile(`ht-size-${n}`, `棄却の割合（${n} ${bag}）`, num(rate(hooks[i]!)), pct(pSizes[i]!)),
        );
        rows = hooks.every((I) => I.H) ? SIZES.map((n, i) => bandRow(`${n} ${bag}`, hooks[i]!.H, pSizes[i]!)) : [];
        // 32 袋の理論は 80% をわずかに超えるだけなので、起こした割合が 80% を下回ることがよくある（⑦ の 2：食い違って見える頻度を書く）
        const i32 = SIZES.indexOf(need);
        if (i32 >= 0 && hooks[i32]!.H) {
          const Hn = hooks[i32]!.H,
            k = Math.ceil(POWER_GOAL * Hn) - 1;
          const below = incBeta(Hn - k, k + 1, 1 - pSizes[i32]!);
          charts = (
            <>
              {charts}
              <p className={s.muted} data-testid="ht-below">
                {`${need} ${bag}の理論は ${pct(pSizes[i32]!)} で、${pct0(POWER_GOAL)} をわずかに超えるだけ。いまの ${Hn.toLocaleString()} 回では、理論どおりでも起こした割合が ${pct0(POWER_GOAL)} を下回ることが約 ${pct0(below)} ある。「いちばん少ない」は、起こした割合ではなく理論の検出力で決める`}
              </p>
            </>
          );
        }
        break;
      }
      case "break": {
        const pNow = rejectProb(conds[1]!.spec);
        const idx = LOT_NS.indexOf(lotN);
        charts = (
          <>
            {card(conds[0]!, A, "ht-h1", true)}
            {card(conds[1]!, Bc, "ht-h2", true)}
            <section className={s.card}>
              <label className={s.peak}>
                <span>1回の{bag}の数（変えると、同じ回数で作り直す）</span>
                <b data-testid="ht-n">
                  {lotN} {bag}
                </b>
                <input
                  type="range"
                  min={0}
                  max={LOT_NS.length - 1}
                  step={1}
                  value={idx}
                  style={{ "--fill": `${(idx / (LOT_NS.length - 1)) * 100}%` } as CSSProperties}
                  onChange={(e) => setLotN(LOT_NS[Number(e.target.value)]!)}
                  aria-label={`1回の${bag}の数`}
                />
              </label>
              <p className={s.muted} data-testid="ht-now">
                いまの {lotN} {bag}では、同じロットの側の理論は {pct(pNow)}（比べる側は {pct(BASE.alpha)}）
              </p>
            </section>
          </>
        );
        tiles = [
          tile("ht-rate-1", "棄却の割合（比べる側）", num(rate(A)), pct(rejectProb(conds[0]!.spec))),
          tile("ht-rate-2", `棄却の割合（${cx?.name ?? ""}）`, num(rate(Bc)), pct(pNow)),
        ];
        rows =
          A.H && Bc.H
            ? [bandRow("比べる側", A.H, rejectProb(conds[0]!.spec)), bandRow(cx?.name ?? "", Bc.H, pNow)]
            : [];
        break;
      }
    }
    // 2行を合わせた「どれかが外に出る」は、行ごとの正確な確率から（⑦ の 2。stats2-course の issue 659）
    const all =
      rows.length < 2
        ? ""
        : together
          ? `。同じデータから出した ${rows.length} 行なので、どれかが外に出るのは最大で約 ${pct(
              anyOut(
                rows.map((r) => r.out),
                true,
              ),
            )}`
          : `。${rows.length} 行は別々に作るので、どれかが外に出るのは約 ${pct(
              anyOut(
                rows.map((r) => r.out),
                false,
              ),
            )}`;
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          {/* 観察で数を問いの条件から動かしたら、最初の問いの答え合わせと書く（stats2-course の issue 689） */}
          <VerdictHead moved={form === "break" && lotN !== LOT_N0} cond={`${LOT_N0} ${bag}`} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（理論：{theory}）。予測は「
          {ch.choices[guess!]}」。
        </div>
        {charts}
        <div className={s.tiles}>{tiles}</div>
        {rows.length > 0 && (
          <p className={s.muted} data-testid="ht-band">
            {`理論どおりでも、検定するたびに揺れる。いまの数なら、ふつうはこの範囲（二項分布から${all}）：`}
            {rows.map((r) => (
              <span key={r.text} className={s.bandLine}>
                {r.text}
              </span>
            ))}
          </p>
        )}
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
        case "alpha":
          return [
            `H₀ が正しく、${bag}どうしが独立で σ が分かっていれば、z＝(X̄−${MU0})／(σ／√n) は標準正規分布に従う`,
            `棄却域 |z|≧${r2(crit(BASE))} に入る確率は、ちょうど有意水準 ${AL}。だから H₀ が正しくても、100 回のうち約 5 回は棄却してしまう（第1種の過誤）`,
            `p 値も回ごとに揺れる。H₀ が正しくても小さな p 値が出る回があり、p≦${BASE.alpha} になる回がちょうど棄却した回（p 値と棄却域は同じ判定）`,
            `σ が分かっている平均の信頼区間で言えば、「${MU0} を棄却する」は「${CONF} 区間が ${MU0} を含まない」と同じこと（信頼区間の実験室の A-01「${CONF} 区間を100本作ると、本当の平均を含むのは何本？」の裏返し）`,
            `題の問いへの答え：約 ${Math.round(pA * 100)} 回`,
          ];
        case "n":
          return [
            `本当の平均が ${SHIFT} ${unit}だと、z の分かれ方の中心は 0 から d＝(${SHIFT}−${MU0})√n／σ にずれる`,
            `${bag}を4倍にすると √n が2倍になり、中心のずれ d も2倍（${r2(((SHIFT - MU0) * Math.sqrt(N_PAIR[0]!)) / SIG)} → ${r2(((SHIFT - MU0) * Math.sqrt(N_PAIR[1]!)) / SIG)}）。棄却域に入る割合が大きくなる`,
            `検出力は確率なので、倍にはならない。棄却域の境目から中心までの距離で決まる（正規分布の面積）：${pct(pN[0]!)} → ${pct(pN[1]!)}`,
            "効いているのは X̄ の標準誤差 σ／√n。同じずれでも、データを増やすと見つけやすくなる",
            `題の問いへの答え：約 ${pct0(pN[1]!)}`,
          ];
        case "level":
          return [
            `有意水準を ${AL2} に下げると、棄却域の境目が |z|≧${r2(crit(BASE))} から |z|≧${r2(crit({ ...BASE, alpha: ALPHA2 }))} へ外に動く`,
            `H₀ が正しいときに誤って棄却する確率（第1種の過誤）は ${AL} から ${AL2} に減る（A-01「H₀ が正しいのに 100 回検定すると、棄却するのは何回？」）`,
            `ただし本当にずれているときも棄却しにくくなるので、同じ ${BASE.n} ${bag}では見逃し（第2種の過誤）が増える：${pct(miss[0]!)} → ${pct(miss[1]!)}`,
            `片方を厳しくすると、もう片方が起こりやすくなる。両方を小さくしたいなら、${bag}を増やす（B-01「${SHIFT - MU0} ${unit}重いとき、${N_PAIR[0]} ${bag}で約 ${pct0(pN[0]!)} 棄却される。${N_PAIR[1]} ${bag}では？」）`,
            `題の問いへの答え：約 ${pct0(miss[1]!)} に増える`,
          ];
        case "share":
          return [
            `${MACHINES} 台中 ${MACHINES - 1} 台はずれていないので、その ${MACHINES - 1} 台からも ${AL} の割合で棄却が出る（${MACHINES - 1} 台×${AL}＝${OFF} 台分）`,
            `ずれている 1 台は検出力 ${pct(rejectProbAt({ ...BASE, mu: SHIFT }, SHIFT))} で棄却される（${(MIX * rejectProbAt({ ...BASE, mu: SHIFT }, SHIFT) * 10).toFixed(3)} 台分）`,
            `棄却された中では、ずれていない台が ${OFF}÷(${OFF}＋${(MIX * rejectProbAt({ ...BASE, mu: SHIFT }, SHIFT) * 10).toFixed(3)})≒${pct(share)}（条件付き確率。ベイズの定理と同じ計算）`,
            `「有意水準 ${AL} なら、棄却した結論の ${AL} が誤り」ではない。誤りの割合は、ずれている台がどれくらいあるか（この場面で決めた ${MACHINES} 台中 1 台）と検出力で変わる`,
            `題の問いへの答え：約 ${pct0(share)}`,
          ];
        case "multi":
          return [
            `1台ずつは、H₀ が正しいとき ${AL} の確率で棄却される`,
            `台ごとに別々の${bag}で検定するので、台どうしは独立。どの台も棄却されない確率は ${KEEP}${sup(MACHINES)}≒${pct(1 - anyM)}`,
            `だから、どれか1台でも棄却されるのは 1−${KEEP}${sup(MACHINES)}≒${pct(anyM)}。${AL} の ${MACHINES} 台分（${pct0(MACHINES * BASE.alpha)}）を足すのは重なりを数えすぎ（独立でないときは、足した値が上限）`,
            `全体で ${AL} にしたいなら、1台ずつを ${AL}÷${MACHINES}＝${pct(BASE.alpha / MACHINES)} で検定する（ボンフェローニの方法）。全体では ${pct(anyRejectProb({ ...BASE, tests: MACHINES, adjust: true }))}`,
            `題の問いへの答え：約 ${pct0(anyM)}`,
          ];
        case "size":
          return [
            `z の中心は d＝${SHIFT - MU0}×√n÷${SIG}。棄却されるのは z が ${ZT}（両側 ${AL} の境目）を超えるときで、反対側の裾はほぼ 0 なので、検出力は「標準正規分布で d−${ZT} 以下になる確率」`,
            `${pct0(POWER_GOAL)} にするには d−${ZT}≧${ZB}（標準正規分布で ${ZB} 以下になる確率が ${pct0(POWER_GOAL)}）、つまり √n≧(${ZT}＋${ZB})×${SIG}÷${SHIFT - MU0}≒${SQRT_N.toFixed(2)}、n≧${fmt1(SQRT_N ** 2)}`,
            `n は整数なので切り上げて ${need}。${need - 1} ${bag}では ${pct(rejectProb({ ...BASE, mu: SHIFT, n: need - 1 }))} で届かない`,
            `24 ${bag}では ${pct(pSizes[0]!)}、40 ${bag}では ${pct(pSizes[2]!)}。${SIZES[2]} でも ${pct0(POWER_GOAL)} を超えるが、いちばん少ないのは ${need}`,
            `題の問いへの答え：${need} ${bag}`,
          ];
        case "break":
          return [
            `同じロットの${bag}は、ロットのずれ L をみな共有する。1${bag}ずつ見れば平均 ${MU0}・標準偏差 ${SIG} のままだが、${bag}どうしが独立でない`,
            `X̄ の分散は σ²／n ではなく τ²＋(σ²−τ²)／n（τ＝${lotSd} はロットのずれの標準偏差）。検定は σ²／n だと思って割るので、z が大きく出すぎる`,
            `${bag}を増やすと、検定が割る σ²／n は 0 に近づくが、X̄ の分散には τ² が残る。だから z の分散は 1＋(n−1)τ²÷σ² で増え（${LOT_N0} ${bag}で ${r2(1 + ((LOT_N0 - 1) * lotSd ** 2) / SIG ** 2)}）、棄却の割合は 1 に近づく（1 ${bag}ならちょうど ${AL}）`,
            `崩れているのは「${bag}どうしが独立」という条件。中心極限定理の実験室の E-01「同じ時刻に並んだ人を平均すると、散らばりは縮む？」と同じ仕組み（共通の上乗せ）で、ここでは検定の判定が狂う。「似ているから散らばりが小さい」は1つのロットの中だけの話で、ロットごとのずれが X̄ をまるごと動かす`,
            `題の問いへの答え：${ch.answer}（${LOT_N0} ${bag}で約 ${pct0(pLotAsked)}）`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="ht-reason">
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

const TEST_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  alpha: "repeat",
  n: "compare",
  level: "compare",
  share: "prob",
  multi: "repeat",
  size: "prob",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function TestEntry(props: {
  def: TestDef;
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
          it.open && ((TEST_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: TEST_FORM_NAME[it.open] ?? "break", title: it.title }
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
  const form: TestForm | "break" = cx
    ? "break"
    : (TEST_FORMS as readonly string[]).includes(pick)
      ? (pick as TestForm)
      : "alpha";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <TestQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
