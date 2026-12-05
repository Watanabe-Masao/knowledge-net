// 事象と確率の実験室（model: prob。stats2-course の issue 680。渡辺さん 2026-12-04 の依頼）。起き方は「取る」：
// さいころ・袋・天気を種つき乱数で起こし、数えた割合を、主張の式（engine の events.ts）で出した理論の値と比べる。
// 照らしは予測で聞いた条件の理論の値で決める（観察で条件を動かしても変えない。docs/rollout.md 6）。
// 取った割合には、理論どおりでも取るたびに揺れる範囲（二項分布）と、外に出る頻度を添える（⑦ 2）。
// 問いの形：pair（2つのさいころの和）・union（偶数か4以上）・atleast（少なくとも1回の6）・cond（傘の人を見たら雨）・
//   indep（偶数と分かったときの奇数）・urn（戻さずに取る2回目）・break:<反例>（雨が続きやすい）。
// 数える語は問いごとに1つ：さいころは「回」、少なくとも1回は「組」（1組＝n 回振る）、傘は「日」、袋は「袋」（1袋＝5個を全部取り出す）、反例は「組」（1組＝n 日）。
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  anyOut,
  atLeastOnce,
  binomCdf,
  dieEvents,
  markovAtLeastOnce,
  markovDays,
  markovDry,
  pairSumWays,
  posterior,
  rollDie,
  urnKthRed,
  urnOrder,
  urnSecondRedGiven,
} from "@math-lab/engine";
import { FoundContext, LabShell } from "./labParts";
import { about } from "./QuestionParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { bandLine, fmt, frac, pct1, sup, useRuns, VerdictHead } from "./probParts";
import { PLAN_FORMS, PlanQ, type PlanForm } from "./ExperimentProbPlan";

export type ProbTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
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
type ProbBreak = {
  id: string;
  name: string;
  breaks: string;
  /** streak：どの日も起きる確率 pi のまま、前の日に起きたら次も stay。崩すのは各回の独立だけ */
  mechanism: { kind: "streak"; pi: number; stay: number };
  concept?: string;
  text: string;
  story?: string;
};
export type ProbDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "prob";
  themes: ProbTheme[];
  counterexamples?: ProbBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type ProbForm = "pair" | "union" | "atleast" | "cond" | "indep" | "urn";
export const PROB_FORMS: readonly ProbForm[] = ["pair", "union", "atleast", "cond", "indep", "urn"];

/** 問いごとの場面（予測で聞く条件） */
const even = (x: number) => x % 2 === 0;
const B_UNION = [
  { id: "ge4", name: "4以上", f: (x: number) => x >= 4 },
  { id: "le3", name: "3以下", f: (x: number) => x <= 3 },
  { id: "six", name: "6だけ", f: (x: number) => x === 6 },
  { id: "one", name: "1だけ", f: (x: number) => x === 1 },
] as const;
const B_INDEP = [
  { id: "odd", name: "奇数", f: (x: number) => x % 2 === 1 },
  { id: "le4", name: "4以下", f: (x: number) => x <= 4 },
  { id: "ge3", name: "3以上", f: (x: number) => x >= 3 },
  { id: "six", name: "6だけ", f: (x: number) => x === 6 },
] as const;
const ASK_N = 4; // atleast：4 回で聞く
const N_MAX = 12; // atleast：1組で振る回数の上限（1組は 12 回振り、初めて 6 が出た回を記録する）
const RAIN = 0.3, // cond：雨の日の割合（予測で聞く条件）
  UMB_RAIN = 0.9, // 雨の日に傘
  UMB_DRY = 0.2; // 晴れの日に傘
/** cond の「なぜ」で比べる雨の少ない町（③ 実験条件）。100 日の日数は RAIN・UMB_* から出す（stats2-course の issue 698） */
const RAIN_LOW = 0.1;
const dRain = Math.round(100 * RAIN),
  dRU = Math.round(100 * RAIN * UMB_RAIN),
  dDU = Math.round(100 * (1 - RAIN) * UMB_DRY);
const RED = 2,
  BLUE = 3,
  ASK_K = 2; // urn：赤2・青3、2回目で聞く
const DAYS_MAX = 10; // break：1組の日数の上限
const ASK_DAYS = 4;

type QProps = { def: ProbDef; item?: CatalogItem; seed?: number; onBack?: () => void };

