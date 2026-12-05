// ベイズの定理の実験室（model: bayes。stats2-course の issue 685。渡辺さん 2026-12-04：段5 の続きの案の順で 8 つ目）。
// 起き方は「取る」と「動かす」：
//   取る（cause・update・break:corr）：1つ・1人ずつ原因を事前確率で決め、結果を尤度で起こし、結果の出たものの中で原因の割合を数える。
//     1つ・1人ずつの記録（工場・不良か／病気か・3回の検査の乱数）を残し、観察で条件（回数・続きやすさ）を動かしても、同じ記録から数え直す。
//   動かす（order・target）：乱数なし。更新の道すじ（order）と、偽陽性率の逆算（target）を式とグラフで見る。
// 照らしは予測で聞いた条件の理論（engine の bayes.ts。主張 ④-23・④-34・④-73）で決め、観察で動かしても変えない（docs/rollout.md 6）。
// 取る問いの頻度の文は1つの決まり：理論どおりでも、ほかの選び肢（の方）に見える頻度を出す（⑦ の 2）。数えるのは結果の出た物・人だけなので、その割合も添える。
import { useMemo, useState, type ReactNode } from "react";
import {
  anyOut,
  binomCdf,
  binomSf,
  drawBayesPerson,
  tallyAllPos,
  tallyTwoPos,
  type BayesPerson,
  fpBound,
  notAheadProb,
  posteriorMany,
  postTwoPos,
  updatePath,
  chainPath,
} from "@math-lab/engine";
import { FoundContext, Keys, LabShell, PCT_EDGE } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { about } from "./QuestionParts";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { bandLine, fmt, fmtP, useRuns, VerdictHead } from "./probParts";

/** 道すじの値：0.01 より小さい値は有効数字2桁（0.0045）、0.001 未満は丸めて 0 に見せない */
const fmtPath = (v: number) =>
  v > 0 && v < PCT_EDGE ? `${PCT_EDGE} 未満` : v < 0.01 ? String(Number(v.toPrecision(2))) : fmtP(v);

export type BayesTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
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
type BayesBreak = {
  id: string;
  name: string;
  breaks: string;
  /** corr：病気でない人で1回目に誤って陽性なら、2回目も陽性 repeat（どの回も偽陽性率は fp のまま）。病気の人は互いに影響しない */
  mechanism: { kind: "corr"; prior: number; sens: number; fp: number; repeat: number };
  concept?: string;
  text: string;
  story?: string;
};
export type BayesDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "bayes";
  themes: BayesTheme[];
  counterexamples?: BayesBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type BayesForm = "cause" | "update" | "order" | "target";
export const BAYES_FORMS: readonly BayesForm[] = ["cause", "update", "order", "target"];

/** 工場（場面の順に並べる。作る割合・不良率の大きい順にしない：答えが真ん中に来る当て方を外す） */
const FACT = [
  { name: "西工場", share: 0.3, bad: 0.03 },
  { name: "東工場", share: 0.6, bad: 0.005 },
  { name: "南工場", share: 0.1, bad: 0.06 },
] as const;
/** 検査（概念・関係・主張の例と重ならない数。⑦ の監査） */
const PRIOR = 0.02,
  SENS = 0.8,
  FP = 0.1;
const TARGET = 0.5; // target：1回陽性で病気の確率をこの値以上に
/** ③ 実験条件：target の選び肢（偽陽性率の上限）と break の選び肢の境目。文の数はここから出す（stats2-course の issue 698） */
const TARGET_CHOICES = [0.05, 0.016, 0.002] as const;
const BREAK_CUTS = [0.5, 0.3] as const;
const BREAK_LABELS = [`${BREAK_CUTS[0]} 以上`, `${BREAK_CUTS[1]}〜${BREAK_CUTS[0]}`, `${BREAK_CUTS[1]} 未満`] as const;
const breakChoice = (v: number) =>
  v >= BREAK_CUTS[0] ? BREAK_LABELS[0] : v >= BREAK_CUTS[1] ? BREAK_LABELS[1] : BREAK_LABELS[2];
const UPD_CHOICES = [0.28, 0.57, 0.99]; // update：予測の選び肢（理論は 0.566）

