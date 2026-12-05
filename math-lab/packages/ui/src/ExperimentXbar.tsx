// 中心極限定理の実験室（model: xbar。stats2-course の issue 609。渡辺さん 2026-11-30）：母集団（テーマの形）から n 人分を取り、
// その平均を1組として何組も並べる。1回の実験の単位の呼び名は「1人分の値」「n 人の平均」「組」（回・セットと混ぜない。製本 ⑦ の 4）。
// 問いの形：shape（形）・center（真ん中）・width（4倍で散らばり）・cover（±2×標準誤差に何組）・apply（3分の1にするには何倍）・pop（母集団の形どうし）・break:<反例>（独立が崩れる）。
import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createRandom,
  normal,
  normalCdf,
  popDensity,
  popMoments,
  sampleMean,
  summarizeMeans,
  xbarTheory,
  xbarWithin,
  type Population,
} from "@math-lab/engine";
import { FoundContext, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import { VerdictHead } from "./probParts";
import s from "./Experiment.module.css";

type Range = { min: number; max: number; step: number };
export type XbarTheme = {
  id: string;
  name: string;
  /** 古いデータの場面の絵文字。画面には出さない（画面の原則 18。stats2-course の issue 625） */
  icon?: string;
  unit?: string;
  story?: string;
  population: Population;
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
export type XbarDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "xbar";
  vary: { n: Range };
  start: { n: number };
  themes: XbarTheme[];
  counterexamples?: {
    id: string;
    name: string;
    breaks: string;
    mechanism: { kind: "common"; sd: number };
    concept?: string;
    text: string;
  }[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  /** 理由の式は持たない（二項・値の表の実験室と同じ入口で読むための印） */
  reason?: undefined;
};

const XBAR_STAGES = ["予測", "実験", "観察", "考察"] as const;
/** 30 人の平均の山の形の予測の選び肢（どのテーマでも同じ3つ。1人分の形は図で見えている）。
 *  答えの位置が問いごとに同じ所に寄らないよう、並びは問いごとに決める（⑦ の 3。選び肢の型を覚えると当たる形にしない） */
const SKEW = "右か左に長い",
  SYM = "左右対称に近い",
  FLAT = "平ら";
const SHAPE3 = [SKEW, FLAT, SYM] as const;
/** 図の横の窓と柱の数。1人分（n＝1）は値がとりうる範囲、n 人の平均は理論の真ん中±4.5×標準誤差（形を見るため拡大する）。
 *  さいころ・0か1の平均は 1/n 刻みの値しか出ないので、柱の幅を 1/n の倍数にし、境目を刻みの間に置く（櫛の歯のように空く柱を作らない） */
/** 問いで聞く n（観察のつまみの始まり。答え合わせはこの n で行う。stats2-course の issue 689） */
const XBAR_N0 = 30,
  POP_N0 = 10,
  BREAK_N0 = 64;

function windowOf(pop: Population, n = 1): { win: [number, number]; bins: number; ticks: number[] } {
  if (n === 1)
    switch (pop.shape) {
      case "expo":
        return { win: [0, 6 * pop.mean], bins: 30, ticks: [0, 3 * pop.mean, 6 * pop.mean] };
      case "die":
        return { win: [0.5, 6.5], bins: 6, ticks: [1, 2, 3, 4, 5, 6] };
      case "bern":
        return { win: [-0.5, 1.5], bins: 2, ticks: [0, 1] };
      case "bimodal":
        return {
          win: [pop.m1 - 4 * pop.sd, pop.m2 + 4 * pop.sd],
          bins: 30,
          ticks: [pop.m1, (pop.m1 + pop.m2) / 2, pop.m2],
        };
    }
  const th = xbarTheory(pop, n);
  const span = 9 * th.se;
  // 窓は値がとりうる範囲（0か1の平均は 0〜1、さいころは 1〜6、待ち時間は 0 以上）の外へ出さない（負の割合を目盛りに出さない）
  if (pop.shape === "die" || pop.shape === "bern") {
    const step = 1 / n;
    const [vmin, vmax] = pop.shape === "die" ? [1, 6] : [0, 1];
    const bw = step * Math.max(1, Math.ceil(span / 30 / step));
    const lo = Math.max(vmin - step / 2, Math.round((th.mean - span / 2) / step) * step - step / 2);
    const bins = Math.max(1, Math.min(Math.ceil(span / bw), Math.ceil((vmax + step / 2 - lo) / bw - 1e-9)));
    return { win: [lo, lo + bins * bw], bins, ticks: [lo, th.mean, lo + bins * bw] };
  }
  const lo = pop.shape === "expo" ? Math.max(0, th.mean - span / 2) : th.mean - span / 2;
  return {
    win: [lo, th.mean + span / 2],
    bins: 30,
    ticks: [lo, th.mean, th.mean + span / 2],
  };
}
/** ② 教材上の設定値：左右対称に近いと見る歪度の目安（文の 0.5 もここから。stats2-course の issue 698） */
const SKEW_OK = 0.5;
/** ④ 計算結果：正規分布で平均±2×標準偏差に入る割合（0.954） */
const COV2 = normalCdf(2) - normalCdf(-2);
const COV2_T = `${Math.round(COV2 * 100)}%`; // ずれの目安（±2×標準誤差）に入る割合
/** 山の形の言葉（理論の歪度で決める：|歪度|＜SKEW_OK なら左右対称に近い。予測の題は n＝30 だけを聞く） */
const shapeOf = (pop: Population, n: number): string => (Math.abs(xbarTheory(pop, n).skew) < SKEW_OK ? SYM : SKEW);

/** n 人の平均を何組も起こす（種つき。100 組以上は 10 回に分けて続けて起こし、山が積み上がるのを見せる） */
/** commonSd を渡すと組の全員に同じ上乗せ、eachSd を渡すと1人ずつ別々の上乗せ（どちらも標準偏差がその値の正規分布）が加わる（反例：同じ時刻に並んだ n 人と、ばらばらに選んだ n 人） */
function useMeans(
  pop: Population,
  n: number,
  seed: number,
  commonSd?: number,
  eachSd?: number,
  /** 条件（n など）を変えたとき、前と同じ組の数をすぐ作り直す（観察の段のつまみ）。false なら空に戻す */
  keep = false,
) {
  const rng = useRef(createRandom(seed));
  const [xs, setXs] = useState<number[]>([]);
  const count = useRef(0);
  count.current = xs.length;
  const { start, stop } = useRunner();
  const one = () =>
    sampleMean(
      rng.current,
      pop,
      n,
      commonSd ? (r) => commonSd * normal(r) : undefined,
      eachSd ? (r) => eachSd * normal(r) : undefined,
    );
  useEffect(() => {
    // 指を離したときに作り直す形（onPointerUp）は、iPhone で条件を変えたあとに空へ戻ることがあった（2026-11-30 の画面の録画：
    // つまみを動かすと 30 人の平均の図が 0 組になった）。条件が変わったら、ここで同じ組の数を作り直す（原則 1：動かしたときだけ変わる）
    stop();
    rng.current = createRandom(seed);
    const k = keep ? count.current : 0;
    setXs(Array.from({ length: k }, one));
  }, [JSON.stringify(pop), n, seed, commonSd, eachSd]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (count: number) => {
    stop();
    const draw = (m: number, cur: number[]) => [...cur, ...Array.from({ length: m }, one)];
    if (count <= 10 || reduced()) {
      setXs((cur) => draw(count, cur));
      return;
    }
    let done = 0;
    const per = Math.ceil(count / 10);
    start(() => {
      const m = Math.min(per, count - done);
      setXs((cur) => draw(m, cur));
      done += m;
      return done >= count;
    }, 45);
  };
  return { xs, run };
}

/** 並べた平均のヒストグラム（高さは密度にそろえる）と、重ねる曲線（1人分の密度・正規分布）。離散の1人分（さいころ・0か1）は点で描く */
function MeanHist({
  xs,
  win,
  bins = 30,
  ticks,
  curve,
  dots,
  label,
  refs,
  height = 120,
}: {
  xs: number[];
  win: [number, number];
  bins?: number;
  /** 目盛りの値（窓の端は端に寄せて書く）。なければ両端と真ん中 */
  ticks?: number[];
  curve?: (x: number) => number;
  dots?: { x: number; p: number }[];
  label: string;
  /** 縦の点線の目印（μ・μ±2×標準誤差）。字は線の上の端 */
  refs?: { x: number; label: string }[];
  height?: number;
}) {
  const W = 320,
    H = height,
    B = H - 18,
    T = refs?.length ? 18 : 6,
    BINS = bins;
  const [lo, hi] = win,
    bw = (hi - lo) / BINS;
  const X = (v: number) => ((v - lo) / (hi - lo)) * W;
  const counts = Array.from({ length: BINS }, () => 0);
  for (const v of xs) {
    const i = Math.floor((v - lo) / bw);
    if (i >= 0 && i < BINS) counts[i]!++;
  }
  const dens = counts.map((k) => (xs.length ? k / (xs.length * bw) : 0));
  const cs = curve ? Array.from({ length: 161 }, (_, i) => lo + ((hi - lo) * i) / 160) : [];
  const cv = cs.map((x) => curve!(x));
  // 縦の物差し：曲線と柱の高い方（点の確率は、柱と同じ物差しにするため幅 bw で割って密度にする）
  const dd = (dots ?? []).map((d) => d.p / bw);
  const yMax = Math.max(1e-9, ...dens, ...cv, ...dd) * 1.1;
  const Y = (d: number) => B - (d / yMax) * (B - T);
  const marks = ticks ?? [lo, (lo + hi) / 2, hi];
  // 目盛りの字：幅が 50 より広い窓は整数に丸める（571.12 のような字を出さない）
  const fmt = (t: number) => (hi - lo > 50 ? String(Math.round(t)) : String(r2(t)));
  const anchor = (t: number) => (X(t) < 24 ? "start" : X(t) > W - 24 ? "end" : "middle");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="xbar-hist">
      {dens.map((d, i) =>
        d > 0 ? (
          <rect
            key={i}
            x={X(lo + i * bw) + 0.5}
            y={Y(d)}
            width={Math.max(0.5, X(lo + (i + 1) * bw) - X(lo + i * bw) - 1)}
            height={B - Y(d)}
            className={s.bar}
          />
        ) : null,
      )}
      {curve && (
        <path
          d={`M${cs.map((x, i) => `${X(x).toFixed(1)},${Y(cv[i]!).toFixed(1)}`).join("L")}`}
          className={s.curveLine}
        />
      )}
      {(dots ?? []).map((d, i) => (
        <circle key={i} cx={X(d.x)} cy={Y(dd[i]!)} r={4} className={s.dot} />
      ))}
      {(refs ?? []).map((r, i) => (
        <g key={`r${i}`} className={s.refLine} data-testid="xbar-ref">
          <line x1={X(r.x)} x2={X(r.x)} y1={T - 4} y2={B} />
          <text x={X(r.x)} y={11} textAnchor={X(r.x) < 60 ? "start" : X(r.x) > W - 60 ? "end" : "middle"}>
            {r.label}
          </text>
        </g>
      ))}
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      {marks.map((t, i) => (
        <text key={i} x={X(t)} y={B + 14} textAnchor={anchor(t)} className={s.tick}>
          {fmt(t)}
        </text>
      ))}
    </svg>
  );
}

/** 1人分の値の分布（予測の段から見えている）。連続は曲線、離散は点 */
function PopPic({ pop, label, compact }: { pop: Population; label: string; compact?: boolean }) {
  const w = { ...windowOf(pop), ...(compact ? { ticks: [] } : {}) }; // 小さく並べるときは目盛りの字を出さない（縮むと 11px を下回る。原則 6）
  const discrete = pop.shape === "die" || pop.shape === "bern";
  const dots = discrete
    ? (pop.shape === "die" ? [1, 2, 3, 4, 5, 6] : [0, 1]).map((x) => ({ x, p: popDensity(pop, x) }))
    : undefined;
  return (
    <MeanHist
      xs={[]}
      {...w}
      curve={discrete ? undefined : (x) => popDensity(pop, x)}
      dots={dots}
      label={label}
      height={100}
    />
  );
}

type QProps = {
  def: XbarDef;
  item?: CatalogItem;
  seed?: number;
  onBack?: () => void;
};

/** 問いの形（catalog の open）。どれも「2つの n で同じ組の数ずつ起こして比べる」（#121）。照らしはいつも理論から（予測や実験の値で決めない） */
export type XbarForm = "shape" | "center" | "width" | "cover" | "apply";
export const XBAR_FORMS: readonly XbarForm[] = ["shape", "center", "width", "cover", "apply"];
const CENTER_OK = "μ（母集団の平均）のまま動かない";
const CENTER3 = ["人数を増やすと大きい方へ動く", "人数を増やすと小さい方へ動く", CENTER_OK] as const;
const WIDTH3 = ["半分になる", "4分の1になる", "変わらない"] as const;
const COVER3 = ["約 68 組", "約 95 組", "約 99 組"] as const;
const APPLY_M = [3, 6, 9] as const;
/** 数の字：有効数字2〜3桁にそろえる（100 以上は整数、10 以上は小数1桁、それより小さいと小数2桁） */
const sig = (x: number) => {
  const a = Math.abs(x);
  return String(a >= 100 ? Math.round(x) : a >= 10 ? Math.round(x * 10) / 10 : r2(x));
};
/** 小数1桁 */
const r1 = (x: number) => Math.round(x * 10) / 10;

/** 形ごとの2つの n（A＝比べる元、B＝変えた方）。apply は B を予測で選んだ倍率で決める */
function pairOf(form: XbarForm, guess: number | undefined, nB: number): [number, number] {
  switch (form) {
    case "width":
      return [25, 100];
    case "apply":
      return [10, 10 * APPLY_M[guess ?? 0]!];
    default:
      return [1, nB];
  }
}

/** 問い（clt-A-01 shape・A-02 center・B-01 width・B-02 cover・F-01 apply）。
 *  予測：1人分の分布の図を見て選ぶ → 実験：2つの n を同じ組の数ずつ → 観察：照らしは理論、実験の数は理論と並べて見る所 → 考察：なぜそうなるか。
 *  shape：30 人の平均の山の形（歪度÷√n）。center：真ん中は μ のまま（E(X̄)＝μ）。width：4倍で散らばりは半分（σ÷√n）。
 *  cover：μ±2×標準誤差に約95%（山が正規分布に近いから）。apply：散らばりを3分の1にするには 9倍（√9＝3）。学習者の選んだ倍率で起こして確かめる */
export function XbarQ({ def, item, seed, onBack, form }: QProps & { form: XbarForm }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const go = (i: number) => {
    haptic();
    setStage(i);
    setReached((r) => Math.max(r, i));
  };
  const [theme, setTheme] = useState(def.themes[0]!);
  const pop = theme.population;
  const unit = theme.unit ?? "";
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [nSlide, setNSlide] = useState(XBAR_N0);
  const [nA, nB] = pairOf(form, guess, nSlide);
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const A = useMeans(pop, nA, seed0, undefined, undefined, stage === 2);
  const Bm = useMeans(pop, nB, seed0 + 1, undefined, undefined, stage === 2);
  useEffect(() => setGuess(undefined), [theme]);
  const thA = xbarTheory(pop, nA),
    thB = xbarTheory(pop, nB),
    pm = popMoments(pop);
  // 図の窓：形・真ん中・割合は形を見るため n ごとに拡大。散らばり（width・apply）は2つを同じ窓で比べる（A の窓）
  const same = form === "width" || form === "apply";
  const wA = windowOf(pop, nA),
    wB = same ? wA : windowOf(pop, nB);
  const sumA = summarizeMeans(A.xs, thA.mean, thA.se),
    sumB = summarizeMeans(Bm.xs, thB.mean, thB.se);
  const k = Math.min(A.xs.length, Bm.xs.length);
  const normal = (x: number) =>
    Math.exp(-((x - thB.mean) ** 2) / (2 * thB.se ** 2)) / (thB.se * Math.sqrt(2 * Math.PI));
  const runBoth = (c: number) => {
    A.run(c);
    Bm.run(c);
  };
  const pick = (t: XbarTheme) => {
    haptic();
    setTheme(t);
    setNSlide(XBAR_N0);
  };
  const v = (x: number | undefined) => (x === undefined ? "—" : `${sig(x)}${unit}`);
  const nameA = nA === 1 ? "1人分の値（n＝1）" : `${nA} 人の平均`;
  const nameB = `${nB} 人の平均`;
  const choices: readonly string[] =
    form === "shape"
      ? SHAPE3
      : form === "center"
        ? CENTER3
        : form === "width"
          ? WIDTH3
          : form === "cover"
            ? COVER3
            : APPLY_M.map((m) => `${m}倍（${10 * m} 人）`);
  // 理論の答え（選び肢の字で決め、並びの位置に頼らない）
  const answer =
    form === "shape"
      ? shapeOf(pop, 30)
      : form === "center"
        ? CENTER_OK
        : form === "width"
          ? "半分になる"
          : form === "cover"
            ? "約 95 組"
            : `9倍（90 人）`;
  const actual = choices.indexOf(answer);
  const ask =
    form === "shape"
      ? "30 人分を平均して1組。組をたくさん作って平均を並べると、山はどんな形になる？"
      : form === "center"
        ? `1人分の値の平均（母集団の平均）は μ＝${v(pm.mean)}。30 人分を平均して1組。組をたくさん作って平均を並べると、山の真ん中はどこに来る？`
        : form === "width"
          ? "25 人の平均を何組も並べた山と、4倍の 100 人の平均を並べた山。散らばり（標準偏差）はどうなる？"
          : form === "cover"
            ? `30 人の平均を何組も並べたときの標準偏差（標準誤差）は ${v(thB.se)}（なぜこの値かは B-01 で確かめる）。30 人の平均のうち、μ±2×標準誤差（${v(thB.mean - 2 * thB.se)}〜${v(thB.mean + 2 * thB.se)}）に入るのは、100 組あたり何組くらい？`
            : "10 人の平均の散らばり（標準偏差）を3分の1にしたい。人数を何倍にする？";
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    body = (
      <>
        <div className={s.themes} role="radiogroup" aria-label="テーマ">
          {def.themes.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={t.id === theme.id} onClick={() => pick(t)}>
              {t.name}
            </button>
          ))}
        </div>
        <section className={s.card}>
          <p className={s.h}>
            1人分の値の分布<span>{theme.name}</span>
          </p>
          {theme.story && <p className={s.story}>{theme.story}</p>}
          <PopPic pop={pop} label="1人分の値の分布" />
        </section>
        <section className={s.card}>
          <p className={s.h}>{ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="xbar-pred">
            {choices.map((d, i) => (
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
        data-testid="xbar-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で組を作ってみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        <section className={s.card}>
          <p className={s.h}>
            {nameA}
            <span data-testid="xbar-k1">{A.xs.length} 組</span>
          </p>
          <MeanHist xs={A.xs} {...wA} label={`${nameA}を並べたヒストグラム`} />
        </section>
        <section className={s.card}>
          <p className={s.h}>
            {nameB}
            <span data-testid="xbar-k2">{Bm.xs.length} 組</span>
          </p>
          <MeanHist xs={Bm.xs} {...wB} label={`${nameB}を並べたヒストグラム`} />
        </section>
        <p className={s.muted}>
          どちらも同じ組の数だけ作る（1組＝{nA === 1 ? "1人分" : `${nA} 人分の平均`}、または {nB} 人分の平均）
        </p>
      </>
    );
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runBoth(10)} data-testid="xbar-run-10">
            10 組
          </button>
          <button type="button" className={s.primary} onClick={() => runBoth(1000)} data-testid="xbar-run-1000">
            ▶ 1000 組
          </button>
        </div>
        <button type="button" className={s.next} disabled={k < 100} onClick={() => go(2)} data-testid="xbar-to-observe">
          {k < 100 ? `あと ${100 - k} 組で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const said = form === "apply" ? "9倍" : answer;
    const fact =
      form === "shape"
        ? `30 人の平均の山は「${said}」（理論）`
        : form === "center"
          ? `平均の山の真ん中は「${said}」（理論：X̄＝n 人の平均の期待値 E(X̄)＝μ）`
          : form === "width"
            ? `散らばりは「${said}」（理論：σ÷√n。√4＝2 で割る）`
            : form === "cover"
              ? `入るのは「${said}」（理論：この母集団で 100 組あたり ${r1(100 * xbarWithin(pop, nB, 2))} 組）`
              : `3分の1にするには「${said}」（理論：σ÷√n。√9＝3 で割る）`;
    const cov = xbarWithin(pop, nB, 2);
    // 実験の数のずれの目安（理論どおりでも約95% が入る幅。おおよそ）
    const band = (m: number) => 2 * Math.sqrt(6 / Math.max(1, m)); // 歪度
    const tile = (id: string, name: string, got: string, theory: string) => (
      <div data-testid={id}>
        {name}
        <b>{got}</b>
        <i>理論 {theory}</i>
      </div>
    );
    const curveA =
      nA === 1 && !(pop.shape === "die" || pop.shape === "bern") ? (x: number) => popDensity(pop, x) : undefined;
    const refsOf = (th: { mean: number; se: number }) =>
      form === "center"
        ? [{ x: pm.mean, label: "μ" }]
        : form === "cover"
          ? [
              { x: th.mean - 2 * th.se, label: "μ−2×標準誤差" },
              { x: th.mean + 2 * th.se, label: "μ＋2×標準誤差" },
            ]
          : undefined;
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          {/* 観察で n を問いの条件から動かしたら、最初の問いの答え合わせと書く（stats2-course の issue 689） */}
          <VerdictHead
            moved={(form === "shape" || form === "center") && nSlide !== XBAR_N0}
            cond={`${XBAR_N0} 人の平均`}
          />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　{fact}。予測は「{choices[guess!]}」。
          <span className={s.shape}>
            {form === "shape"
              ? "2つのヒストグラムの形を見比べる。下の図に重ねた曲線は正規分布。上の図の曲線は1人分の値の分布で、1人分の値の山の形が変わったかも見る"
              : form === "center"
                ? "下の2つのヒストグラムの真ん中と、点線の μ を見比べる。山の形が変わっても、真ん中は動いたか"
                : form === "cover"
                  ? "下のヒストグラムで、点線の間に入った組を、100 組あたりで見る"
                  : "2つのヒストグラムは同じ横軸。山の幅と、下の標準偏差の比を見る"}
          </span>
        </div>
        <section className={s.card}>
          <p className={s.h}>
            {nameA}
            <span>{A.xs.length} 組</span>
          </p>
          <MeanHist xs={A.xs} {...wA} curve={curveA} refs={form === "center" ? refsOf(thA) : undefined} label={nameA} />
        </section>
        <section className={s.card}>
          {form !== "center" && (
            <div className={s.legend}>
              <span>
                <i className={s.kBar} />
                並べた平均
              </span>
              <span>
                <i className={s.kDot} />
                正規分布（平均 {v(thB.mean)}・標準偏差 {v(thB.se)}）
              </span>
            </div>
          )}
          <p className={s.h}>
            {nameB}
            <span>{Bm.xs.length} 組</span>
          </p>
          <MeanHist
            xs={Bm.xs}
            {...wB}
            curve={form === "center" ? undefined : normal}
            refs={refsOf(thB)}
            label={`${nameB}${form === "center" ? "" : "と正規分布"}`}
          />
          {!same && (
            <p className={s.muted} data-testid="xbar-zoom">
              形を見るため、横軸は上の図より拡大している（{sig(wB.win[0])}〜{sig(wB.win[1])}）
            </p>
          )}
          {(form === "shape" || form === "center") && (
            <label className={s.peak}>
              <span>何人分を平均する？（n を変えると、同じ組の数で作り直す）</span>
              <b data-testid="xbar-n">{nB} 人</b>
              <input
                type="range"
                min={2}
                max={def.vary.n.max}
                step={1}
                value={nB}
                style={{ "--fill": `${((nB - 2) / (def.vary.n.max - 2)) * 100}%` } as CSSProperties}
                onChange={(e) => setNSlide(Number(e.target.value))}
                aria-label="何人分を平均するか"
              />
            </label>
          )}
        </section>
        <div className={s.tiles}>
          {form === "shape" && (
            <>
              {tile("xbar-skew-1", `歪度（${nameA}）`, String(r2(sumA.skew ?? 0)), String(r2(thA.skew)))}
              {tile("xbar-skew-n", `歪度（${nameB}）`, String(r2(sumB.skew ?? 0)), String(r2(thB.skew)))}
            </>
          )}
          {form === "center" && (
            <>
              {tile("xbar-mean-1", `並べた値の平均（${nA === 1 ? "1人分" : nameA}）`, v(sumA.mean), v(thA.mean))}
              {tile("xbar-mean-n", `並べた平均の平均（${nameB}）`, v(sumB.mean), v(thB.mean))}
            </>
          )}
          {(form === "width" || form === "apply") && (
            <>
              {tile("xbar-sd-1", `標準偏差（${nameA}）`, v(sumA.sd), v(thA.se))}
              {tile("xbar-sd-n", `標準偏差（${nameB}）`, v(sumB.sd), v(thB.se))}
              {tile(
                "xbar-ratio",
                "比（後÷前）",
                sumA.sd && sumB.sd ? String(r2(sumB.sd / sumA.sd)) : "—",
                `1÷√${nB / nA}＝${r2(Math.sqrt(nA / nB))}`,
              )}
            </>
          )}
          {form === "cover" &&
            tile(
              "xbar-cover",
              `μ±2×標準誤差に入った組（${nameB}。100 組あたり）`,
              Bm.xs.length ? `${r1((100 * sumB.within2!) / Bm.xs.length)} 組` : "—",
              `${r1(100 * cov)} 組`,
            )}
        </div>
        <p className={s.muted} data-testid="xbar-band">
          {form === "shape"
            ? `${nameB}の歪度は、理論どおりでも、いまの ${Bm.xs.length.toLocaleString()} 組では理論の値の上下 ±${r2(band(Bm.xs.length))} に約${COV2_T} が入る（ずれの目安。おおよそ）。組の数が少ないと、左右対称の山でも偏って見えることがある`
            : form === "center"
              ? `${nameB}を並べた平均は、理論どおりでも、いまの ${Bm.xs.length.toLocaleString()} 組では μ の上下 ±${v((2 * thB.se) / Math.sqrt(Math.max(1, Bm.xs.length)))} に約${COV2_T} が入る（ずれの目安。おおよそ）`
              : form === "cover"
                ? `入ったのは ${sumB.within2 ?? 0} / ${Bm.xs.length.toLocaleString()} 組。100 組あたりの入った組は、理論どおりでも、いまの ${Bm.xs.length.toLocaleString()} 組では ${r1(100 * cov)} 組の上下 ±${r1(200 * Math.sqrt((cov * (1 - cov)) / Math.max(1, Bm.xs.length)))} 組に約${COV2_T} が入る（ずれの目安。おおよそ）`
                : `標準偏差の比は、理論どおりでも、いまの ${k.toLocaleString()} 組では理論の値の上下 ±${r2(2 * Math.sqrt(nA / nB) * Math.sqrt(1 / Math.max(1, k)))} に約${COV2_T} が入る（ずれの目安。おおよそ。片寄った母集団では、これより少し広い）`}
        </p>
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜそうなる？ 理由を考える
      </button>
    );
  } else {
    const sk1 = pm.skew;
    const cov = xbarWithin(pop, nB, 2);
    const steps: ReactNode[] =
      form === "shape"
        ? [
            "n 人の平均は、n 人分の値を足して n で割った数。1人1人は独立に取るので、大きい値の人と小さい値の人が1組の中で混ざり、片側の偏りが打ち消し合う",
            Math.abs(sk1) > 1e-9
              ? `山の左右の偏り（歪度。0 なら左右対称、正なら右に長い）は、平均すると 1÷√n に小さくなる。1人分の歪度が ${r2(sk1)} なら、30 人の平均では ${r2(sk1)}÷√30＝${r2(sk1 / Math.sqrt(30))}。歪度が ${SKEW_OK} より小さければ、左右対称に近いと見る（ここでの目安）`
              : `${theme.name}は1人分の山がもともと左右対称（歪度 0）なので、歪度では変化が見えない。変わるのは山の形そのもの（${pop.shape === "die" ? "平らな形" : "2つの山"}が、真ん中が高い1つの山になる）`,
            "だから、1人分の値の分布の形によらず、n を大きくすると平均の分布は左右対称の山（正規分布）に近づく。これが中心極限定理",
            "変わるのは平均の分布だけ。1人分の値の分布（図の上の山）は、何人調べても元の形のまま",
            "題の問いへの答え：何人分か平均すると、平均の分布の山は左右対称の山（正規分布）に近づく。近づき方が母集団の形で違うかは C-01（母集団の形が違うと、近づき方は同じ？）で確かめる",
          ]
        : form === "center"
          ? [
              "n 人分の値の和の期待値は、1人分の期待値 μ を n 個足した nμ。平均は和を n で割るので、期待値は nμ÷n＝μ（E(X̄)＝μ）",
              "これは n によらない。n を変えても、真ん中はいつも μ",
              ...(pm.skew > SKEW_OK
                ? [
                    `μ は1人分の山のいちばん高い所（最も多い値）とは限らない。${theme.name}のように右に長い分布では、いちばん多いのは小さい値でも、平均 μ＝${v(pm.mean)} は右に寄る`,
                  ]
                : []),
              "題の問いへの答え：何人分を平均しても、平均の分布の真ん中は母集団の平均 μ のまま動かない。だから標本平均で母集団の平均を推定できる",
            ]
          : form === "cover"
            ? [
                "30 人の平均の分布は、中心極限定理で正規分布に近い（形の問い）",
                `正規分布では、平均±2×標準偏差の中に約 ${r1(COV2 * 100)}% が入る（標準正規分布で P(−2≦Z≦2)＝${COV2.toFixed(3)}）`,
                `30 人の平均の分布の標準偏差は標準誤差 σ÷√30＝${v(thB.se)}（σ は1人分の値の標準偏差）。だから μ±2×標準誤差に、100 組あたり約 95 組が入る`,
                `この母集団では正確には 100 組あたり ${r1(100 * cov)} 組。正規分布の ${r1(COV2 * 100)} 組と少し違うのは、30 人ではまだ山が正規分布とぴったり同じではないから${pop.shape === "die" || pop.shape === "bern" ? "（さいころ・0か1の平均は、とびとびの値しかとらないことも）" : ""}`,
                "母集団が正規分布でなくても、n が大きければこれが使える。これが、標本平均から母集団の平均の幅を見積もる（区間推定）の土台",
              ]
            : form === "width"
              ? [
                  "n 人の値の和の分散は、独立なので1人分の分散 σ² を n 個足した nσ²",
                  "平均は和を n で割るので、分散は n² で割って σ²÷n。標準偏差（標準誤差）は σ÷√n",
                  "人数を4倍にすると √4＝2 で割るので、散らばりは半分。4分の1ではない",
                  "題の問いへの答え：人数を4倍にすると、平均の散らばりは半分になる。人数を増やすほど散らばりは小さくなるが、減り方は √n でゆっくり",
                ]
              : [
                  "平均の散らばり（標準誤差）は σ÷√n。人数を m 倍にすると √m で割る",
                  "3分の1にしたいなら √m＝3、つまり m＝9。10 人なら 90 人にする",
                  `3倍の人数では 1÷√3≒${r2(1 / Math.sqrt(3))} 倍、6倍では 1÷√6≒${r2(1 / Math.sqrt(6))} 倍までしか小さくならない`,
                  "題の問いへの答え：散らばりを3分の1にするには、人数を9倍にする。精度を上げるには、人数を2乗で増やす必要がある",
                ];
    const title =
      form === "shape"
        ? "平均すると、なぜ左右対称の山に近づく？"
        : form === "center"
          ? "なぜ真ん中は動かない？"
          : form === "cover"
            ? "なぜ約95組？"
            : form === "width"
              ? "なぜ半分？"
              : "なぜ9倍？";
    body = (
      <section className={s.card} data-testid="xbar-reason">
        <p className={s.h}>{title}</p>
        <ol className={s.steps}>
          {steps.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      </section>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(0)}>
        別のテーマで試す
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
      stages={XBAR_STAGES}
      body={body}
      cta={cta}
    />
  );
}

/** 問い：母集団の形が違うと、近づき方は同じ？（clt-C-01。open: pop）
 *  予測：10 人の平均で、山がいちばん左右対称から遠いテーマ → 実験：全部のテーマで 10 人の平均を同じ組の数ずつ（#121 の比べる相手は、ほかのテーマ）→
 *  観察：照らしは理論の歪度（1人分の歪度÷√n）の絶対値がいちばん大きいテーマ。n を動かすと全部が作り直る →
 *  考察：歪度÷√n。二山は歪度 0 でも n が小さいと山が複数（左右対称でも正規分布の形ではない） */
export function XbarPopQ({ def, item, seed, onBack }: QProps) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const go = (i: number) => {
    haptic();
    setStage(i);
    setReached((r) => Math.max(r, i));
  };
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [n, setN] = useState(POP_N0);
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  // テーマの数は定義で決まり、画面の間は変わらない（フックの数がそろう）
  const runs = def.themes.map((t, i) => useMeans(t.population, n, seed0 + i, undefined, undefined, stage === 2)); // eslint-disable-line react-hooks/rules-of-hooks
  const th = def.themes.map((t) => xbarTheory(t.population, n));
  const sums = runs.map((r, i) => summarizeMeans(r.xs, th[i]!.mean, th[i]!.se));
  const k = Math.min(...runs.map((r) => r.xs.length));
  // 理論の答え：n＝10 の歪度の絶対値がいちばん大きいテーマ
  const sk10 = def.themes.map((t) => Math.abs(xbarTheory(t.population, 10).skew));
  const actual = sk10.indexOf(Math.max(...sk10));
  // 2番目に大きいテーマ（差が 0.3 より小さいときだけ、逆に出ることがあると書く）
  const rest = sk10.map((x, i) => (i === actual ? -1 : x));
  const sec = rest.indexOf(Math.max(...rest));
  const second = sec >= 0 && sk10[actual]! - sk10[sec]! < 0.3 ? sec : undefined;
  const runAll = (c: number) => runs.forEach((r) => r.run(c));
  let body: ReactNode, cta: ReactNode;
  const grid = (withCurve: boolean) => (
    <div className={s.tiles}>
      {def.themes.map((t, i) => {
        const w = windowOf(t.population, n);
        const thi = th[i]!;
        return (
          <section key={t.id} className={s.card} data-testid={`xbar-pop-${t.id}`}>
            <p className={s.h}>
              {t.name}
              <span>{runs[i]!.xs.length} 組</span>
            </p>
            <MeanHist
              xs={runs[i]!.xs}
              {...w}
              ticks={[]}
              height={90}
              curve={
                withCurve
                  ? (x) => Math.exp(-((x - thi.mean) ** 2) / (2 * thi.se ** 2)) / (thi.se * Math.sqrt(2 * Math.PI))
                  : undefined
              }
              label={`${t.name}の ${n} 人の平均`}
            />
            {withCurve && (
              <p className={s.muted} data-testid={`xbar-pop-skew-${t.id}`}>
                歪度 {r2(sums[i]!.skew ?? 0)}（理論 {r2(thi.skew)}）
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
  if (stage === 0) {
    body = (
      <>
        <div className={s.tiles}>
          {def.themes.map((t) => (
            <section key={t.id} className={s.card}>
              <p className={s.h}>{t.name}</p>
              <PopPic pop={t.population} label={`${t.name}の1人分の値の分布`} compact />
            </section>
          ))}
        </div>
        <section className={s.card}>
          <p className={s.h}>
            それぞれ 10 人分を平均して1組。組をたくさん作って平均を並べたとき、山がいちばん左右対称から遠いのはどれ？
          </p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="xbar-pred">
            {def.themes.map((t, i) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={guess === i}
                onClick={() => {
                  haptic();
                  setGuess(i);
                }}
              >
                {t.name}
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
        data-testid="xbar-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で組を作ってみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        {grid(false)}
        <p className={s.muted}>
          どのテーマも同じ組の数だけ作る（1組＝{n} 人分の平均）。図は形を見るため、テーマごとに横軸を拡大している
        </p>
      </>
    );
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runAll(10)} data-testid="xbar-run-10">
            10 組
          </button>
          <button type="button" className={s.primary} onClick={() => runAll(1000)} data-testid="xbar-run-1000">
            ▶ 1000 組
          </button>
        </div>
        <button type="button" className={s.next} disabled={k < 100} onClick={() => go(2)} data-testid="xbar-to-observe">
          {k < 100 ? `あと ${100 - k} 組で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <VerdictHead moved={n !== POP_N0} cond={`${POP_N0} 人の平均`} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　10 人の平均でいちばん左右対称から遠いのは「
          {def.themes[actual]!.name}」（理論：歪度
          {r2(xbarTheory(def.themes[actual]!.population, 10).skew)}）。予測は「{def.themes[guess!]!.name}」。
          <span className={s.shape}>
            それぞれの山と重ねた曲線（正規分布）のずれと、歪度を見る。n を動かして、どこで左右対称に近くなるかも見る
          </span>
        </div>
        {grid(true)}
        <p className={s.muted} data-testid="xbar-band">
          {`それぞれの歪度は、理論どおりでも、いまの各 ${k.toLocaleString()} 組では理論の値の上下 ±${r2(2 * Math.sqrt(6 / Math.max(1, k)))} に約${COV2_T} が入る（ずれの目安。おおよそ。片寄った母集団では、これより広い）。`}
          {second !== undefined &&
            `理論の歪度が近い「${def.themes[actual]!.name}」と「${def.themes[second]!.name}」（${r2(sk10[actual]!)} と ${r2(sk10[second]!)}）は、組が少ないと実験の歪度の大小が逆に出ることがある`}
        </p>
        <section className={s.card}>
          <label className={s.peak}>
            <span>何人分を平均する？（n を変えると、全部のテーマを同じ組の数で作り直す）</span>
            <b data-testid="xbar-n">{n} 人</b>
            <input
              type="range"
              min={1}
              max={def.vary.n.max}
              step={1}
              value={n}
              style={{ "--fill": `${((n - 1) / (def.vary.n.max - 1)) * 100}%` } as CSSProperties}
              onChange={(e) => setN(Number(e.target.value))}
              aria-label="何人分を平均するか"
            />
          </label>
        </section>
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜそうなる？ 理由を考える
      </button>
    );
  } else {
    const need = def.themes
      .map((t) => ({ t, sk: Math.abs(popMoments(t.population).skew) }))
      .filter((x) => x.sk > SKEW_OK)
      .map(
        (x) => `${x.t.name}（1人分の歪度 ${r2(x.sk)}）は n＞(${r2(x.sk)}÷${SKEW_OK})²＝${r2((x.sk / SKEW_OK) ** 2)}`,
      );
    body = (
      <section className={s.card} data-testid="xbar-reason">
        <p className={s.h}>なぜ近づき方が違う？</p>
        <ol className={s.steps}>
          <li>n 人の平均の歪度は、1人分の歪度÷√n。元の偏りが強いほど、同じ n でも偏りが残る</li>
          <li>
            歪度が {SKEW_OK} より小さくなる（左右対称に近いと見る目安）には、
            {need.join("、") || "どのテーマも n＝1 から"}
          </li>
          <li>
            歪度だけでは形は決まらない。2つの売場の客のような二山は歪度 0 でも、n が小さいと山が2つ以上に見える（n＝2
            で3つ）。平均すると山の間が埋まって1つになる
          </li>
          <li>
            題の問いへの答え：近づき方は母集団の形で違う。偏りの強い母集団、山がはっきり分かれた母集団ほど、大きな n
            が要る。「n＝30 なら十分」は目安で、いつも成り立つわけではない
          </li>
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
      stages={XBAR_STAGES}
      body={body}
      cta={cta}
    />
  );
}

/** 反例：同じ時刻に並んだ n 人（clt-E-01。open: break:<反例の id>）。独立に取った n 人と、組の全員に同じずれが加わる n 人を同じ組の数ずつ起こす（⑦ の反例：条件どおりと崩した起き方の両方）。
 *  予測：崩した方の散らばりは独立のときと比べて → 観察：理論の標準偏差 σ÷√n と √(σ²÷n＋τ²)。n を増やしても τ より下がらない → 考察：分散の式と、正規分布で近似したときの幅の見積もり */
export function XbarBreakQ({
  def,
  item,
  seed,
  onBack,
  cx,
}: QProps & { cx: NonNullable<XbarDef["counterexamples"]>[number] }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const go = (i: number) => {
    haptic();
    setStage(i);
    setReached((r) => Math.max(r, i));
  };
  const theme = def.themes[0]!; // 反例の場面は最初のテーマ（待ち時間）
  const pop = theme.population,
    unit = theme.unit ?? "";
  const tau = cx.mechanism.sd;
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [n, setN] = useState(BREAK_N0);
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  // 2つの起き方は、1人分の値の分布をそろえ（どちらも1人ずつに混み具合の上乗せがある）、独立かどうかだけを変える（反例は崩す条件を1つに）。
  // 独立：1人ずつ別々の時刻なので上乗せも別々。同じ時刻：組の全員に同じ上乗せ
  const I = useMeans(pop, n, seed0, undefined, tau, stage === 2);
  const C = useMeans(pop, n, seed0 + 1, tau, undefined, stage === 2);
  const th = xbarTheory(pop, n),
    sigma = popMoments(pop).sd;
  const sdI = Math.sqrt((sigma ** 2 + tau ** 2) / n),
    sdC = Math.sqrt(sigma ** 2 / n + tau ** 2);
  // 中心極限定理（④-6b）で見る量：標準化した値 √n(X̄−μ)/σ₁ の標準偏差（σ₁＝1人分の値の標準偏差＝√(σ²＋τ²)。2つの起き方で同じ）。
  // 独立なら n によらず 1（N(0,1) に近づく）、同じ時刻では √((σ²＋nτ²)/(σ²＋τ²)) で n とともに広がる
  const s1 = Math.sqrt(sigma ** 2 + tau ** 2);
  const zC = Math.sqrt((sigma ** 2 + n * tau ** 2) / (sigma ** 2 + tau ** 2));
  const zOf = (sd: number | undefined) => (sd === undefined ? "—" : String(r2((sd * Math.sqrt(n)) / s1)));
  const sumI = summarizeMeans(I.xs, th.mean, sdI),
    sumC = summarizeMeans(C.xs, th.mean, sdC);
  const k = Math.min(I.xs.length, C.xs.length);
  // 同じ横軸（崩した方の散らばりで決める）。待ち時間は負にならない値なので、窓の左端は 0 より下にしない
  const spread = 4.5 * sdC;
  const win: [number, number] = [
    pop.shape === "expo" ? Math.max(0, th.mean - spread) : th.mean - spread,
    th.mean + spread,
  ];
  const BIG = "独立のときより大きい";
  const CH = [BIG, "ほぼ同じ", "独立のときより小さい"] as const;
  const v = (x: number | undefined) => (x === undefined ? "—" : `${sig(x)}${unit}`);
  const runBoth = (c: number) => {
    I.run(c);
    C.run(c);
  };
  const ws = { win, bins: 30, ticks: [win[0], th.mean, win[1]] };
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    body = (
      <>
        <section className={s.card}>
          <p className={s.h}>
            1人分の値の分布<span>{theme.name}</span>
          </p>
          {theme.story && <p className={s.story}>{theme.story}</p>}
          <PopPic pop={pop} label="1人分の値の分布" />
        </section>
        <section className={s.card} data-testid="xbar-break-text">
          <p className={s.h}>{cx.name}</p>
          <p className={s.story}>
            1人1人の待ち時間には、その時刻の混み具合の上乗せ（標準偏差 {v(tau)}）がある。同じ時刻に並んだ {n}{" "}
            人は全員に同じ上乗せが乗る。いろいろな時刻からばらばらに選んだ {n}{" "}
            人（独立）は、1人ずつ別々の上乗せ。1人分の値の分布はどちらも同じ
          </p>
        </section>
        <section className={s.card}>
          <p className={s.h}>
            同じ時刻に並んだ {n} 人の平均を何組も並べると、散らばり（標準偏差）は、独立に選んだ {n}{" "}
            人の平均と比べてどうなる？
          </p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="xbar-pred">
            {CH.map((d, i) => (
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
        data-testid="xbar-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で組を作ってみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        <section className={s.card}>
          <p className={s.h}>
            独立に選んだ {n} 人の平均<span data-testid="xbar-k1">{I.xs.length} 組</span>
          </p>
          <MeanHist xs={I.xs} {...ws} label={`独立に選んだ ${n} 人の平均`} />
        </section>
        <section className={s.card}>
          <p className={s.h}>
            同じ時刻に並んだ {n} 人の平均<span data-testid="xbar-k2">{C.xs.length} 組</span>
          </p>
          <MeanHist xs={C.xs} {...ws} label={`同じ時刻に並んだ ${n} 人の平均`} />
        </section>
        <p className={s.muted}>どちらも同じ組の数だけ作り、同じ横軸で比べる</p>
      </>
    );
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runBoth(10)} data-testid="xbar-run-10">
            10 組
          </button>
          <button type="button" className={s.primary} onClick={() => runBoth(1000)} data-testid="xbar-run-1000">
            ▶ 1000 組
          </button>
        </div>
        <button type="button" className={s.next} disabled={k < 100} onClick={() => go(2)} data-testid="xbar-to-observe">
          {k < 100 ? `あと ${100 - k} 組で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === CH.indexOf(BIG);
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <VerdictHead moved={n !== BREAK_N0} cond={`${BREAK_N0} 人の平均`} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　同じ時刻に並んだ人の平均の散らばりは「{BIG}」（理論：独立は
          √((σ²＋τ²)÷n)、同じ時刻は √(σ²÷n＋τ²)。σ＝{v(sigma)} は待ち時間の標準偏差、τ＝{v(tau)}{" "}
          は混み具合の上乗せの標準偏差）。予測は「
          {CH[guess!]}」。
          <span className={s.shape}>
            2つの山の幅と、下の標準偏差を見る。n を 1 から増やして、どちらの散らばりも縮むかを見る
          </span>
        </div>
        <section className={s.card}>
          <p className={s.h}>
            独立に選んだ {n} 人の平均<span>{I.xs.length} 組</span>
          </p>
          <MeanHist xs={I.xs} {...ws} label={`独立に選んだ ${n} 人の平均`} />
        </section>
        <section className={s.card}>
          <p className={s.h}>
            同じ時刻に並んだ {n} 人の平均<span>{C.xs.length} 組</span>
          </p>
          <MeanHist xs={C.xs} {...ws} label={`同じ時刻に並んだ ${n} 人の平均`} />
          <label className={s.peak}>
            <span>何人分を平均する？（n を変えると、同じ組の数で作り直す。n＝1 では2つは同じ）</span>
            <b data-testid="xbar-n">{n} 人</b>
            <input
              type="range"
              min={1}
              max={def.vary.n.max}
              step={1}
              value={n}
              style={{ "--fill": `${((n - 1) / (def.vary.n.max - 1)) * 100}%` } as CSSProperties}
              onChange={(e) => setN(Number(e.target.value))}
              aria-label="何人分を平均するか"
            />
          </label>
        </section>
        <div className={s.tiles}>
          <div data-testid="xbar-sd-indep">
            標準偏差（独立）
            <b>{v(sumI.sd)}</b>
            <i>理論 {v(sdI)}</i>
          </div>
          <div data-testid="xbar-sd-common">
            標準偏差（同じ時刻）
            <b>{v(sumC.sd)}</b>
            <i>理論 {v(sdC)}</i>
          </div>
          <div data-testid="xbar-z-indep">
            標準化した値の標準偏差（独立）
            <b>{zOf(sumI.sd)}</b>
            <i>理論 1</i>
          </div>
          <div data-testid="xbar-z-common">
            標準化した値の標準偏差（同じ時刻）
            <b>{zOf(sumC.sd)}</b>
            <i>理論 {r2(zC)}</i>
          </div>
        </div>
        <p className={s.muted}>
          標準化した値は √n(X̄−μ)÷σ₁（X̄＝n 人の平均、σ₁＝{v(s1)}{" "}
          は1人分の値の標準偏差）。中心極限定理は、独立ならこの値の分布が標準正規分布（標準偏差 1）に近づくと言う
        </p>
        <p className={s.muted} data-testid="xbar-band">
          {`標準偏差は、理論どおりでも、いまの ${k.toLocaleString()} 組では理論の値の上下 約 ±${Math.round(200 / Math.sqrt(2 * Math.max(1, k)))}% に約${COV2_T} が入る（ずれの目安。おおよそ。片寄った母集団では、これより少し広い）`}
        </p>
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜ縮まない？ 理由を考える
      </button>
    );
  } else {
    body = (
      <section className={s.card} data-testid="xbar-reason">
        <p className={s.h}>なぜ縮まない？</p>
        <ol className={s.steps}>
          <li>
            標準誤差の式 σ÷√n は「n 人の値が独立」という条件から出た式（独立なら、和の分散が n 人の分散の和になる）
          </li>
          <li>
            ばらばらに選んだ n 人は、上乗せも1人ずつ別々なので、平均すると打ち消し合う。分散は (σ²＋τ²)÷n で、n
            を増やすといくらでも小さくなる
          </li>
          <li>同じ時刻の n 人は、全員に同じ上乗せが乗る。平均してもこの上乗せは消えない。分散は σ²÷n＋τ²</li>
          <li>
            n を増やすと σ²÷n は 0 に近づくが、τ² は残る。だから散らばりは τ＝{v(tau)} より下がらない（n＝100 でも{" "}
            {v(Math.sqrt(sigma ** 2 / 100 + tau ** 2))}）
          </li>
          <li>
            中心極限定理は「独立に同じ分布から取る」が条件。独立なら標準化した値 √n(X̄−μ)÷σ₁ は標準正規分布（標準偏差
            1）に近づく。同じ時刻の n 人では標準偏差が √((σ²＋nτ²)÷(σ²＋τ²)) で、n を増やすほど 1
            から離れて広がり、標準正規分布に近づかない
          </li>
          <li>
            独立だと思って σ₁÷√n で幅を見積もると、幅を狭く見すぎる（μ±2×標準誤差に {r1(COV2 * 100)}% も入らない）
          </li>
          <li>
            題の問いへの答え：同じ時刻に並んだ人を平均すると、人数を増やしても散らばりは σ₁÷√n
            まで縮まない。値どうしが独立でないので、中心極限定理の条件が成り立たない
          </li>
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
      stages={XBAR_STAGES}
      body={body}
      cta={cta}
    />
  );
}

/** 一覧に出す問いの形の名前（前は全部「形」と出ていた。2026-12-01） */
const XBAR_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  shape: "shape",
  center: "shift",
  width: "spread",
  cover: "prob",
  apply: "spread",
  pop: "compare",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function XbarEntry(props: {
  def: XbarDef;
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
          it.open && ((XBAR_FORMS as readonly string[]).includes(it.open) || it.open === "pop" || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: XBAR_FORM_NAME[it.open] ?? "break", title: it.title }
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
  const form = (XBAR_FORMS as readonly string[]).includes(pick) ? (pick as XbarForm) : "shape";
  const cx = cxOf(pick);
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      {pick === "pop" ? (
        <XbarPopQ def={def} item={item} seed={props.seed} onBack={back} />
      ) : cx ? (
        <XbarBreakQ def={def} item={item} seed={props.seed} onBack={back} cx={cx} />
      ) : (
        <XbarQ key={form} def={def} item={item} seed={props.seed} onBack={back} form={form} />
      )}
    </FoundContext.Provider>
  );
}
