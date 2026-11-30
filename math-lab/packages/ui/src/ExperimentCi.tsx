// 信頼区間の実験室（model: ci。stats2-course の issue 609。渡辺さん 2026-12-01「この案で」）：母集団（テーマ）から n 個を取り、
// 作り方ごとに1本の区間を作る。区間を何本も作って縦に並べ、母数（μ または p）の線にかかる本数を数える。
// 1回の実験の単位の呼び名は「1本の区間」「本」（組・回と混ぜない。製本 ⑦ の 4）。
// 問いの形：cover（95% は何の割合）・move（動くのは区間か母数か）・width（n を4倍で幅）・level（95%→99%）・tpoint（σ を知らないとき）・
// apply（誤差幅を半分にするには）・break:<反例>（偏った取り方・p が0に近い割合）。
// 照らしはいつも理論（ciCoverage・ciWidth の正確な値）から決め、予測や実験の値で決めない。
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ciCoverage,
  ciPoint,
  ciPopMoments,
  ciWidth,
  createRandom,
  makeInterval,
  type CiMethod,
  type CiPop,
  type Interval,
} from "@math-lab/engine";
import { FoundContext, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import s from "./Experiment.module.css";

type Range = { min: number; max: number; step: number };
export type CiTheme = {
  id: string;
  name: string;
  /** 古いデータの場面の絵文字。画面には出さない（画面の原則 18） */
  icon?: string;
  unit?: string;
  story?: string;
  population: CiPop;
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
type CiBreak = {
  id: string;
  name: string;
  breaks: string;
  /** bias：取った値のそれぞれに shift を足す（偏った取り方） */
  mechanism: { kind: "bias"; shift: number };
  concept?: string;
  text: string;
};
export type CiDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "ci";
  vary: { n: Range };
  start: { n: number };
  themes: CiTheme[];
  counterexamples?: CiBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  /** 理由の式は持たない（ほかの実験室と同じ入口で読むための印） */
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type CiForm = "cover" | "move" | "width" | "level" | "tpoint" | "apply" | "rare";
export const CI_FORMS: readonly CiForm[] = ["cover", "move", "width", "level", "tpoint", "apply", "rare"];
/** rare（めったに起きない割合）の比べる p：近似の区間が名目に届かない場面（E-02。成り立つ条件を崩す反例ではなく、近似の作り方の使える範囲を見る問い） */
const RARE_P = 0.02;

/** 数の字：有効数字2〜3桁（100 以上は整数、10 以上は小数1桁、それより小さいと小数2桁。割合の母集団は小数3桁） */
const sig = (x: number) => {
  const a = Math.abs(x);
  return String(
    a >= 100 ? Math.round(x) : a >= 10 ? Math.round(x * 10) / 10 : a >= 1 ? r2(x) : Math.round(x * 1000) / 1000,
  );
};
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const per100 = (p: number) => `${Math.round(p * 1000) / 10} 本`;

/** 区間を作り続けるフック。条件が変わったら、keep のときは前と同じ本数をすぐ作り直す（観察の段のつまみ。onPointerUp に頼らない。#609 の 11-30 の録画） */
function useIntervals(pop: CiPop, n: number, level: number, method: CiMethod, seed: number, bias = 0, keep = false) {
  const rng = useRef(createRandom(seed));
  const [ivs, setIvs] = useState<Interval[]>([]);
  const count = useRef(0);
  count.current = ivs.length;
  const { start, stop } = useRunner();
  const one = () => makeInterval(rng.current, { pop, n, level, method, bias });
  useEffect(() => {
    stop();
    rng.current = createRandom(seed);
    const k = keep ? count.current : 0;
    setIvs(Array.from({ length: k }, one));
  }, [JSON.stringify(pop), n, level, method, seed, bias]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (c: number) => {
    stop();
    const draw = (m: number, cur: Interval[]) => [...cur, ...Array.from({ length: m }, one)];
    if (c <= 10 || reduced()) {
      setIvs((cur) => draw(c, cur));
      return;
    }
    let done = 0;
    const per = Math.ceil(c / 10);
    start(() => {
      const m = Math.min(per, c - done);
      done += m;
      setIvs((cur) => draw(m, cur));
      return done >= c; // 済んだら true（runner の決まり）
    }, 45);
  };
  const hits = ivs.filter((v) => v.covers).length;
  const meanWidth = ivs.length ? ivs.reduce((a, v) => a + 2 * v.half, 0) / ivs.length : undefined;
  return { ivs, run, hits, meanWidth };
}

/** 区間を縦に並べる図：新しい 40 本（上が新しい）。母数の線を縦に1本。含まない区間は2つ目の色の点線（色だけで伝えない。原則 7） */
function Stack({
  ivs,
  mu,
  win,
  label,
  unit,
}: {
  ivs: Interval[];
  mu: number;
  win: [number, number];
  label: string;
  unit: string;
}) {
  const W = 320,
    ROW = 6,
    N = 40,
    T = 16,
    B = T + N * ROW;
  const [lo, hi] = win;
  const X = (x: number) => Math.max(0, Math.min(W, ((x - lo) / (hi - lo)) * W));
  const shown = ivs.slice(-N).reverse();
  const anchor = (x: number) => (X(x) < 40 ? "start" : X(x) > W - 40 ? "end" : "middle");
  return (
    <svg viewBox={`0 0 ${W} ${B + 18}`} className={s.svg} role="img" aria-label={label} data-testid="ci-stack">
      {shown.map((v, i) => (
        <g key={i} className={v.covers ? s.ciHit : s.ciMiss} data-covers={v.covers ? "1" : "0"}>
          <line x1={X(v.lo)} x2={X(v.hi)} y1={T + i * ROW + ROW / 2} y2={T + i * ROW + ROW / 2} />
          <circle cx={X(v.center)} cy={T + i * ROW + ROW / 2} r={1.6} />
        </g>
      ))}
      <g className={s.refLine}>
        <line x1={X(mu)} x2={X(mu)} y1={T - 4} y2={B} />
        <text x={X(mu)} y={11} textAnchor={anchor(mu)}>
          母数 {sig(mu)}
          {unit}
        </text>
      </g>
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      {[lo, hi].map((t, i) => (
        <text key={i} x={X(t)} y={B + 14} textAnchor={i ? "end" : "start"} className={s.tick}>
          {sig(t)}
        </text>
      ))}
    </svg>
  );
}

type QProps = { def: CiDef; item?: CatalogItem; seed?: number; onBack?: () => void };

/** 問いごとの条件：比べる2つ（A＝元、B＝変えた方）。照らしの答え（選び肢の字）と、使えるテーマ */
type Cond = { n: number; level: number; method: CiMethod; bias?: number; name: string };

export function CiQ({ def, item, seed, onBack, form, cx }: QProps & { form: CiForm | "break"; cx?: CiBreak }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const go = (i: number) => {
    haptic();
    setStage(i);
    setReached((r) => Math.max(r, i));
  };
  // 使えるテーマ：σ を知っている作り方（z-known）は正規・指数、σ を知らない（tpoint）は正規だけ、反例はその仕組みの場面
  const themes = def.themes.filter((t) => {
    const sh = t.population.shape;
    if (form === "break") return sh === "normal";
    if (form === "rare") return sh === "bern";
    if (form === "tpoint") return sh === "normal";
    return sh !== "bern";
  });
  const [theme, setTheme] = useState(themes[0] ?? def.themes[0]!);
  const unit = theme.unit ?? "";
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [nSlide, setNSlide] = useState(form === "break" ? 160 : 40);
  useEffect(() => setGuess(undefined), [theme]);
  const APPLY_M = [2, 4, 8] as const;
  // めったに起きない割合（rare）：比べる元はテーマの p、変えた方は小さい p
  const popA = theme.population;
  const popB: CiPop = form === "rare" && popA.shape === "bern" ? { shape: "bern", p: RARE_P } : popA;
  const wald = popA.shape === "bern";
  const conds: [Cond, Cond] = (() => {
    const m: CiMethod = wald ? "wald" : "z-known";
    switch (form) {
      case "cover":
      case "move":
        return [
          { n: 10, level: 0.95, method: m, name: "10 個から作る 95% 区間" },
          { n: 40, level: 0.95, method: m, name: "40 個から作る 95% 区間" },
        ];
      case "width":
        return [
          { n: 25, level: 0.95, method: m, name: "25 個から作る区間" },
          { n: 100, level: 0.95, method: m, name: "100 個（4倍）から作る区間" },
        ];
      case "level":
        return [
          { n: 25, level: 0.95, method: m, name: "95% 区間（25 個）" },
          { n: 25, level: 0.99, method: m, name: "99% 区間（25 個）" },
        ];
      case "tpoint":
        return [
          { n: 5, level: 0.95, method: "t", name: "s と t の点（2.78）で作る区間" },
          { n: 5, level: 0.95, method: "z-s", name: "s と 1.96 のまま作る区間" },
        ];
      case "apply": {
        const k = APPLY_M[guess ?? 0]!;
        return [
          { n: 25, level: 0.95, method: m, name: "25 個から作る区間" },
          { n: 25 * k, level: 0.95, method: m, name: `${25 * k} 個（${k}倍）から作る区間` },
        ];
      }
      case "break":
        return [
          { n: nSlide, level: 0.95, method: m, name: `偏りのない取り方（${nSlide} 人）` },
          { n: nSlide, level: 0.95, method: m, bias: cx?.mechanism.shift ?? 0, name: `偏った取り方（${nSlide} 人）` },
        ];
      case "rare":
        return [
          { n: 30, level: 0.95, method: "wald", name: `p＝${sig(ciPopMoments(popA).mean)} の割合（30 人）` },
          { n: 30, level: 0.95, method: "wald", name: `p＝${sig(ciPopMoments(popB).mean)} の割合（30 人）` },
        ];
    }
  })();
  const [cA, cB] = conds;
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const A = useIntervals(popA, cA.n, cA.level, cA.method, seed0, cA.bias ?? 0, stage === 2);
  const Bv = useIntervals(popB, cB.n, cB.level, cB.method, seed0 + 1, cB.bias ?? 0, stage === 2);
  const muA = ciPopMoments(popA).mean,
    muB = ciPopMoments(popB).mean;
  const covA = ciCoverage({ pop: popA, ...cA }),
    covB = ciCoverage({ pop: popB, ...cB });
  const wA = ciWidth({ pop: popA, ...cA }),
    wB = ciWidth({ pop: popB, ...cB });
  const k = Math.min(A.ivs.length, Bv.ivs.length);
  // 図の横の窓：2つで同じ（A の理論の幅の2倍ずつ外へ。割合は 0〜1 の中、偏りは崩した方も入る所まで）
  const win = ((): [number, number] => {
    if (wald) return [0, Math.min(1, Math.max(muA, muB) * 3 + 0.05)];
    const sd = ciPopMoments(popA).sd;
    const h = (3.2 * sd) / Math.sqrt(Math.min(cA.n, cB.n));
    const shift = Math.max(cA.bias ?? 0, cB.bias ?? 0);
    const lo = muA - h,
      hi = muA + h + shift;
    return [popA.shape === "expo" ? Math.max(0, lo) : lo, hi];
  })();
  const v = (x: number | undefined) => (x === undefined ? "—" : `${sig(x)}${unit}`);
  const pick = (t: CiTheme) => {
    haptic();
    setTheme(t);
  };
  // 予測の選び肢と、理論の答え（選び肢の字で決める。並びは問いごとに変え、答えの位置を寄せない。⑦ の 3）
  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "cover":
        return {
          ask: `同じ作り方で 95% 区間を何本も作る。100 本あたり、母数（${theme.name}の本当の平均 ${v(muA)}）を含むのは何本くらい？`,
          choices: ["約 50 本", "100 本全部", "約 95 本"],
          answer: "約 95 本",
        };
      case "move":
        return {
          ask: "標本を取り直して区間を作り直すと、動くのはどれ？",
          choices: ["区間", "母数（本当の平均）", "区間と母数の両方"],
          answer: "区間",
        };
      case "width":
        return {
          ask: "25 個から作る区間と、4倍の 100 個から作る区間。区間の幅はどうなる？",
          choices: ["半分になる", "4分の1になる", "変わらない"],
          answer: "半分になる",
        };
      case "level":
        return {
          ask: "同じ 25 個から、95% 区間の代わりに 99% 区間を作る。区間の幅はどうなる？",
          choices: ["狭くなる", "変わらない", "広くなる"],
          answer: "広くなる",
        };
      case "tpoint":
        return {
          ask: "σ を知らないので標本の標準偏差 s を使い、点は 1.96 のまま、5 個から 95% 区間を作る。100 本あたり、母数を含むのは？",
          choices: ["約 95 本", "95 本より少ない", "95 本より多い"],
          answer: "95 本より少ない",
        };
      case "apply":
        return {
          ask: "25 個から作る区間の誤差幅（半分の幅）を、さらに半分にしたい。個数を何倍にする？",
          choices: APPLY_M.map((m) => `${m}倍（${25 * m} 個）`),
          answer: "4倍（100 個）",
        };
      case "break":
        return {
          ask: `${cx?.name ?? ""}。偏った取り方で ${nSlide} 人から 95% 区間を作ると、100 本あたり、本当の平均を含むのは？`,
          choices: ["約 95 本", "半分くらい", "ずっと少ない（2割より下）"],
          answer: covB! < 0.2 ? "ずっと少ない（2割より下）" : covB! < 0.8 ? "半分くらい" : "約 95 本",
        };
      case "rare":
        return {
          ask: `買う人が 50人に1人（p＝${sig(muB)}）の商品で、30 人から買う人の割合の 95% 区間を作る。100 本あたり、本当の割合を含むのは？`,
          choices: ["ずっと少ない（6割より下）", "約 95 本", "95 本より少し少ない"],
          answer: covB! < 0.6 ? "ずっと少ない（6割より下）" : covB! < 0.93 ? "95 本より少し少ない" : "約 95 本",
        };
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);
  let body: ReactNode, cta: ReactNode;
  const card = (name: string, I: ReturnType<typeof useIntervals>, mu: number, testid: string) => (
    <section className={s.card}>
      <p className={s.h}>
        {name}
        <span data-testid={testid}>{I.ivs.length ? `含む ${I.hits} / ${I.ivs.length} 本` : "0 本"}</span>
      </p>
      <Stack ivs={I.ivs} mu={mu} win={win} label={name} unit={unit} />
    </section>
  );
  if (stage === 0) {
    body = (
      <>
        {themes.length > 1 && (
          <div className={s.themes} role="radiogroup" aria-label="テーマ">
            {themes.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t.id === theme.id} onClick={() => pick(t)}>
                {t.name}
              </button>
            ))}
          </div>
        )}
        <section className={s.card}>
          <p className={s.h}>
            場面<span>{theme.name}</span>
          </p>
          {theme.story && <p className={s.story}>{theme.story}</p>}
          {cx && (
            <p className={s.story} data-testid="ci-break-text">
              {cx.name}：1人あたり {v(cx.mechanism.shift)}{" "}
              高めの客ばかりを選ぶ取り方。比べる相手は、客を偏りなく選ぶ取り方
              {/* 反例の説明の文（cx.text）は結果を言うので、予測の段では出さず考察の段に出す（⑦：予測の前に答えを見せない） */}
            </p>
          )}
        </section>
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="ci-pred">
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
        data-testid="ci-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で区間を作ってみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        {card(cA.name, A, muA, "ci-k1")}
        {card(cB.name, Bv, muB, "ci-k2")}
        <p className={s.muted}>
          1本の区間＝標本を1つ取って作る区間。どちらも同じ本数だけ作り、同じ横軸に新しい 40
          本を並べる（含まない区間は点線）
        </p>
      </>
    );
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => (A.run(1), Bv.run(1))} data-testid="ci-run-1">
            1 本
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => (A.run(1000), Bv.run(1000))}
            data-testid="ci-run-1000"
          >
            ▶ 1000 本
          </button>
        </div>
        <button type="button" className={s.next} disabled={k < 100} onClick={() => go(2)} data-testid="ci-to-observe">
          {k < 100 ? `あと ${100 - k} 本で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const theory =
      form === "width" || form === "apply"
        ? `幅は 1÷√(個数の倍率) 倍：${v(wA)} → ${v(wB)}`
        : form === "level"
          ? `幅は点の比 2.58÷1.96＝1.31 倍：${v(wA)} → ${v(wB)}`
          : form === "move"
            ? `母数 ${v(muA)} は決まった1つの値で、標本を取り直しても動かない`
            : `100 本あたり ${per100(covB ?? 0)}（${cB.name}）`;
    const fact =
      form === "apply" ? `誤差幅を半分にするには「4倍」（理論：${theory}）` : `「${ch.answer}」（理論：${theory}）`;
    const tile = (id: string, name: string, got: string, th: string) => (
      <div data-testid={id}>
        {name}
        <b>{got}</b>
        <i>理論 {th}</i>
      </div>
    );
    const cov = (I: ReturnType<typeof useIntervals>) => (I.ivs.length ? pct(I.hits / I.ivs.length) : "—");
    const bandCov = (p: number | undefined) =>
      p === undefined ? "" : `±${Math.round(2000 * Math.sqrt((p * (1 - p)) / Math.max(1, k))) / 10} ポイント`;
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　{fact}。予測は「{ch.choices[guess!]}」。
          <span className={s.shape}>
            {form === "move"
              ? "2つの図の縦の線（母数）は、何本作っても同じ所にある。動いているのは区間の方"
              : form === "width" || form === "apply" || form === "level"
                ? "2つの図は同じ横軸。区間の長さと、下の平均の幅を比べる"
                : "下のタイルの「含む割合」を、理論と比べる。含まない区間（点線）は縦の線から外れている"}
          </span>
        </div>
        {card(cA.name, A, muA, "ci-k1")}
        {card(cB.name, Bv, muB, "ci-k2")}
        {form === "break" && (
          <section className={s.card}>
            <label className={s.peak}>
              <span>何人から作る？（n を変えると、同じ本数で作り直す）</span>
              <b data-testid="ci-n">{nSlide} 人</b>
              <input
                type="range"
                min={def.vary.n.min}
                max={def.vary.n.max}
                step={1}
                value={nSlide}
                style={
                  {
                    "--fill": `${((nSlide - def.vary.n.min) / (def.vary.n.max - def.vary.n.min)) * 100}%`,
                  } as CSSProperties
                }
                onChange={(e) => setNSlide(Number(e.target.value))}
                aria-label="何人から作るか"
              />
            </label>
          </section>
        )}
        <div className={s.tiles}>
          {form === "width" || form === "apply" || form === "level" ? (
            <>
              {tile("ci-w-1", `平均の幅（${cA.name}）`, v(A.meanWidth), v(wA))}
              {tile("ci-w-2", `平均の幅（${cB.name}）`, v(Bv.meanWidth), v(wB))}
              {form === "level" && tile("ci-cov-2", `含む割合（${cB.name}）`, cov(Bv), pct(covB ?? 0))}
            </>
          ) : (
            <>
              {tile("ci-cov-1", `含む割合（${cA.name}）`, cov(A), covA === undefined ? "—" : pct(covA))}
              {tile("ci-cov-2", `含む割合（${cB.name}）`, cov(Bv), covB === undefined ? "—" : pct(covB))}
            </>
          )}
        </div>
        <p className={s.muted} data-testid="ci-band">
          {form === "width" || form === "apply" || form === "level"
            ? `σ を知っている作り方なので、区間の幅はどの標本でも同じ（理論の値そのもの）。`
            : `含む割合は、理論どおりでも、いまの ${k.toLocaleString()} 本では理論の上下 ${bandCov(covB)} に約95% が入る（ずれの目安。おおよそ）。`}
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
        case "cover":
          return [
            "区間の両端は標本から計算する数なので、標本を取り直すたびに動く。母数は動かない",
            "95% 区間の作り方は、標本を取る前に見て、作った区間が母数を含む確率が 0.95 になるように決めてある（X̄ が μ から ±1.96 標準誤差の中に入る確率が 0.95）",
            "だから、同じ作り方で区間を何本も作ると、約 95% が母数を含む。10 個からでも 40 個からでも、この割合は変わらない（変わるのは幅）",
            "手元の1本は、母数を含むか含まないかのどちらか。「この1本が 95% の確率で含む」のではなく、「この作り方なら 95% の区間が含む」",
            "題の問いへの答え：「95%」は、同じ作り方で区間を何本も作ったときに母数を含む割合。1本の区間の確率ではない",
          ];
        case "move":
          return [
            "母数（本当の平均）は、母集団で決まっている1つの値。分からないが、動かない",
            "区間は標本から計算するので、取り直すたびに位置も（σ を知らなければ幅も）変わる",
            "だから「区間が母数を含む確率」は、取る前の区間について言う。取ったあとの1本は、含むか含まないかが決まっている",
            "題の問いへの答え：取り直して動くのは区間で、母数は動かない",
          ];
        case "width":
          return [
            `σ を知っている 95% 区間の幅は 2×1.96×σ÷√n（σ＝${v(ciPopMoments(popA).sd)} は1つの値の標準偏差）`,
            "n を4倍にすると √4＝2 で割るので、幅は半分。4分の1ではない",
            "含む割合は 95% のまま。n を増やすと、同じ確かさで区間が狭くなる",
            "題の問いへの答え：区間の幅は 1÷√n に比例する。個数を4倍にすると半分になる",
          ];
        case "level":
          return [
            `95% の点は 1.96、99% の点は ${r2(ciPoint({ level: 0.99, method: "z-known", n: 25 }))}。点が大きいほど区間は広い`,
            "幅は点に比例するので 2.58÷1.96＝1.31 倍。含む割合は 95% から 99% に上がる",
            "確かさ（含む割合）を上げると幅が広がり、幅を狭くすると確かさが下がる。両方を上げるには n を増やす",
            "題の問いへの答え：信頼係数を上げると区間は広くなる",
          ];
        case "tpoint":
          return [
            "σ の代わりに標本の標準偏差 s を使うと、s も標本ごとに揺れる。小さい s が出た標本では区間が狭くなりすぎる",
            `(X̄−μ)÷(s÷√n) は標準正規分布ではなく、自由度 n−1 の t 分布に従う。n＝5 では、1.96 の中に入る確率は ${pct(covB ?? 0)} しかない`,
            `t 分布の点（自由度4で ${r2(ciPoint({ level: 0.95, method: "t", n: 5 }))}）を使うと、含む確率がちょうど 95% に戻る`,
            "n が大きいと t の点は 1.96 に近づくので、違いは小さくなる",
            "題の問いへの答え：σ を知らないときは、s と t 分布の点で区間を作る",
          ];
        case "apply":
          return [
            "誤差幅（区間の半分の幅）は 1.96×σ÷√n。n を m 倍にすると √m で割る",
            "半分にしたいなら √m＝2、つまり m＝4。25 個なら 100 個にする",
            "2倍では 1÷√2≒0.71 倍、8倍では 0.35 倍になる",
            "題の問いへの答え：誤差幅を半分にするには個数を4倍にする。k 分の1にするには k² 倍",
          ];
        case "break":
          return [
            "区間の幅は、偶然の揺れ（標準誤差）だけを表す。取り方の偏り（いつも高めの客を選ぶ）は幅に入らない",
            `偏った取り方では、区間の真ん中が本当の平均から ${v(cx?.mechanism.shift ?? 0)} ずれたまま。n を増やすと区間は狭くなるが、ずれは残る`,
            "だから n を増やすほど、狭い区間がまるごと本当の平均から外れ、含む割合が下がる",
            "「95%」が言えるのは、偏りのない取り方（無作為に選ぶ）をしたとき。n を増やしても偏りは直らない",
            ...(cx ? [`${cx.name}：${cx.text}`] : []),
            `題の問いへの答え：偏った取り方では、${nSlide} 人に増やしても含む割合は ${pct(covB ?? 0)} しかない`,
          ];
        case "rare":
          return [
            `p＝${sig(muB)} で 30 人だと、買った人が0人の標本がよく出る（確率 ${pct((1 - muB) ** 30)}）`,
            "0人なら p̂＝0 で、区間 p̂±1.96√(p̂(1−p̂)÷n) は幅0の [0, 0]。本当の p を含まない",
            "この区間は、成功と失敗の数が十分にあって p̂ の分布が正規分布に近いときの近似。p が0に近く n が小さいと、名目の 95% に届かない",
            `題の問いへの答え：p＝${sig(muB)}・30 人では、95% と名乗る区間でも含むのは ${pct(covB ?? 0)}。成功と失敗の数（np・n(1−p)）が十分かを確かめてから使う`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="ci-reason">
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

/** 一覧に出す問いの形の名前 */
const CI_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  cover: "prob",
  move: "repeat",
  width: "spread",
  level: "spread",
  tpoint: "prob",
  apply: "spread",
  rare: "prob",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function CiEntry(props: {
  def: CiDef;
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
          it.open && ((CI_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: CI_FORM_NAME[it.open] ?? "break", title: it.title }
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
  const form: CiForm | "break" = cx
    ? "break"
    : (CI_FORMS as readonly string[]).includes(pick)
      ? (pick as CiForm)
      : "cover";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <CiQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
