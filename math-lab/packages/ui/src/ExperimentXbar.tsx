// 中心極限定理の実験室（model: xbar。stats2-course の issue 609。渡辺さん 2026-11-30）：母集団（テーマの形）から n 人分を取り、
// その平均を1組として何組も並べる。1回の実験の単位の呼び名は「1人分の値」「n 人の平均」「組」（回・セットと混ぜない。製本 ⑦ の 4）。
// 問いの形：shape（何人分か平均すると、平均の分布の形はどうなる？）。ほかの形（center・width・cover・pop）と反例はこのあとで足す。
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createRandom,
  popDensity,
  popMoments,
  sampleMean,
  summarizeMeans,
  xbarTheory,
  type Population,
} from "@math-lab/engine";
import { FoundContext, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import s from "./Experiment.module.css";

type Range = { min: number; max: number; step: number };
export type XbarTheme = {
  id: string;
  name: string;
  icon: string;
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
/** 30 人の平均の山の形の予測の選び肢（どのテーマでも同じ3つ。1人分の形は図で見えている） */
const SHAPE3 = ["右か左に長い", "左右対称に近い", "平ら"] as const;
/** 図の横の窓と柱の数。1人分（n＝1）は値がとりうる範囲、n 人の平均は理論の真ん中±4.5×標準誤差（形を見るため拡大する）。
 *  さいころ・0か1の平均は 1/n 刻みの値しか出ないので、柱の幅を 1/n の倍数にし、境目を刻みの間に置く（櫛の歯のように空く柱を作らない） */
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
  if (pop.shape === "die" || pop.shape === "bern") {
    const step = 1 / n;
    const bw = step * Math.max(1, Math.ceil(span / 30 / step));
    const lo = Math.round((th.mean - span / 2) / step) * step - step / 2;
    const bins = Math.ceil(span / bw);
    return { win: [lo, lo + bins * bw], bins, ticks: [lo, th.mean, lo + bins * bw] };
  }
  return {
    win: [th.mean - span / 2, th.mean + span / 2],
    bins: 30,
    ticks: [th.mean - span / 2, th.mean, th.mean + span / 2],
  };
}
/** 山の形の言葉（理論の歪度で決める：|歪度|＜0.5 なら左右対称に近い） */
const shapeOf = (pop: Population, n: number) => {
  if (pop.shape === "die" && n === 1) return 2; // 1人分のさいころは平ら
  if (pop.shape === "bimodal" && n === 1) return 0; // 二山は「左右対称に近い山」ではない（どの選び肢とも違う。予測の題は n＝30 だけを聞く）
  return Math.abs(xbarTheory(pop, n).skew) < 0.5 ? 1 : 0;
};

/** n 人の平均を何組も起こす（種つき。100 組以上は 10 回に分けて続けて起こし、山が積み上がるのを見せる） */
function useMeans(pop: Population, n: number, seed: number) {
  const rng = useRef(createRandom(seed));
  const [xs, setXs] = useState<number[]>([]);
  const { start, stop } = useRunner();
  useEffect(() => {
    stop();
    rng.current = createRandom(seed);
    setXs([]);
  }, [JSON.stringify(pop), n, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (count: number) => {
    stop();
    const draw = (m: number, cur: number[]) => [
      ...cur,
      ...Array.from({ length: m }, () => sampleMean(rng.current, pop, n)),
    ];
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
  height?: number;
}) {
  const W = 320,
    H = height,
    B = H - 18,
    T = 6,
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
function PopPic({ pop, label }: { pop: Population; label: string }) {
  const w = windowOf(pop);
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

/** 問い：何人分か平均すると、平均の分布の形はどうなる？（clt-A-01。open: shape）
 *  予測：30 人の平均を何組も並べた山の形（1人分の形は図で見えている）→ 実験：1人分（n＝1）と 30 人の平均を同じ組数ずつ起こす（#121）→
 *  観察：照らすのは予測だけ。重ねる正規分布の曲線と、歪度の理論・実験を見る所として出す（名前は観察の段で付ける。⑦ の 2）→
 *  考察：なぜ左右対称に近づくか（打ち消し合い・歪度÷√n）。1人分の分布の形は変わらない（誤解） */
export function XbarShapeQ({ def, item, seed, onBack }: QProps) {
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
  const w1 = windowOf(pop);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [n2, setN2] = useState(30);
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const one = useMeans(pop, 1, seed0);
  const many = useMeans(pop, n2, seed0 + 1);
  useEffect(() => setGuess(undefined), [theme]);
  const wn = windowOf(pop, n2);
  const th = xbarTheory(pop, n2),
    th1 = popMoments(pop);
  const sum1 = summarizeMeans(one.xs, th1.mean, th1.sd),
    sum2 = summarizeMeans(many.xs, th.mean, th.se);
  const k = Math.min(one.xs.length, many.xs.length);
  const normal = (x: number) => Math.exp(-((x - th.mean) ** 2) / (2 * th.se ** 2)) / (th.se * Math.sqrt(2 * Math.PI));
  const runBoth = (c: number) => {
    one.run(c);
    many.run(c);
  };
  const pick = (t: XbarTheme) => {
    haptic();
    setTheme(t);
    setN2(30);
  };
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    body = (
      <>
        <div className={s.themes} role="radiogroup" aria-label="テーマ">
          {def.themes.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={t.id === theme.id} onClick={() => pick(t)}>
              <span aria-hidden="true">{t.icon}</span>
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
          <p className={s.h}>30 人分を平均して1組。組をたくさん作って平均を並べると、山はどんな形になる？</p>
          <div className={s.choice} role="radiogroup" aria-label="30 人の平均の山の形の予測">
            {SHAPE3.map((d, i) => (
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
            1人分の値（n＝1）<span data-testid="xbar-k1">{one.xs.length} 組</span>
          </p>
          <MeanHist xs={one.xs} {...w1} label="1人分の値を並べたヒストグラム" />
        </section>
        <section className={s.card}>
          <p className={s.h}>
            {n2} 人の平均<span data-testid="xbar-k2">{many.xs.length} 組</span>
          </p>
          <MeanHist xs={many.xs} {...wn} label={`${n2} 人の平均を並べたヒストグラム`} />
        </section>
        <p className={s.muted}>どちらも同じ組の数だけ作る（1組＝1人分、または {n2} 人分の平均）</p>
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
    const actual = shapeOf(pop, 30);
    const ok = guess === actual;
    // 実験の歪度のずれの目安：理論どおりでも ±2×√(6÷組の数) に約95%（正規分布での近似。⑦ の 2）
    const band = (m: number) => 2 * Math.sqrt(6 / Math.max(1, m));
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　30 人の平均の山は「{SHAPE3[actual]}」（理論）。予測は「
          {SHAPE3[guess!]}」。
          <span className={s.shape}>
            下の2つのヒストグラムの形と、30
            人の平均に重ねた曲線（正規分布）を見比べる。1人分の値の山の形が変わったかも見る
          </span>
        </div>
        <section className={s.card}>
          <p className={s.h}>
            1人分の値（n＝1）<span>{one.xs.length} 組</span>
          </p>
          <MeanHist
            xs={one.xs}
            {...w1}
            curve={pop.shape === "die" || pop.shape === "bern" ? undefined : (x) => popDensity(pop, x)}
            label="1人分の値と1人分の分布"
          />
        </section>
        <section className={s.card}>
          <div className={s.legend}>
            <span>
              <i className={s.kBar} />
              並べた平均
            </span>
            <span>
              <i className={s.kDot} />
              正規分布（平均 {r2(th.mean)}
              {unit}・標準偏差 {r2(th.se)}
              {unit}）
            </span>
          </div>
          <p className={s.h}>
            {n2} 人の平均<span>{many.xs.length} 組</span>
          </p>
          <MeanHist xs={many.xs} {...wn} curve={normal} label={`${n2} 人の平均と正規分布`} />
          <p className={s.muted} data-testid="xbar-zoom">
            形を見るため、横軸は上の図より拡大している（{r2(wn.win[0])}〜{r2(wn.win[1])}）。散らばりの比べ方は別の問いで
          </p>
          <label className={s.peak}>
            <span>何人分を平均する？（n を変えると、同じ組の数で作り直す）</span>
            <b data-testid="xbar-n">{n2} 人</b>
            <input
              type="range"
              min={2}
              max={def.vary.n.max}
              step={1}
              value={n2}
              onChange={(e) => setN2(Number(e.target.value))}
              onPointerUp={() => many.run(Math.max(100, one.xs.length))}
              onKeyUp={() => many.run(Math.max(100, one.xs.length))}
              aria-label="何人分を平均するか"
            />
          </label>
        </section>
        <div className={s.tiles}>
          <div data-testid="xbar-skew-1">
            歪度（1人分）
            <b>{r2(sum1.skew)}</b>
            <i>理論 {r2(th1.skew)}</i>
          </div>
          <div data-testid="xbar-skew-n">
            歪度（{n2} 人の平均）
            <b>{r2(sum2.skew)}</b>
            <i>理論 {r2(th.skew)}</i>
          </div>
        </div>
        <p className={s.muted} data-testid="xbar-skew-band">
          歪度は山の左右の偏り（0 なら左右対称、正なら右に長い）。いまの {many.xs.length.toLocaleString()}{" "}
          組では、理論どおりでも実験の歪度は理論の値の上下 ±{r2(band(many.xs.length))} に約95%
          が入る（ずれの目安。おおよそ）。組の数が少ないと、左右対称の山でも偏って見えることがある
        </p>
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜ山の形が変わる？ 理由を考える
      </button>
    );
  } else {
    const sk1 = popMoments(pop).skew;
    body = (
      <section className={s.card} data-testid="xbar-reason">
        <p className={s.h}>平均すると、なぜ左右対称の山に近づく？</p>
        <ol className={s.steps}>
          <li>
            n 人の平均は、n 人分の値を足して n
            で割った数。1人1人は独立に取るので、大きい値の人と小さい値の人が1組の中で混ざり、片側の偏りが打ち消し合う
          </li>
          <li>
            山の左右の偏り（歪度）は、平均すると 1÷√n に小さくなる。1人分の歪度が {r2(sk1)} なら、30 人の平均では{" "}
            {r2(sk1)}÷√30＝
            {r2(sk1 / Math.sqrt(30))}
          </li>
          <li>
            だから、1人分の値の分布の形によらず、n
            を大きくすると平均の分布は左右対称の山（正規分布）に近づく。これが中心極限定理
          </li>
          <li>変わるのは平均の分布だけ。1人分の値の分布（図の上の山）は、何人調べても元の形のまま</li>
          <li>
            題の問いへの答え：何人分か平均すると、平均の分布の山は左右対称の山（正規分布）に近づく。偏りの強い母集団ほど、近づくのに大きな
            n が要る
          </li>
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

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function XbarEntry(props: {
  def: XbarDef;
  seed?: number;
  onBack?: () => void;
  open?: string;
  found?: (item?: CatalogItem) => ReactNode;
}) {
  const { def } = props;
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
          it.open
            ? { id: it.open, key: short(it.id), form: "shape" as const, title: it.title }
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
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <XbarShapeQ def={def} item={item} seed={props.seed} onBack={back} />
    </FoundContext.Provider>
  );
}