export function ProbQ({ def, item, seed, onBack, form, cx }: QProps & { form: ProbForm | "break"; cx?: ProbBreak }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  // 観察で動かす条件（予測で聞いた条件は定数。照らしはそちらで決める）
  const [bU, setBU] = useState(0); // union：B の選び方
  const [bI, setBI] = useState(0); // indep：B の選び方
  const [nA, setNA] = useState(ASK_N); // atleast：1組で振る回数
  const [rain, setRain] = useState(RAIN); // cond：雨の日の割合
  const [k, setK] = useState(ASK_K); // urn：何回目か
  const [days, setDays] = useState(ASK_DAYS); // break：1組の日数
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const pi = cx?.mechanism.pi ?? 0.3,
    stay = cx?.mechanism.stay ?? 0.6;
  const rainRef = useRef(rain);
  rainRef.current = rain;

  // ---- 起こす（問いの形ごとに1つか2つ） ----
  const P = useRuns(
    seed0,
    () => new Array<number>(13).fill(0),
    (r, rec) => {
      rec[rollDie(r) + rollDie(r)]! += 1;
    },
  );
  const F = useRuns(
    seed0,
    () => new Array<number>(7).fill(0),
    (r, rec) => {
      rec[rollDie(r)]! += 1;
    },
  );
  // atleast：1組で 12 回振り、初めて 6 が出た回（出なければ 13）。n 回で少なくとも1回＝初めての 6 が n 回目までに出た組
  const A = useRuns(
    seed0,
    () => new Array<number>(N_MAX + 2).fill(0),
    (r, rec) => {
      let first = N_MAX + 1;
      for (let i = 1; i <= N_MAX; i++)
        if (rollDie(r) === 6) {
          first = i;
          break;
        }
      rec[first]! += 1;
    },
  );
  // cond：1日ずつ、雨か・傘か（雨傘・雨のみ・晴傘・晴のみ）
  const C = useRuns(
    seed0,
    () => ({ ru: 0, rn: 0, du: 0, dn: 0 }),
    (r, rec) => {
      const wet = r.next() < rainRef.current;
      const umb = r.next() < (wet ? UMB_RAIN : UMB_DRY);
      if (wet) {
        if (umb) rec.ru++;
        else rec.rn++;
      } else if (umb) rec.du++;
      else rec.dn++;
    },
  );
  // urn：1袋ずつ全部を戻さずに取る。何回目に赤が出たかと、1回目で分けた2回目
  const U = useRuns(
    seed0,
    () => ({ kth: [0, 0, 0, 0, 0], fr: 0, frSr: 0, fb: 0, fbSr: 0 }),
    (r, rec) => {
      const o = urnOrder(r, RED, BLUE);
      o.forEach((x, j) => (rec.kth[j]! += x ? 1 : 0));
      if (o[0]) {
        rec.fr++;
        if (o[1]) rec.frSr++;
      } else {
        rec.fb++;
        if (o[1]) rec.fbSr++;
      }
    },
  );
  // break：1組 10 日。初めて雨の日（降らなければ 11）。独立の場合と、雨が続きやすい場合を別々の乱数で
  const firstOf = (d: boolean[]) => {
    const i = d.indexOf(true);
    return i < 0 ? DAYS_MAX + 1 : i + 1;
  };
  const DI = useRuns(
    seed0 + 1,
    () => new Array<number>(DAYS_MAX + 2).fill(0),
    (r, rec) => {
      const d: boolean[] = [];
      for (let i = 0; i < DAYS_MAX; i++) d.push(r.next() < pi);
      rec[firstOf(d)]! += 1;
    },
  );
  const DS = useRuns(
    seed0 + 2,
    () => new Array<number>(DAYS_MAX + 2).fill(0),
    (r, rec) => {
      rec[firstOf(markovDays(r, DAYS_MAX, pi, stay))]! += 1;
    },
  );
  const runners = { pair: [P], union: [F], indep: [F], atleast: [A], cond: [C], urn: [U], break: [DI, DS] }[form];
  const ran = Math.min(...runners.map((R) => R.n));

  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setBU(0);
      setBI(0);
      setNA(ASK_N);
      setRain(RAIN);
      rainRef.current = RAIN;
      setK(ASK_K);
      setDays(ASK_DAYS);
      [P, F, A, C, U, DI, DS].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種（観察の中で条件を動かすときは同じ種のまま）
      setGuess(undefined); // 予測を未選択に戻す
    }
    // 観察へ進んだら、起こし途中のコマ送りを止める（触っていない間に数を変えない。画面の原則 1）
    if (i >= 2) [P, F, A, C, U, DI, DS].forEach((R) => R.halt());
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  // ---- 理論の値（主張の式から） ----
  const ways = pairSumWays();
  const pUnion = (j: number) => dieEvents(even, B_UNION[j]!.f);
  const pIndep = (j: number) => dieEvents(even, B_INDEP[j]!.f);
  const post = (pr: number) => posterior(pr, UMB_RAIN, UMB_DRY);
  const indepAt = (n: number) => atLeastOnce(pi, n);
  const streakAt = (n: number) => markovAtLeastOnce(pi, stay, n);

  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "pair": {
        const cs = ["同じ", "3倍", "6倍"];
        const r = ways[7]! / ways[12]!;
        return {
          ask: "2つのさいころを振って、出た目を足す。和が 7 になるのは、和が 12 になるのの何倍出やすい？（和は 2〜12 の 11 通り）",
          choices: cs,
          answer: cs.find((c) => parseFloat(c) === r) ?? cs[0]!,
        };
      }
      case "union": {
        const cs = ["2/3", "1", "5/6"];
        return {
          ask: "さいころを1回振る。A＝偶数が出る、B＝4以上が出る。A か B のどちらか（両方でもよい）が起きる確率は？",
          choices: cs,
          answer: frac(pUnion(0).pAorB),
        };
      }
      case "atleast": {
        const v = atLeastOnce(1 / 6, ASK_N);
        const cs = [`約 ${fmt(ASK_N / 6)}`, `約 ${fmt(v)}`, `約 ${fmt(1 - v)}`];
        return {
          ask: `さいころを ${ASK_N} 回振る（1回ごとの結果は互いに影響しない）。${ASK_N} 回のうち少なくとも1回 6 が出る確率は？`,
          choices: cs,
          answer: cs[1]!,
        };
      }
      case "cond": {
        const v = post(RAIN);
        const cs = [fmt(UMB_RAIN, 1), `約 ${fmt(v)}`, `約 ${fmt(RAIN, 1)}`];
        return {
          ask: `ある町で、雨の日は ${RAIN * 100}%。雨の日は ${UMB_RAIN * 100}% の人が傘を持ち、晴れの日も ${UMB_DRY * 100}% の人が傘を持つ。ある日、傘を持った人を見かけた（1日に1人だけ見かけるとする）。その日が雨である確率は？`,
          choices: cs,
          answer: cs[1]!,
        };
      }
      case "indep": {
        const cs = ["0 になる", "1/2 のまま", "1/2 より大きくなる"];
        const e = pIndep(0);
        const given = e.pAB / e.pA;
        return {
          ask: "さいころを1回振る。奇数が出る確率は 1/2。出た目が偶数だと分かったとき、奇数が出た確率は？",
          choices: cs,
          answer: given === 0 ? cs[0]! : Math.abs(given - e.pB) < 1e-12 ? cs[1]! : cs[2]!,
        };
      }
      case "urn": {
        const cs = ["1/4", "2/5", "1/2"];
        return {
          ask: `赤玉 ${RED} 個・青玉 ${BLUE} 個の袋から、1個ずつ戻さずに取る（毎回、残っている玉のどれも同じ確率で取る）。1回目の色は見ないで、${ASK_K} 回目に取った玉が赤である確率は？`,
          choices: cs,
          answer: frac(urnKthRed(RED, BLUE, ASK_K)),
        };
      }
      case "break": {
        const v = indepAt(ASK_DAYS);
        const cs = [`${fmt(v)} より大きい`, `約 ${fmt(v)}`, `${fmt(v)} より小さい`];
        const w = streakAt(ASK_DAYS);
        return {
          ask: `どの日も雨の確率は ${pi * 100}%。毎日が互いに影響しないなら、${ASK_DAYS}日のうち少なくとも1日雨の確率は 1−${fmt(1 - pi, 1)}⁴≒${fmt(v)}。では、雨の日の次の日は雨になりやすい町（どの日も雨の確率は ${pi * 100}% のまま）では？`,
          choices: cs,
          answer: w < v - 0.02 ? cs[2]! : w > v + 0.02 ? cs[0]! : cs[1]!,
        };
      }
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);

  // ---- 実験の段：いま見えている結果（短い要約）と、起こすボタン ----
  const unitWord = { pair: "回", union: "回", indep: "回", atleast: "組", cond: "日", urn: "袋", break: "組" }[form];
  const need = { pair: 360, union: 600, indep: 600, atleast: 1000, cond: 1000, urn: 1000, break: 1000 }[form];
  const big = { pair: 3600, union: 600, indep: 600, atleast: 1000, cond: 1000, urn: 1000, break: 1000 }[form];
  const small = { pair: 36, union: 60, indep: 60, atleast: 100, cond: 100, urn: 100, break: 100 }[form];

  /** 2つのさいころの和：実験の割合の棒と、理論（組の数÷36）の線 */
  const pairChart = (withTheory: boolean) => {
    const W = 320,
      H = 120,
      L = 8,
      B = 96;
    // 縦の上限は 0.2 と起こした割合の最大の大きい方。黙って切らない（docs/rollout.md 6）
    const top = Math.max(0.2, ...Array.from({ length: 11 }, (_, i) => (P.n ? P.rec[i + 2]! / P.n : 0)));
    const bw = (W - 2 * L) / 11;
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.svg}
        role="img"
        aria-label={withTheory ? "和ごとの割合（棒）と理論（線）" : "和ごとの割合（棒）"}
        data-testid="pb-pair-chart"
      >
        <line x1={L} x2={W - L} y1={B} y2={B} className={s.base} />
        {Array.from({ length: 11 }, (_, i) => {
          const sum = i + 2;
          const got = P.n ? P.rec[sum]! / P.n : 0,
            th = ways[sum]! / 36;
          const x = L + i * bw;
          const h = (v: number) => (Math.min(v, top) / top) * (B - 8);
          return (
            <g key={sum} data-testid={`pb-sum-${sum}`} data-got={got} data-theory={th}>
              <rect
                x={x + 3}
                y={B - h(got)}
                width={bw - 6}
                height={h(got)}
                className={sum === 7 || sum === 12 ? s.pbBarOn : s.pbBar}
              />
              {withTheory && (
                <line
                  x1={x + 1}
                  x2={x + bw - 1}
                  y1={B - h(th)}
                  y2={B - h(th)}
                  className={s.pbTheory}
                  data-testid={`pb-th-${sum}`}
                />
              )}
              <text x={x + bw / 2} y={H - 8} textAnchor="middle" className={s.tick}>
                {sum}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const choiceRow = (
    names: readonly { name: string }[],
    v: number,
    set: (i: number) => void,
    label: string,
    testid: string,
  ) => (
    <div className={s.choice} role="radiogroup" aria-label={label} data-testid={testid}>
      {names.map((b, i) => (
        <button
          key={b.name}
          type="button"
          role="radio"
          aria-checked={v === i}
          onClick={() => {
            haptic();
            set(i);
          }}
        >
          {b.name}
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
    show = fmt(v, 2),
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
  const setRainRedo = (v: number) => {
    const x = Math.round(v * 10) / 10;
    setRain(x);
    rainRef.current = x;
    C.redo(C.n); // 雨の日の割合を変えたら、同じ日数を同じ種から起こし直す
  };
  const ctrl = (() => {
    switch (form) {
      case "union":
        return (
          <>
            <p className={s.h}>B を選ぶ（A は偶数のまま）</p>
            {choiceRow(B_UNION, bU, setBU, "B の選び方", "pb-b")}
          </>
        );
      case "indep":
        return (
          <>
            <p className={s.h}>B を選ぶ（A は偶数のまま）</p>
            {choiceRow(B_INDEP, bI, setBI, "B の選び方", "pb-b")}
          </>
        );
      case "atleast":
        return slider("最初の何回までを見るか n", nA, (v) => setNA(Math.round(v)), 1, N_MAX, 1, "pb-n", `${nA} 回`);
      case "cond":
        return slider("雨の日の割合", rain, setRainRedo, 0.1, 0.9, 0.1, "pb-rain", fmt(rain, 1));
      case "urn":
        return slider("何回目か k", k, (v) => setK(Math.round(v)), 1, RED + BLUE, 1, "pb-k", `${k} 回目`);
      case "break":
        return slider(
          "最初の何日までを見るか n",
          days,
          (v) => setDays(Math.round(v)),
          1,
          DAYS_MAX,
          1,
          "pb-days",
          `${days} 日`,
        );
      default:
        return null;
    }
  })();

  // いまの条件の、実験の割合と理論（観察で使う。実験の段では要約だけ）
  const rate = (hit: number, of: number) => (of > 0 ? hit / of : undefined);
  const show = (v: number | undefined, d = 3) => (v === undefined ? "—" : fmt(v, d));
  const faceCount = (f: (x: number) => boolean) => [1, 2, 3, 4, 5, 6].filter(f).reduce((t, x) => t + F.rec[x]!, 0);
  const firstBy = (rec: number[], n: number) => rec.slice(1, n + 1).reduce((t, v) => t + v, 0);

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="pb-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="pb-pred">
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
        data-testid="pb-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1) {
    const what = (() => {
      switch (form) {
        case "pair":
          return (
            <>
              {pairChart(false)}
              <p className={s.muted}>棒：和ごとに、出た回数の割合</p>
            </>
          );
        case "union": {
          const hit = faceCount((x) => even(x) || B_UNION[0]!.f(x));
          return <p className={s.muted}>偶数か4以上が出た：{hit.toLocaleString()} 回</p>;
        }
        case "indep": {
          return (
            <p className={s.muted}>
              出た目の回数：{[1, 2, 3, 4, 5, 6].map((x) => `${x}が ${F.rec[x]!.toLocaleString()}`).join("・")}
            </p>
          );
        }
        case "atleast":
          return (
            <p className={s.muted}>
              {ASK_N} 回のうちに 6 が出た組：{firstBy(A.rec, ASK_N).toLocaleString()} 組
            </p>
          );
        case "cond":
          return (
            <p className={s.muted}>
              雨の日の割合 {fmt(rain, 1)} で起こした。傘の人を見かけた日：{(C.rec.ru + C.rec.du).toLocaleString()}{" "}
              日（そのうち雨：
              {C.rec.ru.toLocaleString()} 日）
            </p>
          );
        case "urn":
          return (
            <p className={s.muted}>
              {ASK_K} 回目が赤だった袋：{U.rec.kth[ASK_K - 1]!.toLocaleString()} 袋
            </p>
          );
        case "break":
          return (
            <p className={s.muted}>
              {ASK_DAYS}日のうちに雨が降った組：
              <span className={s.bandLine}>
                毎日が互いに影響しない町 {firstBy(DI.rec, ASK_DAYS).toLocaleString()} 組
              </span>
              <span className={s.bandLine}>雨が続きやすい町 {firstBy(DS.rec, ASK_DAYS).toLocaleString()} 組</span>
            </p>
          );
      }
    })();
    const unitLong = {
      pair: "回（2つを1回振る）",
      union: "回",
      indep: "回",
      atleast: `組（1組＝6 が出るまで、${N_MAX} 回まで振る）`,
      cond: "日",
      urn: "袋（1袋＝5個を全部取り出す）",
      break: `組（1組＝${DAYS_MAX}日続けて見る。2つの町を同じ組数ずつ）`,
    }[form];
    body = (
      <section className={s.card}>
        <p className={s.h}>
          起こした数
          <span data-testid="pb-count" style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} {unitLong}
          </span>
        </p>
        {what}
      </section>
    );
    const runAll = (c: number) => runners.forEach((R) => R.run(c));
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runAll(small)} data-testid="pb-run-small">
            {small} {unitWord}
          </button>
          <button type="button" className={s.primary} onClick={() => runAll(big)} data-testid="pb-run-big">
            ▶ {big.toLocaleString()} {unitWord}
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < need}
          onClick={() => go(2)}
          data-testid="pb-to-observe"
        >
          {ran < need ? `あと ${(need - ran).toLocaleString()} ${unitWord}で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    // 観察で条件を動かして、予測で聞いた条件と違う値を見ているか（答え合わせの見出しに、どの条件の答え合わせかを書く）
    const away = {
      pair: { moved: false, cond: "" },
      union: { moved: bU !== 0, cond: `B＝${B_UNION[0]!.name}` },
      indep: { moved: bI !== 0, cond: `B＝${B_INDEP[0]!.name}` },
      atleast: { moved: nA !== ASK_N, cond: `${ASK_N} 回` },
      cond: { moved: Math.abs(rain - RAIN) > 1e-9, cond: `雨の日の割合 ${RAIN}` },
      urn: { moved: k !== ASK_K, cond: `${ASK_K} 回目` },
      break: { moved: days !== ASK_DAYS, cond: `${ASK_DAYS} 日` },
    }[form];
    const theory = (() => {
      switch (form) {
        case "pair":
          return `和 7 は ${ways[7]} 組で ${ways[7]}/36、和 12 は ${ways[12]} 組で 1/36。7 は 12 の ${ways[7]! / ways[12]!} 倍`;
        case "union": {
          const e = pUnion(0);
          return `${frac(e.pA)}＋${frac(e.pB)}−${frac(e.pAB)}（重なりの 4・6）＝${frac(e.pAorB)}`;
        }
        case "atleast":
          return `1−(5/6)⁴＝671/1296≒${fmt(atLeastOnce(1 / 6, ASK_N), 3)}`;
        case "cond":
          return `傘の人を見かけた日は 雨で傘 ${fmt(RAIN * UMB_RAIN)}＋晴れで傘 ${fmt((1 - RAIN) * UMB_DRY)}＝${fmt(RAIN * UMB_RAIN + (1 - RAIN) * UMB_DRY)}。そのうち雨は ${fmt(RAIN * UMB_RAIN)}÷${fmt(RAIN * UMB_RAIN + (1 - RAIN) * UMB_DRY)}≒${fmt(post(RAIN), 3)}`;
        case "indep":
          return "偶数と奇数は同時に起きないので、偶数と分かれば奇数の確率は 0";
        case "urn":
          return `${RED}/${RED + BLUE}×1/4＋${BLUE}/${RED + BLUE}×2/4＝${frac(urnKthRed(RED, BLUE, ASK_K))}（1回目と同じ）`;
        case "break":
          return `雨が続きやすいと約 ${fmt(streakAt(ASK_DAYS), 3)}、互いに影響しないなら約 ${fmt(indepAt(ASK_DAYS), 3)}`;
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
    let together = true;
    let note = "";
    let extra: ReactNode = null;
    switch (form) {
      case "pair": {
        const r7 = rate(P.rec[7]!, P.n),
          r12 = rate(P.rec[12]!, P.n);
        tiles = [
          tile("pb-got-1", "和 7 の割合", show(r7), `${ways[7]}/36≒${fmt(ways[7]! / 36, 3)}`),
          tile("pb-got-2", "和 12 の割合", show(r12), `1/36≒${fmt(1 / 36, 3)}`),
        ];
        rows = [bandLine("和 7 の割合", P.n, ways[7]! / 36), bandLine("和 12 の割合", P.n, 1 / 36)];
        extra = pairChart(true);
        note = `棒：起こした割合、横の線：理論（組の数÷36）。起こした回数どうしの比は ${
          P.rec[12]! > 0 ? `約 ${fmt(P.rec[7]! / P.rec[12]!, 1)} 倍` : "まだ出せない（12 が出ていない）"
        }。12 の回数が少ないので比は大きく揺れる。照らしは理論（組の数）で決め、割合はふつうの揺れの範囲に入るかで見る`;
        break;
      }
      case "union": {
        const B = B_UNION[bU]!;
        const e = pUnion(bU);
        const hit = faceCount((x) => even(x) || B.f(x));
        tiles = [
          tile("pb-got-1", `偶数 または ${B.name}`, show(rate(hit, F.n)), `${frac(e.pAorB)}≒${fmt(e.pAorB, 3)}`),
          tile(
            "pb-got-2",
            `重なり（偶数 かつ ${B.name}）`,
            show(
              rate(
                faceCount((x) => even(x) && B.f(x)),
                F.n,
              ),
            ),
            e.pAB === 0 ? "0（重ならない）" : `${frac(e.pAB)}≒${fmt(e.pAB, 3)}`,
          ),
        ];
        rows = [bandLine(`偶数 または ${B.name}`, F.n, e.pAorB), bandLine(`偶数 かつ ${B.name}`, F.n, e.pAB)];
        note = `いまの B（${B.name}）では ${frac(e.pA)}＋${frac(e.pB)}−${frac(e.pAB)}＝${frac(e.addition)}${e.exclusive ? "。重ならないので引く分は 0（排反）" : ""}`;
        break;
      }
      case "atleast": {
        const hit = firstBy(A.rec, nA);
        const th = atLeastOnce(1 / 6, nA);
        tiles = [
          tile("pb-got-1", `最初の ${nA} 回で少なくとも1回 6`, show(rate(hit, A.n)), `1−(5/6)${sup(nA)}≒${fmt(th, 3)}`),
        ];
        rows = [bandLine(`最初の ${nA} 回で少なくとも1回`, A.n, th)];
        note = `1/6 を ${nA} 回足すと ${frac(nA / 6)}${nA / 6 > 1 ? "（1 を超えるので確率ではない）" : `≒${fmt(nA / 6, 3)}`}。`;
        if (nA === ASK_N) {
          // 選び肢の「約 v」と「約 1−v」のあいだで分ける（stats2-course の issue 698）
          const cut = (th + (1 - th)) / 2;
          const look = binomCdf(A.n, th, Math.floor(cut * A.n));
          note += `理論どおりでも、いまの ${A.n.toLocaleString()} 組では、割合が ${cut.toFixed(2)} 以下（約 ${fmt(1 - th)} の側）に見えることが ${about(look)} ある`;
        }
        break;
      }
      case "cond": {
        const umb = C.rec.ru + C.rec.du,
          wet = C.rec.ru + C.rec.rn;
        const th = post(rain);
        tiles = [
          tile(
            "pb-got-1",
            `傘の人を見かけた日のうち雨（雨 ${fmt(rain, 1)} のとき）`,
            umb ? show(rate(C.rec.ru, umb)) : "（まだない）",
            fmt(th, 3),
          ),
          tile(
            "pb-got-2",
            "雨の日のうち傘",
            wet ? show(rate(C.rec.ru, wet)) : "（雨の日がまだない）",
            fmt(UMB_RAIN, 2),
          ),
        ];
        rows = [
          ...(umb ? [bandLine("傘の人を見かけた日のうち雨", umb, th)] : []),
          ...(wet ? [bandLine("雨の日のうち傘", wet, UMB_RAIN)] : []),
        ];
        extra = (
          <table className={s.cmpTable} data-testid="pb-table">
            <thead>
              <tr>
                <th>{C.n.toLocaleString()} 日</th>
                <th>傘の人</th>
                <th>傘なし</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>雨</td>
                <td>{C.rec.ru.toLocaleString()}</td>
                <td>{C.rec.rn.toLocaleString()}</td>
              </tr>
              <tr>
                <td>晴れ</td>
                <td>{C.rec.du.toLocaleString()}</td>
                <td>{C.rec.dn.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>
        );
        note = `「傘の人を見かけた日のうち雨」は傘の人の列で割り、「雨の日のうち傘」は雨の行で割る。分母が違うので値が違う。雨の日の割合を動かすと、同じ日数を起こし直す（照らしは雨 ${fmt(RAIN, 1)} のまま）`;
        break;
      }
      case "indep": {
        const B = B_INDEP[bI]!;
        const e = pIndep(bI);
        const a = faceCount(even);
        const given = e.pAB / e.pA;
        tiles = [
          tile(
            "pb-got-1",
            `${B.name}（全部の回のうち）`,
            show(rate(faceCount(B.f), F.n)),
            `${frac(e.pB)}≒${fmt(e.pB, 3)}`,
          ),
          tile(
            "pb-got-2",
            `${B.name}（偶数と分かった回のうち）`,
            show(
              rate(
                faceCount((x) => even(x) && B.f(x)),
                a,
              ),
            ),
            `${frac(given)}${given === 0 ? "" : `≒${fmt(given, 3)}`}`,
          ),
        ];
        rows = [
          bandLine(`全部の回のうち${B.name}`, F.n, e.pB),
          ...(a ? [bandLine(`偶数のうち${B.name}`, a, given)] : []),
        ];
        note = e.independent
          ? `偶数と分かっても ${B.name} の確率は ${frac(e.pB)} のまま。知っても変わらないとき、2つは独立という（P(A∩B)＝${frac(e.pAB)}＝P(A)P(B)）。起こした割合は少しずれるが、ずれはふつうの揺れの範囲`
          : e.exclusive
            ? `偶数と分かると ${B.name} は起きない。重ならない（排反）ので、知ると確率が 0 に変わり、独立ではない`
            : `偶数と分かると ${B.name} の確率は ${frac(e.pB)} から ${frac(given)} に変わる。独立ではない（重なってはいる）`;
        break;
      }
      case "urn": {
        const th = urnKthRed(RED, BLUE, k);
        // 1回目で分けた2回目は、残りの玉の数で書く（2/4 を 1/2 に約分すると、予測の誤った選び肢と同じ字に見える）
        const left = RED + BLUE - 1;
        tiles = [
          tile("pb-got-1", `${k} 回目が赤`, show(rate(U.rec.kth[k - 1]!, U.n)), `${frac(th)}＝${fmt(th, 2)}`),
          tile(
            "pb-got-2",
            "1回目が赤だった袋の、2回目が赤",
            U.rec.fr ? show(rate(U.rec.frSr, U.rec.fr)) : "—",
            `${RED - 1}/${left}`,
          ),
          tile(
            "pb-got-3",
            "1回目が青だった袋の、2回目が赤",
            U.rec.fb ? show(rate(U.rec.fbSr, U.rec.fb)) : "—",
            `${RED}/${left}`,
          ),
        ];
        rows = [
          bandLine(`${k} 回目が赤`, U.n, th),
          ...(U.rec.fr ? [bandLine("1回目が赤の袋の2回目", U.rec.fr, urnSecondRedGiven(RED, BLUE, true))] : []),
          ...(U.rec.fb ? [bandLine("1回目が青の袋の2回目", U.rec.fb, urnSecondRedGiven(RED, BLUE, false))] : []),
        ];
        note = `どの回が赤かの割合（理論はどれも ${frac(urnKthRed(RED, BLUE, 1))}）：\n${U.rec.kth.map((v, j) => `${j + 1} 回目 ${show(rate(v, U.n))}`).join("\n")}`;
        break;
      }
      case "break": {
        const a = firstBy(DI.rec, days),
          b = firstBy(DS.rec, days);
        tiles = [
          tile(
            "pb-got-1",
            `互いに影響しない町：最初の ${days}日で少なくとも1日雨`,
            show(rate(a, DI.n)),
            fmt(indepAt(days), 3),
          ),
          tile(
            "pb-got-2",
            `${cx?.name ?? "雨が続きやすい"}町：最初の ${days}日で少なくとも1日雨`,
            show(rate(b, DS.n)),
            fmt(streakAt(days), 3),
          ),
        ];
        rows = [
          bandLine("互いに影響しない町", DI.n, indepAt(days)),
          bandLine("雨が続きやすい町", DS.n, streakAt(days)),
        ];
        together = false;
        note =
          days === 1
            ? `1日だけなら、どちらの町も雨の確率は ${pi} で差は出ない（つながりが効くのは2日以上）`
            : `雨が続きやすい町は、雨の日の次の日の雨が ${stay}、晴れの日の次の日の雨が ${fmt(markovDry(pi, stay), 3)}（どの日も雨の確率は ${pi} のまま）`;
        break;
      }
    }
    const band =
      rows.length > 0 ? (
        <p className={s.muted} data-testid="pb-band">
          {`理論どおりでも、起こすたびに揺れる。ふつうはこの範囲（二項分布から）。`}
          {rows.length > 1
            ? together
              ? `${rows.length} 行は同じ記録から出しているので、どれかが外に出るのは、理論どおりでも最大で約 ${pct1(
                  anyOut(
                    rows.map((l) => l.out),
                    true,
                  ),
                )}：`
              : `${rows.length} 行は別々に起こしているので、どれかが外に出るのは約 ${pct1(
                  anyOut(
                    rows.map((l) => l.out),
                    false,
                  ),
                )}：`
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
        <div className={s.tiles}>{tiles}</div>
        {extra}
        {band}
        {note && (
          <p className={s.muted} data-testid="pb-note">
            {/* 町・回ごとに並べる所は1行ずつ（1文に続けない） */}
            {note.split("\n").map((l, i) =>
              i === 0 ? (
                <span key={i}>{l}</span>
              ) : (
                <span key={i} className={s.bandLine}>
                  {l}
                </span>
              ),
            )}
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
        case "pair":
          return [
            "2つのさいころの目の組は 6×6＝36 通りで、どの組も同じ確率で出る（同様に確からしい）",
            "和 7 になる組は (1,6)(2,5)(3,4)(4,3)(5,2)(6,1) の 6 組、和 12 は (6,6) の 1 組。だから 6/36 と 1/36",
            "和の 2〜12 の 11 通りは、同じ確率では出ない。11 通りを数えて 1/11 ずつとすると誤る",
            "(3,4) と (4,3) を1つと数えると 7 は 3 組になり、3倍と誤る。2つのさいころは区別して数える（1つずつ色を変えて振ると考える）",
            `題の問いへの答え：6倍`,
          ];
        case "union":
          return [
            "「A か B」は、A に入る目と B に入る目を合わせたもの。偶数 {2,4,6} と 4以上 {4,5,6} を合わせると {2,4,5,6}",
            "P(A)＋P(B)＝1/2＋1/2＝1 と足すと、両方に入る 4・6 を2回数えてしまう",
            "だから重なり P(A∩B)＝2/6＝1/3 を1回引く：1/2＋1/2−1/3＝2/3（加法定理）",
            "B を 1だけにすると、偶数と重ならない（排反）。そのときは引く分が 0 で、1/2＋1/6＝2/3 と足すだけでよい",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "atleast":
          return [
            "「4 回のうち少なくとも1回 6」の余事象は「4 回とも 6 以外」",
            `1回ごとの結果は互いに影響しないので、4 回とも 6 以外の確率は (5/6)⁴＝625/1296≒${fmt((5 / 6) ** ASK_N)}`,
            `だから少なくとも1回は 1−(5/6)⁴≒${fmt(atLeastOnce(1 / 6, ASK_N))}`,
            "1/6 を 4 回足した 4/6 は、2回以上 6 が出る場合を重ねて数えている（2回出た組は2回、3回出た組は3回）。足していくと 7 回で 1 を超える",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "cond":
          return [
            `100 日で考える。雨の日は ${dRain} 日で、そのうち傘の人を見かけるのは ${dRU} 日。晴れの日は ${100 - dRain} 日で、そのうち傘の人を見かけるのは ${dDU} 日`,
            `傘の人を見かけた日は全部で ${dRU}＋${dDU}＝${dRU + dDU} 日。そのうち雨は ${dRU} 日なので、P(雨｜傘)＝${dRU}÷${dRU + dDU}≒${fmt(post(RAIN))}`,
            `P(傘｜雨)＝${UMB_RAIN} は雨の日（${dRain} 日）の中の割合、P(雨｜傘) は傘の人を見かけた日（${dRU + dDU} 日）の中の割合。分母が違う`,
            `雨の日が少ない町ほど、傘の人を見かけた日に占める晴れの日が多くなり、P(雨｜傘) は下がる（雨 ${Math.round(RAIN_LOW * 100)}% なら約 ${fmt(post(RAIN_LOW))}）。もとの割合（事前確率）が効く（ベイズの定理）`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "indep":
          return [
            "偶数と奇数は同時に起きない（排反）。偶数と分かった回の中に、奇数の回は1つもない",
            "だから偶数と分かったときの奇数の確率は 0。何も知らないときの 1/2 から変わった",
            "「一方を知っても他方の確率が変わらない」のが独立。排反な2つは、一方を知ると他方が起きないと分かるので、確率が正なら独立にならない",
            "偶数と 4以下は {2,4} で重なるが、偶数と分かっても 4以下の確率は 2/3 のまま（P(A∩B)＝1/3＝1/2×2/3）。重なるかどうかと、独立かどうかは別",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "urn":
          return [
            "1回目の色を知っていれば、2回目は残りの4個から取る。1回目が赤なら赤は1個で 1/4、青なら赤は2個で 2/4",
            "1回目の色を知らないときは、2つの場合を確率で重ねる（全確率の公式）：2/5×1/4＋3/5×2/4＝1/10＋3/10＝2/5",
            "5個を全部取り出す順番（並べ方）はどれも同じ確率なので、何回目の位置にも、どの玉も同じ確率 1/5 で来る。だから何回目でも赤は 2/5",
            "「戻さないと後の確率が変わる」のは、前の結果を知ったときの話。知らなければ、くじ引きの順番に有利・不利はない",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "break":
          return [
            `毎日が互いに影響しないなら、${ASK_DAYS}日とも晴れの確率は ${fmt(1 - pi, 1)}⁴＝${fmt((1 - pi) ** ASK_DAYS, 4)}。少なくとも1日雨は ${fmt(indepAt(ASK_DAYS), 3)}`,
            `雨が続きやすい町では、晴れの次の日も晴れになりやすい（晴れの次の雨は ${fmt(markovDry(pi, stay), 3)}）。${ASK_DAYS}日とも晴れは ${fmt(1 - pi, 1)}×${fmt(1 - markovDry(pi, stay), 3)}³≒${fmt(1 - streakAt(ASK_DAYS), 3)} に増える`,
            `だから少なくとも1日雨は約 ${fmt(streakAt(ASK_DAYS), 3)} で小さい。雨の日が固まって来るぶん、1日も降らない組が増える`,
            "崩れているのは「各回で起きるかどうかが互いに独立」という条件。1日ごとの雨の確率は同じでも、1−(1−p)ⁿ は使えない。1日だけなら差は出ない",
            `題の問いへの答え：${fmt(indepAt(ASK_DAYS))} より小さい（約 ${streakAt(ASK_DAYS).toFixed(2)}）`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="pb-reason">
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
export function ProbEntry(props: {
  def: ProbDef;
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
          it.open &&
          ((PROB_FORMS as readonly string[]).includes(it.open) ||
            (PLAN_FORMS as readonly string[]).includes(it.open) ||
            cxOf(it.open))
            ? {
                id: it.open,
                key: short(it.id),
                form: (cxOf(it.open)
                  ? "break"
                  : it.open === "plan"
                    ? "plan"
                    : it.open === "replan"
                      ? "break"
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
  const form: ProbForm | "break" = cx
    ? "break"
    : (PROB_FORMS as readonly string[]).includes(pick)
      ? (pick as ProbForm)
      : "pair";
  // 応用の段 F（plan・replan）は別の画面。replan は E-01 の反例（雨が続きやすい町）をそのまま使う
  const plan = (PLAN_FORMS as readonly string[]).includes(pick) ? (pick as PlanForm) : undefined;
  const streak = def.counterexamples?.find((c) => c.mechanism.kind === "streak");
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      {plan ? (
        <PlanQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={plan} cx={streak} />
      ) : (
        <ProbQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
      )}
    </FoundContext.Provider>
  );
}