export function BayesQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: {
  def: BayesDef;
  item?: CatalogItem;
  seed?: number;
  onBack?: () => void;
  form: BayesForm | "break";
  cx?: BayesBreak;
}) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [times, setTimes] = useState(2); // update：陽性が続いた回数（1〜3）
  const [seq, setSeq] = useState<boolean[]>([true, false]); // order：結果の並び
  const [chain, setChain] = useState(false); // order：検査のつながり（false＝互いに影響しない・true＝E-01 の検査。観察で切り替える）
  const [fp, setFp] = useState(FP); // target：偽陽性率
  const [sens, setSens] = useState(SENS); // target：感度（観察）
  // E-01 の検査（反例 corr）。order の観察でも、同じ反例の検査を使う（新しい起き方を作らない）
  const m = (cx ?? def.counterexamples?.find((c) => c.mechanism.kind === "corr"))?.mechanism ?? {
    kind: "corr" as const,
    prior: PRIOR,
    sens: SENS,
    fp: FP,
    repeat: 0.6,
  };
  const [rep, setRep] = useState(m.repeat); // break：誤った陽性が2回目も続く確率（観察）
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);

  // ---- 起こす ----
  // cause：1個ずつ工場（作る割合）と不良か（不良率）。工場ごとに [作った個数, 不良品の個数]
  const C = useRuns(
    seed0,
    () => FACT.map(() => [0, 0]),
    (r, rec) => {
      const u = r.next();
      let i = 0,
        acc = FACT[0]!.share;
      while (u >= acc && i < FACT.length - 1) acc += FACT[++i]!.share;
      rec[i]![0]! += 1;
      if (r.next() < FACT[i]!.bad) rec[i]![1]! += 1;
    },
  );
  // update・break：1人ずつ（病気か・3回の検査の乱数）を残す
  const H = useRuns(
    seed0 + 1,
    () => [] as BayesPerson[],
    (r, rec) => {
      rec.push(drawBayesPerson(r, m.prior));
    },
  );
  const runners = form === "cause" ? [C] : form === "update" || form === "break" ? [H] : [];
  const ran = runners.length ? Math.min(...runners.map((R) => R.n)) : 0;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setTimes(2);
      setSeq([true, false]);
      setChain(false);
      setFp(FP);
      setSens(SENS);
      setRep(m.repeat);
      [C, H].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種（観察の中で条件を動かすときは同じ種のまま）
      setGuess(undefined); // 予測を未選択に戻す
    }
    if (i >= 2) [C, H].forEach((R) => R.halt()); // 観察へ進んだら数を止める（画面の原則 1）
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  // ---- 数え直す（engine の tallyAllPos・tallyTwoPos。1人の記録から、観察の条件で数え直す） ----
  const allPos = (k: number) => tallyAllPos(H.rec, k, m.sens, m.fp);
  const twoPos = (r: number) => tallyTwoPos(H.rec, m.sens, m.fp, r);

  // ---- 予測の選び肢と照らし（予測の条件の理論） ----
  const postFact = posteriorMany(
    FACT.map((f) => f.share),
    FACT.map((f) => f.bad),
  );
  const best = postFact.indexOf(Math.max(...postFact));
  const upd2 = updatePath(PRIOR, SENS, FP, [true, true])[2]!;
  const ordA = updatePath(PRIOR, SENS, FP, [true, false]),
    ordB = updatePath(PRIOR, SENS, FP, [false, true]);
  const corr0 = postTwoPos(m.prior, m.sens, m.fp, m.repeat);
  const bound = fpBound(PRIOR, SENS, TARGET);

  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "cause":
        return {
          ask: `3つの工場が同じ品を作る。${FACT.map((f) => `${f.name}は全体の ${f.share} を作り、不良率は ${f.bad}`).join("。")}。不良品を1つ見つけた。この不良品がいちばん作られていそうな工場は？`,
          choices: FACT.map((f) => f.name),
          answer: FACT[best]!.name,
        };
      case "update": {
        const cs = UPD_CHOICES.map((v) => `約 ${fmt(v, 2)}`);
        const near = UPD_CHOICES.reduce((a, b) => (Math.abs(b - upd2) < Math.abs(a - upd2) ? b : a));
        return {
          ask: `ある病気の有病率は ${PRIOR}。病気の人が陽性になる確率（感度）は ${SENS}、病気でない人が陽性になる確率（偽陽性率）は ${FP}。1回陽性の人が病気である確率は約 ${fmt(updatePath(PRIOR, SENS, FP, [true])[1]!, 2)}。同じ検査をもう1回受け、また陽性だった（2回の検査は、病気かどうかが同じなら互いに影響しない）。2回とも陽性の人が病気である確率は？`,
          choices: cs,
          answer: cs[UPD_CHOICES.indexOf(near)]!,
        };
      }
      case "order": {
        const cs = ["同じ", "陽性があとの方が高い", "陰性があとの方が高い"];
        const a = ordA[2]!,
          b = ordB[2]!;
        return {
          ask: `有病率 ${PRIOR}・感度 ${SENS}・偽陽性率 ${FP} の同じ検査を2回受ける（陰性になる確率は、病気の人 ${fmt(1 - SENS, 1)}、病気でない人 ${fmt(1 - FP, 1)}。途中で病気かどうかは変わらない。病気の人どうしで見ても、病気でない人どうしで見ても、前の検査結果が次の陽性になる確率を変えない）。「陽性のあと陰性」の人と「陰性のあと陽性」の人。病気である確率を比べると？`,
          choices: cs,
          answer: Math.abs(a - b) < 1e-12 ? cs[0]! : b > a ? cs[1]! : cs[2]!,
        };
      }
      case "target": {
        const vals: number[] = [...TARGET_CHOICES];
        const cs = vals.map((v) => `約 ${v}`);
        const near = vals.reduce((a, b) => (Math.abs(b - bound) < Math.abs(a - bound) ? b : a));
        return {
          ask: `有病率 ${PRIOR}・感度 ${SENS} の検査で、1回陽性の人が病気である確率を ${TARGET} 以上にしたい（今の偽陽性率 ${FP} では約 ${fmt(updatePath(PRIOR, SENS, FP, [true])[1]!, 2)}）。偽陽性率をいくつ以下にすればよい？ 上限に近いものは？`,
          choices: cs,
          answer: cs[vals.indexOf(near)]!,
        };
      }
      case "break": {
        const cs: string[] = [...BREAK_LABELS];
        return {
          ask: `有病率 ${m.prior}・感度 ${m.sens}・偽陽性率 ${m.fp} の検査を、同じ人が2回受ける。病気でない人のうち、1回目に誤って陽性になった人が2回目も陽性になる確率（誤った陽性が2回目も続く確率）は ${m.repeat}。病気の人では2回が互いに影響しない。2回とも陽性の人が病気である確率は？`,
          choices: cs,
          answer: breakChoice(corr0),
        };
      }
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);

  const choiceRow = (names: string[], v: number, set: (i: number) => void, label: string, testid: string) => (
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
  /** 結果の並びを作る（order）：陽性・陰性を足す・1つ消す（4回まで） */
  const seqEditor = (
    <div className={s.two}>
      <button
        type="button"
        className={s.secondary}
        disabled={seq.length >= 4}
        onClick={() => setSeq((x) => [...x, true])}
        data-testid="by-add-pos"
      >
        陽性を足す
      </button>
      <button
        type="button"
        className={s.secondary}
        disabled={seq.length >= 4}
        onClick={() => setSeq((x) => [...x, false])}
        data-testid="by-add-neg"
      >
        陰性を足す
      </button>
      <button
        type="button"
        className={s.secondary}
        disabled={seq.length === 0}
        onClick={() => setSeq((x) => x.slice(0, -1))}
        data-testid="by-pop"
      >
        1つ消す
      </button>
    </div>
  );
  /** 更新の道すじ（order）：はじめの有病率から、結果ごとの病気の確率 */
  const pathLine = (rs: boolean[], testid: string, linked = false) => {
    // linked：E-01 の検査（病気でない人の誤った陽性が次も続く）。並び全体の尤度で求める
    const p = linked ? chainPath(PRIOR, SENS, FP, m.repeat, rs) : updatePath(PRIOR, SENS, FP, rs);
    return (
      <span className={s.bandLine} data-testid={testid}>
        {rs.length ? rs.map((x) => (x ? "陽性" : "陰性")).join("→") : "（まだ結果なし）"}：
        {p.map((v) => fmtPath(v)).join(" → ")}
      </span>
    );
  };
  /** 偽陽性率と病気の確率の図（target）：1回陽性の病気の確率の点と、目標の線 */
  const fpChart = (sn: number, f: number) => {
    const W = 320,
      HH = 150,
      L = 30,
      R = 8,
      T = 12,
      B = 122;
    const xs = Array.from({ length: 34 }, (_, i) => 0.001 + (i * (0.1 - 0.001)) / 33);
    const X = (v: number) => L + ((v - 0.001) / (0.1 - 0.001)) * (W - L - R);
    const Y = (v: number) => B - v * (B - T);
    const post = (ff: number) => updatePath(PRIOR, sn, ff, [true])[1]!;
    return (
      <svg
        viewBox={`0 0 ${W} ${HH}`}
        className={s.svg}
        role="img"
        aria-label={`偽陽性率ごとの、1回陽性の人が病気である確率。目標 ${TARGET}`}
        data-testid="by-fp-chart"
      >
        <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
        <line x1={L} x2={W - R} y1={Y(TARGET)} y2={Y(TARGET)} className={s.pbTarget} />
        {xs.map((v) => (
          <circle key={v} cx={X(v)} cy={Y(post(v))} r={2.5} className={post(v) >= TARGET ? s.pbPtOk : s.pbPt} />
        ))}
        <circle cx={X(f)} cy={Y(post(f))} r={5} className={s.pbPtOn} />
        <text x={L - 4} y={Y(1) + 4} textAnchor="end" className={s.tick}>
          1
        </text>
        <text x={L - 4} y={Y(TARGET) + 4} textAnchor="end" className={s.tick}>
          {TARGET}
        </text>
        <text x={L - 4} y={B + 4} textAnchor="end" className={s.tick}>
          0
        </text>
        {[0.001, 0.05, 0.1].map((v) => (
          <text
            key={v}
            x={X(v)}
            y={HH - 6}
            textAnchor={v === 0.001 ? "start" : v === 0.1 ? "end" : "middle"}
            className={s.tick}
          >
            {v}
          </text>
        ))}
      </svg>
    );
  };

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="by-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="by-pred">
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
        data-testid="by-to-run"
      >
        {guess === undefined
          ? "まず予測を選ぶ"
          : form === "order" || form === "target"
            ? "この予測で動かしてみる"
            : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1 && (form === "order" || form === "target")) {
    body =
      form === "order" ? (
        <>
          <section className={s.card}>
            <p className={s.h}>結果の並びを作る（4回まで）</p>
            <p className={s.muted} data-testid="by-path">
              病気の確率の道すじ（はじめは有病率 {PRIOR}）：{pathLine(seq, "by-path-now")}
            </p>
            {seqEditor}
          </section>
          <p className={s.muted}>乱数を使わない。結果ごとにベイズの定理で更新した値がちょうど決まる</p>
        </>
      ) : (
        <>
          <section className={s.card}>
            {fpChart(SENS, fp)}
            <Keys
              items={[
                ["点", <>その偽陽性率で、1回陽性の人が病気である確率（濃い点：{TARGET} 以上）</>],
                ["点線", <>目標 {TARGET}</>],
              ]}
            />
            <p className={s.muted} data-testid="by-target-now">
              偽陽性率 {fmt(fp, 3)}：1回陽性の人が病気である確率 {fmtP(updatePath(PRIOR, SENS, fp, [true])[1]!)}
            </p>
            {slider("偽陽性率", fp, (v) => setFp(Math.round(v * 1000) / 1000), 0.001, 0.1, 0.001, "by-fp", fmt(fp, 3))}
          </section>
          <p className={s.muted}>乱数を使わない。式で、偽陽性率ごとの値がちょうど決まる</p>
        </>
      );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="by-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    const unit = form === "cause" ? "個" : "人";
    const need = form === "cause" ? 5000 : 10000;
    const now =
      form === "cause" ? (
        <p className={s.muted}>
          見つかった不良品：
          {FACT.map((f, i) => (
            <span key={f.name} className={s.bandLine}>
              {f.name} {C.rec[i]![1]!.toLocaleString()} 個
            </span>
          ))}
        </p>
      ) : form === "update" ? (
        <p className={s.muted}>2回とも陽性の人：{allPos(2).n.toLocaleString()} 人</p>
      ) : (
        <p className={s.muted}>
          2回とも陽性の人：
          <span className={s.bandLine}>互いに影響しない検査 {twoPos(m.repeat).nI.toLocaleString()} 人</span>
          <span className={s.bandLine}>誤った陽性が続きやすい検査 {twoPos(m.repeat).nC.toLocaleString()} 人</span>
        </p>
      );
    body = (
      <section className={s.card}>
        <p className={s.h}>
          調べた数
          <span data-testid="by-count" style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} {unit}
            {form === "break" ? "（同じ人たちで、2回目だけを2つの起き方で）" : ""}
          </span>
        </p>
        {now}
      </section>
    );
    const small = need / 10;
    cta = (
      <>
        <div className={s.two}>
          <button
            type="button"
            className={s.secondary}
            onClick={() => runners.forEach((R) => R.run(small))}
            data-testid="by-run-small"
          >
            {small.toLocaleString()} {unit}
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => runners.forEach((R) => R.run(need))}
            data-testid="by-run-big"
          >
            ▶ {need.toLocaleString()} {unit}
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < need}
          onClick={() => go(2)}
          data-testid="by-to-observe"
        >
          {ran < need ? `あと ${(need - ran).toLocaleString()} ${unit}で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    // 観察で条件を動かして、予測で聞いた条件と違う値を見ているか（答え合わせの見出しに、どの条件の答え合わせかを書く）
    const away = {
      cause: { moved: false, cond: "" },
      update: { moved: times !== 2, cond: "2回とも陽性" },
      order: { moved: chain, cond: "互いに影響しない検査" },
      target: { moved: Math.abs(sens - SENS) > 1e-9, cond: `感度 ${SENS}` },
      break: { moved: Math.abs(rep - m.repeat) > 1e-9, cond: `誤った陽性が2回目も続く確率 ${m.repeat}` },
    }[form];
    const theory = (() => {
      switch (form) {
        case "cause":
          return `不良品になる確率は ${FACT.map((f) => fmt(f.share * f.bad, 3)).join("＋")}＝${fmt(
            FACT.reduce((t, f) => t + f.share * f.bad, 0),
            3,
          )}。${FACT.map((f, i) => `${f.name} ${fmtP(postFact[i]!)}`).join("・")}`;
        case "update":
          return `1回目の事後確率 ${fmtP(updatePath(PRIOR, SENS, FP, [true])[1]!)} を事前確率にしてもう一度更新すると ${fmtP(upd2)}`;
        case "order":
          return `陽性→陰性 ${ordA.map((v) => fmtPath(v)).join("→")}、陰性→陽性 ${ordB.map((v) => fmtPath(v)).join("→")}`;
        case "target":
          return `${fmt(PRIOR * SENS, 3)}÷(${fmt(PRIOR * SENS, 3)}＋${fmt(1 - PRIOR, 2)}×偽陽性率)≧${TARGET} は 偽陽性率≦${fmt(PRIOR * SENS, 3)}÷${fmt(1 - PRIOR, 2)}≒${fmt(bound, 4)}`;
        case "break":
          return `誤った陽性が続きやすい（${m.repeat}）と ${fmtP(corr0)}。病気かどうかを決めたもとで2回が互いに影響しないなら ${fmtP(postTwoPos(m.prior, m.sens, m.fp))}`;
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
    let rows: { text: string; out: number }[] = [];
    const notes: string[] = [];
    let ctrl: ReactNode = null;
    let extra: ReactNode = null;
    const rate = (a: number, b: number) => (b > 0 ? fmtP(a / b) : "（まだない）");
    switch (form) {
      case "cause": {
        const defects = C.rec.reduce((t, x) => t + x[1]!, 0);
        tiles = FACT.map((f, i) =>
          tile(`by-got-${i + 1}`, `不良品のうち${f.name}`, rate(C.rec[i]![1]!, defects), fmtP(postFact[i]!)),
        );
        if (defects) rows = FACT.map((f, i) => bandLine(`不良品のうち${f.name}`, defects, postFact[i]!));
        notes.push(
          `数えるのは不良品だけで、調べた ${C.n.toLocaleString()} 個の ${fmt((defects / Math.max(1, C.n)) * 100, 1)}%（${defects.toLocaleString()} 個）`,
        );
        // 理論どおりでも、答えの工場がいちばん多く見えない頻度（ほかの2つのどちらかに並ぶか負ける。和で抑えた上限）
        const pB = FACT[best]!.share * FACT[best]!.bad;
        const others = FACT.map((f, i) => (i === best ? 0 : f.share * f.bad)).filter((v) => v > 0);
        const miss = Math.min(
          1,
          others.reduce((t, q) => t + notAheadProb(C.n, pB, q), 0),
        );
        notes.push(
          `理論どおりでも、不良品で${FACT[best]!.name}がいちばん多く見えないのは、いまの ${C.n.toLocaleString()} 個で最大で ${about(miss)}`,
        );
        break;
      }
      case "update": {
        const a = allPos(times);
        const th = updatePath(PRIOR, SENS, FP, Array<boolean>(times).fill(true))[times]!;
        const who = times === 1 ? "1 回陽性" : `${times} 回とも陽性`;
        tiles = [tile("by-got-1", `${who}の人のうち病気`, rate(a.ill, a.n), fmtP(th))];
        if (a.n) rows = [bandLine(`${who}の人のうち病気`, a.n, th)];
        notes.push(
          `数えるのは ${who}の人だけで、調べた ${H.n.toLocaleString()} 人の ${fmt((a.n / Math.max(1, H.n)) * 100, 1)}%（${a.n.toLocaleString()} 人）`,
        );
        if (times === 2 && a.n) {
          // 理論どおりでも、ほかの選び肢（0.28・0.99）の方に近く見える頻度（選び肢の真ん中で分ける）
          const lo = (UPD_CHOICES[0]! + UPD_CHOICES[1]!) / 2,
            hi = (UPD_CHOICES[1]! + UPD_CHOICES[2]!) / 2;
          const miss = binomCdf(a.n, th, Math.ceil(lo * a.n) - 1) + binomSf(a.n, th, Math.floor(hi * a.n) + 1);
          notes.push(
            `理論どおりでも、割合がほかの選び肢（約 ${UPD_CHOICES[0]}・約 ${UPD_CHOICES[2]}）の方に近く見えるのは、いまの ${a.n.toLocaleString()} 人で ${about(miss)}`,
          );
        }
        notes.push(
          `道すじ：${updatePath(PRIOR, SENS, FP, [true, true, true])
            .map((v) => fmtP(v))
            .join(" → ")}（はじめの有病率から、陽性1回ごと）`,
        );
        ctrl = choiceRow(["1 回", "2 回", "3 回"], times - 1, (i) => setTimes(i + 1), "陽性が続いた回数", "by-times");
        break;
      }
      case "order": {
        extra = (
          <section className={s.card}>
            {choiceRow(
              ["互いに影響しない検査", `E-01 の検査（誤った陽性が次も続く ${m.repeat}）`],
              chain ? 1 : 0,
              (i) => setChain(i === 1),
              "検査のつながり",
              "by-chain",
            )}
            <p className={s.muted} data-testid="by-paths">
              病気の確率の道すじ（{chain ? "E-01 の検査" : "互いに影響しない検査"}）：
              {pathLine([true, false], "by-path-a", chain)}
              {pathLine([false, true], "by-path-b", chain)}
              {chain && pathLine([true, true, false, false], "by-path-c", chain)}
              {chain && pathLine([true, false, true, false], "by-path-d", chain)}
              {pathLine(seq, "by-path-now", chain)}
            </p>
            {seqEditor}
          </section>
        );
        notes.push(
          chain
            ? "見る所：陽性2回・陰性2回の2本（同じ回数の陽性・陰性で、時系列だけが違う）の最後の値。照らしは互いに影響しない検査のまま"
            : "見る所：2本の道すじの途中の値と、最後の値。次に「E-01 の検査」に切り替えて、陽性・陰性を4回並べてみる",
        );
        notes.push(`陰性1回だけなら ${fmtPath(updatePath(PRIOR, SENS, FP, [false])[1]!)}`);
        break;
      }
      case "target": {
        const now = updatePath(PRIOR, sens, fp, [true])[1]!;
        extra = (
          <section className={s.card}>
            {fpChart(sens, fp)}
            <Keys
              items={[
                ["点", <>その偽陽性率で、1回陽性の人が病気である確率（濃い点：{TARGET} 以上）</>],
                ["点線", <>目標 {TARGET}</>],
              ]}
            />
            <p className={s.muted} data-testid="by-target-now">
              感度 {fmt(sens, 2)}・偽陽性率 {fmt(fp, 3)}：1回陽性の人が病気である確率 {fmtP(now)}
            </p>
            {slider("偽陽性率", fp, (v) => setFp(Math.round(v * 1000) / 1000), 0.001, 0.1, 0.001, "by-fp", fmt(fp, 3))}
            {slider("感度", sens, (v) => setSens(Math.round(v * 100) / 100), 0.5, 1, 0.05, "by-sens", fmt(sens, 2))}
          </section>
        );
        notes.push(
          `いまの感度 ${fmt(sens, 2)} で ${TARGET} に届く偽陽性率の上限：${fmt(fpBound(PRIOR, sens, TARGET), 4)}`,
        );
        notes.push(`感度を 1 にしても、偽陽性率 ${FP} のままでは ${fmtP(updatePath(PRIOR, 1, FP, [true])[1]!)}`);
        break;
      }
      case "break": {
        const t = twoPos(rep);
        const thI = postTwoPos(m.prior, m.sens, m.fp),
          thC = postTwoPos(m.prior, m.sens, m.fp, rep);
        tiles = [
          tile("by-got-1", "互いに影響しない検査：2回とも陽性の人のうち病気", rate(t.illI, t.nI), fmtP(thI)),
          tile(
            "by-got-2",
            `誤った陽性が2回目も続く確率 ${fmt(rep, 1)} の検査：2回とも陽性の人のうち病気`,
            rate(t.illC, t.nC),
            fmtP(thC),
          ),
        ];
        rows = [
          ...(t.nI ? [bandLine("互いに影響しない検査", t.nI, thI)] : []),
          ...(t.nC ? [bandLine("誤った陽性が続きやすい検査", t.nC, thC)] : []),
        ];
        notes.push(
          `2回とも陽性の病気でない人（誤った陽性）：互いに影響しない検査 ${t.fpI.toLocaleString()} 人、誤った陽性が続きやすい検査 ${t.fpC.toLocaleString()} 人。病気の人は同じ ${t.illI.toLocaleString()} 人`,
        );
        if (Math.abs(rep - m.fp) < 1e-9)
          notes.push(
            `誤った陽性が2回目も続く確率が偽陽性率と同じ ${m.fp} のときは、同じ人・同じ乱数なので、2つの検査の結果はちょうど同じになる`,
          );
        if (Math.abs(rep - m.sens) < 1e-9)
          notes.push(
            `誤った陽性が2回目も続く確率が感度と同じ ${m.sens} のときは、理論は1回陽性の ${fmtP(updatePath(m.prior, m.sens, m.fp, [true])[1]!)} と同じ値（起こした割合は数える人が違うので、ちょうど同じにはならない）`,
          );
        if (rep > m.sens + 1e-9)
          notes.push(`誤った陽性が2回目も続く確率が感度 ${m.sens} より大きいと、理論は1回陽性の値より小さい`);
        if (t.nC) {
          const lo = BREAK_CUTS[1];
          notes.push(
            thC < lo
              ? `理論どおりでも、続きやすい検査の割合が ${lo} 以上に見えるのは、いまの ${t.nC.toLocaleString()} 人で ${about(binomSf(t.nC, thC, Math.ceil(lo * t.nC)))}`
              : `誤った陽性が2回目も続く確率 ${fmt(rep, 1)} では、理論が ${lo} 以上`,
          );
        }
        notes.push("1回だけなら、どちらの検査も同じ");
        ctrl = slider(
          "誤った陽性が2回目も続く確率",
          rep,
          (v) => setRep(Math.round(v * 10) / 10),
          0.1,
          0.9,
          0.1,
          "by-rep",
          fmt(rep, 1),
        );
        break;
      }
    }
    const band =
      rows.length > 0 ? (
        <p className={s.muted} data-testid="by-band">
          理論どおりでも、起こすたびに揺れる。ふつうはこの範囲（二項分布から）。
          {rows.length > 1
            ? `${rows.length} 行は同じ記録（同じ人たち）から出しているので、どれかが外に出るのは、理論どおりでも最大で約 ${(
                anyOut(
                  rows.map((l) => l.out),
                  true,
                ) * 100
              ).toFixed(1)}%：`
            : "："}
          {rows.map((l) => (
            <span key={l.text} className={s.bandLine}>
              {l.text}
            </span>
          ))}
        </p>
      ) : null;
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
          <p className={s.muted} data-testid="by-note">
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
        case "cause":
          return [
            `不良品が出る道は3つ：${FACT.map((f) => `${f.name}で作って不良（${f.share}×${f.bad}＝${fmt(f.share * f.bad, 3)}）`).join("・")}。全部で ${fmt(
              FACT.reduce((t, x) => t + x.share * x.bad, 0),
              3,
            )}（全確率）`,
            `不良品を見つけたとき、その道ごとの重さの割合が、工場ごとの確率になる（ベイズの定理）：${FACT.map((f, i) => `${f.name} ${fmtP(postFact[i]!)}`).join("・")}`,
            (() => {
              // 工場の名前は値から引く（並びを替えても文が食い違わない）
              const most = FACT.reduce((a, f) => (f.share > a.share ? f : a)),
                worst = FACT.reduce((a, f) => (f.bad > a.bad ? f : a));
              return `いちばん作る${most.name}は、不良率が小さいので重さが小さい。不良率がいちばん高い${worst.name}は、作る量が少ないので重さが小さい。作る割合×不良率がいちばん大きい${FACT[best]!.name}が答え`;
            })(),
            "事前確率（作る割合）だけでも、尤度（不良率）だけでも決まらない。2つを掛けて比べる。不良率は足して 1 にならない（工場ごとの尤度で、確率の分け方ではない）",
            `題の問いへの答え：${FACT[best]!.name}（${fmtP(postFact[best]!)}）`,
          ];
        case "update":
          return [
            `1回陽性で、病気の確率は ${PRIOR} から ${fmtP(updatePath(PRIOR, SENS, FP, [true])[1]!)} になる（事後確率）`,
            `2回目は、この ${fmtP(updatePath(PRIOR, SENS, FP, [true])[1]!)} を事前確率にして、同じ感度 ${SENS}・偽陽性率 ${FP} でもう一度ベイズの定理を使う：${fmtP(upd2)}`,
            `2回とも陽性の確率から直接求めても同じ：${PRIOR}×${SENS}²÷(${PRIOR}×${SENS}²＋${fmt(1 - PRIOR, 2)}×${FP}²)＝${fmtP(upd2)}。病気かどうかを決めたもとで2回が互いに影響しないときに成り立つ`,
            `2倍（約 ${fmt(2 * updatePath(PRIOR, SENS, FP, [true])[1]!, 2)}）ではない。誤検出が2回続くのは ${fmt(FP * FP, 2)} だけだが、病気の人も2回陽性になるのは ${fmt(SENS * SENS, 2)} で、有病率も小さいので約 ${fmt(UPD_CHOICES[2]!, 2)} にもならない`,
            `題の問いへの答え：約 ${fmt(upd2, 2)}`,
          ];
        case "order":
          return [
            `陽性→陰性：${ordA.map((v) => fmtPath(v)).join(" → ")}。陰性→陽性：${ordB.map((v) => fmtPath(v)).join(" → ")}。途中は大きく違うのに、最後は同じ`,
            `2回とも見たあとの病気の確率は、${PRIOR}×（2回分の尤度の積）を全体で割った値。陽性と陰性の尤度の積は、順番によらない（${SENS}×${fmt(1 - SENS, 1)} と ${FP}×${fmt(1 - FP, 1)}）`,
            `陽性1回で、病気の人の割合と病気でない人の割合の比が ${fmt(SENS / FP, 2)} 倍になり、陰性1回で約 ${fmt((1 - SENS) / (1 - FP), 3)} 倍になる。掛け算なので順番によらない。合わせて 1 より大きいので、陰性1回は陽性1回を打ち消しきれず、最後は ${PRIOR} より高い ${fmtP(ordA[2]!)} に残る。陰性1回だけなら ${fmtPath(updatePath(PRIOR, SENS, FP, [false])[1]!)} で、陰性は病気の確率を大きく下げる`,
            "同じになるのは、どの回も同じ検査（感度・偽陽性率が回によらない）で、途中で病気かどうかが変わらず、病気の人どうしで見ても病気でない人どうしで見ても、前の検査結果が次の陽性になる確率を変えないとき。入れ替えてよいのは、同じ観測を読む順番",
            (() => {
              const c1 = chainPath(PRIOR, SENS, FP, m.repeat, [true, true, false, false]).at(-1)!,
                c2 = chainPath(PRIOR, SENS, FP, m.repeat, [true, false, true, false]).at(-1)!;
              return `前の結果が次に効く検査（E-01 の検査：病気でない人の誤った陽性が次も ${m.repeat} で続く）では、どの時点で陽性だったかも証拠になる。陽性2回・陰性2回でも、陽性→陽性→陰性→陰性なら ${fmtP(c1)}、陽性→陰性→陽性→陰性なら ${fmtP(c2)}。続けて出た陽性は「誤った陽性が続いた」とも読めるが、間をあけて出た陽性は病気の人らしい。1回目と2回目で違う検査・かかったばかりで1回目は陰性になりやすい・途中で治る、でも順番で変わりうる`;
            })(),
            "題の問いへの答え：同じ",
          ];
        case "target":
          return [
            `1回陽性の人が病気である確率は ${PRIOR}×${SENS}÷(${PRIOR}×${SENS}＋${fmt(1 - PRIOR, 2)}×偽陽性率)＝${fmt(PRIOR * SENS, 3)}÷(${fmt(PRIOR * SENS, 3)}＋${fmt(1 - PRIOR, 2)}×偽陽性率)`,
            `${TARGET} 以上は ${fmt(PRIOR * SENS, 3)}≧${fmt(1 - PRIOR, 2)}×偽陽性率、偽陽性率≦${fmt(PRIOR * SENS, 3)}÷${fmt(1 - PRIOR, 2)}≒${fmt(bound, 4)}。今の ${FP} では ${fmtP(updatePath(PRIOR, SENS, FP, [true])[1]!)}`,
            `病気でない人が ${fmt(1 - PRIOR, 2)} と多いので、偽陽性率が少しでも大きいと、陽性の人の多くが病気でない人になる`,
            `感度は ${SENS} から 1 まで ${fmt(1 / SENS, 2)} 倍にしか上げられず、上げても ${fmtP(updatePath(PRIOR, 1, FP, [true])[1]!)} にとどまる。偽陽性率は ${FP} から ${fmt(bound, 4)} まで約 ${Math.round(FP / bound)} 分の 1 に下げられる。陽性のうち誤りが多くなる形は、仮説検定の実験室の C-01「10 台中 1 台がずれているとき、棄却されたうち本当はずれていなかった割合は？」と同じ考え方`,
            `題の問いへの答え：約 ${fmt(bound, 3)}`,
          ];
        case "break":
          return [
            `互いに影響しない検査なら、2回とも陽性で ${fmtP(postTwoPos(m.prior, m.sens, m.fp))} まで上がる（病気でない人が2回とも陽性になるのは ${m.fp}²＝${fmt(m.fp * m.fp, 3)} だけ）`,
            `誤った陽性が2回目も続く確率が ${m.repeat} だと、病気でない人が2回とも陽性になるのは ${m.fp}×${m.repeat}＝${fmt(m.fp * m.repeat, 3)} に増える。2回とも陽性の人のうち病気は ${fmtP(corr0)} にしかならない`,
            "崩れているのは「病気かどうかを決めたもとで、2回の結果が互いに影響しない」という条件。1回ごとの偽陽性率は同じでも、2回目は新しい証拠にほとんどならない。2回の結果を別々の証拠として数えると、病気の確率を大きく見積もりすぎる",
            `誤った陽性が2回目も続く確率が ${m.fp}（偽陽性率と同じ）なら差は出ず、${m.sens}（感度と同じ）なら2回目は病気の人と病気でない人で同じ確率で陽性になるので何も教えない。それより大きいと1回陽性より下がる。1回だけなら差は出ない`,
            `題の問いへの答え：${breakChoice(corr0)}（${fmtP(corr0)}）`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="by-reason">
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
export function BayesEntry(props: {
  def: BayesDef;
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
          it.open && ((BAYES_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? {
                id: it.open,
                key: short(it.id),
                form: (cxOf(it.open)
                  ? "break"
                  : it.open === "order"
                    ? "paths"
                    : it.open === "target"
                      ? "plan"
                      : "prob") as keyof typeof FORM_NAMES,
                title: it.title,
              }
            : { id: it.id, key: short(it.id), form: "prob" as const, title: it.title, draft: true },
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
  const form: BayesForm | "break" = cx
    ? "break"
    : (BAYES_FORMS as readonly string[]).includes(pick)
      ? (pick as BayesForm)
      : "cause";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <BayesQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
