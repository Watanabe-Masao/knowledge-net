// 事象と確率の実験室の応用の段 F（stats2-course の issue 680。渡辺さん 2026-12-04 の方針：確率を求めることから、確率を使って計画を立てることへ）。
// plan（F-01）：少なくとも1回成功するために何回試せばよいか（1回 0.2、各回が独立で確率が同じ）。乱数を使わず、式 1−0.8ⁿ とグラフで、
//   10 回では足りない理由・100% に届かない理由・計画が成り立つ条件を見せる（反復実験のいらない所は式とグラフ）。
// replan（F-02）：独立として立てた 7 日の計画は、雨が続きやすい町（E-01 の反例をそのまま使う）で信頼できるか。要る日数を設計し直し、
//   依存の向き（雨の次も雨の確率）で、要る日数が増えも減りもすることを見る。照らしは予測の条件（雨の次も雨 0.6）の理論で決め、
//   その記録は固定で持つ。つまみで動かした町は別の記録で起こし直す。
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  anyOut,
  atLeastOnce,
  binomCdf,
  markovAtLeastOnce,
  markovDays,
  markovDry,
  markovMinTrials,
  minTrials,
} from "@math-lab/engine";
import { Keys, LabShell } from "./labParts";
import { about } from "./QuestionParts";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { bandLine, fmt, fmtP, sig3, sup, useRuns, VerdictHead } from "./probParts";
import type { ProbDef } from "./ExperimentProb";

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type PlanForm = "plan" | "replan";
export const PLAN_FORMS: readonly PlanForm[] = ["plan", "replan"];

const P_HIT = 0.2; // plan：1回の成功確率
const TARGET = 0.9; // 目標（予測で聞く条件）
const TARGET2 = 0.99; // plan：観察で切り替える目標
// 文に出す数は、成功確率と目標から出す（書き写さない。stats2-course の issue 698）
const Q = 1 - P_HIT; // 1回で成功しない確率
const QT = fmt(Q, 2); // 0.8
/** 「なぜ」で例に出す、雨の次も雨の確率が小さい町（③ 実験条件。stats2-course の issue 698） */
const STAY_LOW = 0.1;
const MISS = fmt(1 - TARGET, 2); // 1回も成功しない確率の上限 0.1
const TPCT = `${fmt(TARGET * 100, 0)}%`;
const NAIVE = Math.round(1 / P_HIT); // 0.2×5＝1 と考えた回数
const N_MAX = 30; // つまみの上限（plan の回数・replan の日数。replan の1組は 30 日続けて見る）

type Item = { id: string; title: string };
type Break = ProbDef["counterexamples"] extends (infer T)[] | undefined ? T : never;

/** 回数 n と確率の曲線（plan）：少なくとも1回の確率の点と、目標の横の線。いまの n を強める */
function PlanChart({ p, n, target, testid }: { p: number; n: number; target: number; testid: string }) {
  const W = 320,
    H = 168,
    L = 30,
    R = 8,
    T = 30,
    B = 140;
  const X = (k: number) => L + ((k - 1) / (N_MAX - 1)) * (W - L - R);
  const Y = (v: number) => B - v * (B - T);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={s.svg}
      role="img"
      aria-label={`回数ごとの、少なくとも1回成功する確率。目標 ${target}`}
      data-testid={testid}
    >
      <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
      {/* 1 の線は目標 0.99 の線とほぼ重なるので、目標が 0.99 のときは引かない（右上の「1（必ず）」は残す） */}
      {target < 0.95 && <line x1={L} x2={W - R} y1={Y(1)} y2={Y(1)} className={s.pbOne} />}
      <line x1={L} x2={W - R} y1={Y(target)} y2={Y(target)} className={s.pbTarget} data-testid={`${testid}-target`} />
      {Array.from({ length: N_MAX }, (_, i) => {
        const k = i + 1,
          v = atLeastOnce(p, k);
        return (
          <circle
            key={k}
            cx={X(k)}
            cy={Y(v)}
            r={k === n ? 5 : 3}
            className={k === n ? s.pbPtOn : v >= target - 1e-12 ? s.pbPtOk : s.pbPt}
          />
        );
      })}
      <text x={W - R} y={T - 14} textAnchor="end" className={s.tick}>
        1（必ず）
      </text>
      <text x={L - 4} y={Y(target) + 4} textAnchor="end" className={s.tick}>
        {target}
      </text>
      <text x={L - 4} y={B + 4} textAnchor="end" className={s.tick}>
        0
      </text>
      {[1, 10, 20, 30].map((k) => (
        <text key={k} x={X(k)} y={H - 6} textAnchor="middle" className={s.tick}>
          {k}
        </text>
      ))}
    </svg>
  );
}

export function PlanQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: {
  def: ProbDef;
  item?: Item;
  seed?: number;
  onBack?: () => void;
  form: PlanForm;
  cx?: Break;
}) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [n, setN] = useState(form === "plan" ? 5 : 7); // plan：回数、replan：見る日数
  const [goal, setGoal] = useState(TARGET); // plan：観察で目標を切り替える
  const pi = cx?.mechanism.pi ?? 0.3,
    s0 = cx?.mechanism.stay ?? 0.6; // replan：予測の条件（E-01 の町）
  const [sv, setSv] = useState(s0); // replan：観察で動かす「雨の次も雨」の確率
  const svRef = useRef(sv);
  svRef.current = sv;
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);

  // ---- 理論の値 ----
  const planN = minTrials(P_HIT, TARGET)!; // F-01 の答え
  const need2 = minTrials(P_HIT, TARGET2)!; // 目標を TARGET2 にしたとき
  const planDays = minTrials(pi, TARGET)!; // F-02 の、独立として立てた計画（7 日）
  const needS0 = markovMinTrials(pi, s0, TARGET, N_MAX); // F-02 の答え（12 日）
  const needAt = (st: number) => markovMinTrials(pi, st, TARGET, N_MAX);
  const qOf = (st: number) => markovDry(pi, st);

  // ---- 起こす（replan だけ）：1組＝30 日続けて見て、初めて雨の日を記録する（降らなければ 31） ----
  const firstOf = (d: boolean[]) => {
    const i = d.indexOf(true);
    return i < 0 ? N_MAX + 1 : i + 1;
  };
  const DI = useRuns(
    seed0 + 1,
    () => new Array<number>(N_MAX + 2).fill(0),
    (r, rec) => {
      const d: boolean[] = [];
      for (let i = 0; i < N_MAX; i++) d.push(r.next() < pi);
      rec[firstOf(d)]! += 1;
    },
  );
  const D6 = useRuns(
    seed0 + 2,
    () => new Array<number>(N_MAX + 2).fill(0),
    (r, rec) => {
      rec[firstOf(markovDays(r, N_MAX, pi, s0))]! += 1;
    },
  );
  const DV = useRuns(
    seed0 + 3,
    () => new Array<number>(N_MAX + 2).fill(0),
    (r, rec) => {
      rec[firstOf(markovDays(r, N_MAX, pi, svRef.current))]! += 1;
    },
  );
  const runners = form === "replan" ? [DI, D6] : [];
  const ran = runners.length ? Math.min(...runners.map((R) => R.n)) : 0;
  const firstBy = (rec: number[], k: number) => rec.slice(1, k + 1).reduce((t, v) => t + v, 0);

  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setN(form === "plan" ? 5 : planDays);
      setGoal(TARGET);
      setSv(s0);
      svRef.current = s0;
      [DI, D6, DV].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種（観察の中で条件を動かすときは同じ種のまま）
      setGuess(undefined); // 予測を未選択に戻す
    }
    if (i >= 2) {
      // 観察へ進むとき、並べる町の組数をそろえる（コマ送りを止め、足りない分をすぐに起こす。動かした町も同じ組数に）
      const m = Math.max(DI.count(), D6.count());
      DI.fill(m);
      D6.fill(m);
      if (Math.abs(svRef.current - s0) > 1e-9) DV.redo(m);
      else DV.halt();
    }
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  const ch: { ask: string; choices: string[]; answer: string } =
    form === "plan"
      ? (() => {
          const cs = [`${NAIVE} 回`, `${planN - 1} 回`, `${planN} 回`];
          return {
            ask: `1回の成功確率は ${P_HIT}。各回の成功は互いに影響せず、どの回も確率は ${P_HIT}。少なくとも1回成功する確率を ${TARGET}（${TPCT}）以上にしたい。いちばん少ない回数は？`,
            choices: cs,
            answer: cs.find((c) => parseInt(c) === planN) ?? cs[2]!,
          };
        })()
      : (() => {
          const cs = ["11 日以上", "8〜10 日", `${planDays} 日のまま`];
          return {
            ask: `雨の日に試験をしたい。どの日も雨の確率は ${pi}。毎日が互いに影響しないなら、少なくとも1日雨の確率は ${planDays} 日で 1−${fmt(1 - pi, 1)}${sup(planDays)}≒${fmt(atLeastOnce(pi, planDays), 3)}（${planDays - 1} 日では ${fmt(atLeastOnce(pi, planDays - 1), 3)}）なので、${planDays} 日の計画を立てた。ところがこの町は雨が続きやすい：雨の日の次の日は雨 ${s0}、晴れの日の次の日は雨 約 ${fmt(qOf(s0), 2)}（雨かどうかは前の日だけで決まり、どの日も雨の確率は ${pi} のまま）。この町で、少なくとも1日雨の確率を ${TARGET}（${TPCT}）以上にするには、何日いる？`,
            choices: cs,
            answer: needS0 === undefined || needS0 >= 11 ? cs[0]! : needS0 >= 8 ? cs[1]! : cs[2]!,
          };
        })();
  const actual = ch.choices.indexOf(ch.answer);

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
  const setSvRedo = (v: number) => {
    const x = Math.round(v * 10) / 10;
    setSv(x);
    svRef.current = x;
    DV.redo(D6.n); // 動かした町は、予測の条件の町と同じ組数を、同じ種から起こし直す
  };
  /** 町の呼び名（雨の次も雨の確率で決まる。0.3 なら毎日が互いに影響しない町と同じ） */
  const townOf = (st: number) =>
    Math.abs(st - pi) < 1e-9
      ? `雨の次も雨 ${st} の町（毎日が互いに影響しない町と同じ）`
      : st > pi
        ? `雨の次も雨 ${st} の町（雨が続きやすい）`
        : `雨の次も雨 ${st} の町（晴れに変わりやすい）`;
  const needText = (st: number) => {
    const m = needAt(st);
    return m === undefined
      ? `${N_MAX} 日でも届かない（${N_MAX} 日で ${fmt(markovAtLeastOnce(pi, st, N_MAX), 3)}）`
      : `${m} 日`;
  };

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    body = (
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
    );
    cta = (
      <button
        type="button"
        className={s.primary}
        disabled={guess === undefined}
        onClick={() => go(1)}
        data-testid="pb-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : form === "plan" ? "この予測で動かしてみる" : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1 && form === "plan") {
    body = (
      <>
        <section className={s.card}>
          <PlanChart p={P_HIT} n={n} target={TARGET} testid="pb-plan-chart" />
          <Keys
            items={[
              [
                "点",
                "その回数で少なくとも1回成功する確率（濃い点：目標に届く・淡い点：届かない・大きい点：いまの回数）",
              ],
              ["点線", <>目標 {TARGET}</>],
            ]}
          />
          <p className={s.muted} data-testid="pb-plan-now">
            {n} 回：少なくとも1回成功 1−{QT}
            {sup(n)}＝{fmtP(atLeastOnce(P_HIT, n))}・1回も成功しない {QT}
            {sup(n)}≒{sig3(Q ** n)}
          </p>
        </section>
        <section className={s.card}>
          {slider("試す回数 n", n, (v) => setN(Math.round(v)), 1, N_MAX, 1, "pb-n", `${n} 回`)}
        </section>
        <p className={s.muted}>乱数を使わない。式 1−{QT}ⁿ で、回数ごとの確率がちょうど決まる</p>
      </>
    );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="pb-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    body = (
      <section className={s.card}>
        <p className={s.h}>
          起こした数
          <span data-testid="pb-count" style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} 組（1組＝{N_MAX} 日続けて見る。2つの町を同じ組数ずつ）
          </span>
        </p>
        <p className={s.muted}>
          最初の {planDays} 日のうちに雨が降った組：
          <span className={s.bandLine}>毎日が互いに影響しない町 {firstBy(DI.rec, planDays).toLocaleString()} 組</span>
          <span className={s.bandLine}>
            雨の次も雨 {s0} の町 {firstBy(D6.rec, planDays).toLocaleString()} 組
          </span>
        </p>
      </section>
    );
    cta = (
      <>
        <div className={s.two}>
          <button
            type="button"
            className={s.secondary}
            onClick={() => runners.forEach((R) => R.run(100))}
            data-testid="pb-run-small"
          >
            100 組
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => runners.forEach((R) => R.run(1000))}
            data-testid="pb-run-big"
          >
            ▶ 1,000 組
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < 1000}
          onClick={() => go(2)}
          data-testid="pb-to-observe"
        >
          {ran < 1000 ? `あと ${(1000 - ran).toLocaleString()} 組で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    // 観察で条件を動かして、予測で聞いた条件と違う値を見ているか（答え合わせの見出しに、どの条件の答え合わせかを書く）
    const away =
      form === "plan"
        ? { moved: goal !== TARGET, cond: `目標 ${TARGET}` }
        : { moved: Math.abs(sv - s0) > 1e-9, cond: `雨の次も雨 ${s0} の町` };
    const theory =
      form === "plan"
        ? `1回も成功しない確率 ${QT}ⁿ を ${MISS} 以下にする。${QT}${sup(planN - 1)}≒${sig3(Q ** (planN - 1))}（${MISS} より大きい）、${QT}${sup(planN)}≒${sig3(Q ** planN)}（${MISS} 以下）なので ${planN} 回`
        : needS0 === undefined
          ? `この町は ${N_MAX} 日でも ${TARGET} に届かない（${N_MAX} 日で ${fmtP(markovAtLeastOnce(pi, s0, N_MAX))}）`
          : `この町で ${TARGET} に届くのは ${needS0} 日（${needS0 - 1} 日で ${fmtP(markovAtLeastOnce(pi, s0, needS0 - 1))}、${needS0} 日で ${fmtP(markovAtLeastOnce(pi, s0, needS0))}）。${planDays} 日の計画では ${fmtP(markovAtLeastOnce(pi, s0, planDays))}`;
    let main: ReactNode;
    if (form === "plan") {
      const need = minTrials(P_HIT, goal)!;
      main = (
        <>
          <section className={s.card}>
            <div className={s.two} role="radiogroup" aria-label="目標" data-testid="pb-goal">
              {[TARGET, TARGET2].map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={goal === g}
                  className={goal === g ? s.primary : s.secondary}
                  onClick={() => {
                    haptic();
                    setGoal(g);
                  }}
                >
                  目標 {g}
                </button>
              ))}
            </div>
            <PlanChart p={P_HIT} n={n} target={goal} testid="pb-plan-chart" />
            <Keys
              items={[
                [
                  "点",
                  "その回数で少なくとも1回成功する確率（濃い点：目標に届く・淡い点：届かない・大きい点：いまの回数）",
                ],
                ["点線", <>目標 {goal}</>],
              ]}
            />
            <p className={s.muted} data-testid="pb-plan-now">
              {n} 回：少なくとも1回成功 1−{QT}
              {sup(n)}＝{fmtP(atLeastOnce(P_HIT, n))}・1回も成功しない {QT}
              {sup(n)}≒{sig3(Q ** n)}
            </p>
            {slider("試す回数 n", n, (v) => setN(Math.round(v)), 1, N_MAX, 1, "pb-n", `${n} 回`)}
          </section>
          <ol className={s.steps} data-testid="pb-plan-points">
            <li data-testid="pb-plan-need">
              目標 {goal} に届くいちばん少ない回数：{need} 回（1回も成功しない確率 {QT}ⁿ を {fmt(1 - goal, 2)}{" "}
              以下にする。{QT}
              {sup(need - 1)}≒{sig3(Q ** (need - 1))} はまだ大きく、{QT}
              {sup(need)}≒{sig3(Q ** need)}）
            </li>
            <li data-testid="pb-plan-never">
              {N_MAX} 回でも 1回も成功しない確率は {QT}
              {sup(N_MAX)}≒{sig3(Q ** N_MAX)} 残る。{QT} を何回掛けても 0 にならないので、1 には届かない
            </li>
            <li>この計算は、各回の成功が互いに影響せず、どの回も確率が {P_HIT} のときに成り立つ</li>
          </ol>
        </>
      );
    } else {
      const DIr = (k: number) => (DI.n ? firstBy(DI.rec, k) / DI.n : undefined);
      const D6r = (k: number) => (D6.n ? firstBy(D6.rec, k) / D6.n : undefined);
      const DVr = (k: number) => (DV.n ? firstBy(DV.rec, k) / DV.n : undefined);
      const show = (v: number | undefined) => (v === undefined ? "—" : fmtP(v));
      const tile = (id: string, name: string, got: string, th: string) => (
        <div data-testid={id} key={id}>
          {name}
          <b>{got}</b>
          <i>理論 {th}</i>
        </div>
      );
      const moved = Math.abs(sv - s0) > 1e-9;
      const tiles = [
        tile("pb-got-1", `毎日が互いに影響しない町：最初の ${n} 日`, show(DIr(n)), fmtP(atLeastOnce(pi, n))),
        tile(
          "pb-got-2",
          `雨の次も雨 ${s0} の町（予測の町）：最初の ${n} 日`,
          show(D6r(n)),
          fmtP(markovAtLeastOnce(pi, s0, n)),
        ),
        ...(moved
          ? [tile("pb-got-3", `${townOf(sv)}：最初の ${n} 日`, show(DVr(n)), fmtP(markovAtLeastOnce(pi, sv, n)))]
          : []),
      ];
      const rows = [
        bandLine("毎日が互いに影響しない町", DI.n, atLeastOnce(pi, n)),
        bandLine(`雨の次も雨 ${s0} の町`, D6.n, markovAtLeastOnce(pi, s0, n)),
        ...(moved && DV.n ? [bandLine(`雨の次も雨 ${sv} の町`, DV.n, markovAtLeastOnce(pi, sv, n))] : []),
      ];
      // 理論が目標の近く（±0.03）にある行は、理論どおりでも目標の反対側に見える頻度を書く（⑦ の 2）。どの町・どの日数でも同じ決まり
      const cut = (N: number) => Math.ceil(TARGET * N - 1e-9); // 割合が目標以上になる組の数のいちばん小さい所
      const freq = [
        { name: "毎日が互いに影響しない町", D: DI, th: atLeastOnce(pi, n) },
        { name: `雨の次も雨 ${s0} の町`, D: D6, th: markovAtLeastOnce(pi, s0, n) },
        ...(moved ? [{ name: `雨の次も雨 ${sv} の町`, D: DV, th: markovAtLeastOnce(pi, sv, n) }] : []),
      ]
        .filter((r) => r.D.n > 0 && Math.abs(r.th - TARGET) < 0.03)
        .map((r) => {
          const below = binomCdf(r.D.n, r.th, cut(r.D.n) - 1); // 割合が目標未満に見える確率
          return r.th < TARGET
            ? `${r.name}の ${n} 日は理論 ${fmtP(r.th)} で ${TARGET} に届かないが、理論どおりでも割合が ${TARGET} 以上に見えるのは、いまの ${r.D.n.toLocaleString()} 組で ${about(1 - below)}`
            : `${r.name}の ${n} 日は理論 ${fmtP(r.th)} で ${TARGET} に届くが、理論どおりでも割合が ${TARGET} 未満に見えるのは、いまの ${r.D.n.toLocaleString()} 組で ${about(below)}`;
        });
      main = (
        <>
          <div className={s.tiles}>{tiles}</div>
          <p className={s.muted} data-testid="pb-band">
            理論どおりでも、起こすたびに揺れる。ふつうはこの範囲（二項分布から）。{rows.length}{" "}
            行は別々に起こしているので、どれかが外に出るのは約{" "}
            {`${(
              anyOut(
                rows.map((l) => l.out),
                false,
              ) * 100
            ).toFixed(1)}%`}
            ：
            {rows.map((l) => (
              <span key={l.text} className={s.bandLine}>
                {l.text}
              </span>
            ))}
          </p>
          {freq.length > 0 && (
            <p className={s.muted} data-testid="pb-freq">
              {freq.map((f) => (
                <span key={f} className={s.bandLine}>
                  {f}
                </span>
              ))}
            </p>
          )}
          <ol className={s.steps} data-testid="pb-plan-points">
            <li data-testid="pb-plan-need">
              {TARGET} に届く日数：
              <span className={s.bandLine}>毎日が互いに影響しない町 {planDays} 日</span>
              <span className={s.bandLine}>
                雨の次も雨 {s0} の町 {needText(s0)}
              </span>
              {moved && (
                <span className={s.bandLine}>
                  {townOf(sv)} {needText(sv)}
                </span>
              )}
            </li>
            <li data-testid="pb-plan-edge">
              {n === 1
                ? `1日だけなら、どの町も雨の確率は ${pi} で差は出ない（つながりが効くのは2日以上）`
                : Math.abs(sv - pi) < 1e-9
                  ? `雨の次も雨 ${pi} は、晴れの次も雨 ${pi} で、前の日によらない（毎日が互いに影響しない町と同じ）`
                  : `1日だけ（n＝1）と、雨の次も雨が ${pi} のときは、差が出ない`}
            </li>
          </ol>
          <section className={s.card}>
            {slider("見る日数 n", n, (v) => setN(Math.round(v)), 1, N_MAX, 1, "pb-days", `${n} 日`)}
            {slider(
              `雨の次の日も雨の確率（どの日も雨の確率は ${pi} のまま）`,
              sv,
              setSvRedo,
              0,
              0.9,
              0.1,
              "pb-stay",
              fmt(sv, 1),
            )}
            <p className={s.muted}>
              雨の次の日も雨の確率を動かすと、その町を同じ組数だけ起こし直す（照らしは雨の次も雨 {s0} の町のまま）
            </p>
          </section>
        </>
      );
    }
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          <VerdictHead moved={away.moved} cond={away.cond} />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（理論：{theory}）。予測は「
          {ch.choices[guess!]}」。
        </div>
        {main}
      </>
    );
    cta = (
      <button type="button" className={s.primary} onClick={() => go(3)}>
        なぜそうなる？ 理由を考える
      </button>
    );
  } else {
    const steps =
      form === "plan"
        ? [
            `全体は「n 回試す1組」、数えるのは「1回も成功しない組」。少なくとも1回成功する確率は、1 から1回も成功しない確率を引く：1−${QT}ⁿ`,
            `目標 ${TARGET} は、1回も成功しない確率を ${MISS} 以下にすること。${QT} を掛けていくと ${QT}${sup(planN - 1)}≒${sig3(Q ** (planN - 1))} でまだ ${MISS} より大きく、${QT}${sup(planN)}≒${sig3(Q ** planN)} で初めて下回る。だから ${planN - 1} 回では約 ${fmt(atLeastOnce(P_HIT, planN - 1), 3)} で足りず、${planN} 回`,
            `${P_HIT}×${NAIVE}＝1 だから ${NAIVE} 回で必ず、とすると誤る。2回以上成功する組を重ねて数えている（${NAIVE} 回では約 ${fmt(atLeastOnce(P_HIT, NAIVE), 3)}）`,
            `目標を ${TARGET2} にすると、1回も成功しない確率を ${fmt(1 - TARGET2, 2)}＝${MISS}² 以下にする。${QT}ⁿ が ${MISS} のあたりになるのが ${planN - 1}〜${planN} 回なので、その2乗の ${fmt(1 - TARGET2, 2)} のあたりは回数がほぼ2倍の所：${QT}${sup(need2 - 1)}≒${sig3(Q ** (need2 - 1))} はまだ大きく、${QT}${sup(need2)}≒${sig3(Q ** need2)} で ${need2} 回`,
            `1回の確率が 1 より小さければ、1回も成功しない確率 ${QT}ⁿ は何回でも 0 にならないので、100% には届かない。1回の確率が 0 より大きければ、回数を増やすほど 1 に近づく`,
            "この計画は、各回の成功が互いに影響せず、どの回も確率が同じときに成り立つ。崩れたらどうなるかは F-02「雨が続きやすい町で、独立として立てた 7 日の計画は信頼できる？」で確かめる",
            `題の問いへの答え：${planN} 回`,
          ]
        : [
            `毎日が互いに影響しないなら、${planDays} 日とも晴れの確率は ${fmt(1 - pi, 1)}${sup(planDays)}≒${fmt(1 - atLeastOnce(pi, planDays), 3)} で、計画どおり ${TARGET} に届く`,
            `雨の次も雨 ${s0} の町（雨が続きやすい）では、晴れの次の日も晴れになりやすい（晴れの次の雨は約 ${fmt(qOf(s0), 3)}）。n 日とも晴れの確率は ${fmt(1 - pi, 1)}×(1−${fmt(qOf(s0), 3)})ⁿ⁻¹ で、${planDays} 日では ${fmt(1 - markovAtLeastOnce(pi, s0, planDays), 3)} 残る。計画どおりには届かない`,
            `${TARGET} に届くには、${fmt(1 - pi, 1)}×(1−${fmt(qOf(s0), 3)})ⁿ⁻¹ を ${fmt(1 - TARGET, 1)} 以下にする：${(needS0 ?? 2) - 1} 日では ${sig3(1 - markovAtLeastOnce(pi, s0, (needS0 ?? 2) - 1))} でまだ大きく、${needS0 ?? "—"} 日で ${sig3(1 - markovAtLeastOnce(pi, s0, needS0 ?? 1))}。だから ${needS0 ?? "—"} 日いる`,
            `1日も降らない確率 ${fmt(1 - pi, 1)}×(1−q)ⁿ⁻¹ を決めるのは、晴れの次の雨 q だけ。q が ${pi} より小さい（雨の次も雨が ${pi} より大きい）と、毎日が互いに影響しない町より1日も降らない確率が大きくなり、q が ${pi} より大きい（雨の次も雨が ${pi} より小さい）と小さくなる`,
            `雨の降り方で言いかえると、雨が固まって来ると、1日も降らない期間が長くなり、要る日数が増える。雨の次が晴れになりやすいと、雨が散らばって来るので、1日も降らない期間が短くなり、要る日数が減る（雨の次も雨 ${STAY_LOW} なら、${needAt(STAY_LOW)! - 1} 日では ${markovAtLeastOnce(pi, STAY_LOW, needAt(STAY_LOW)! - 1).toFixed(4)} で届かず、${needAt(STAY_LOW)} 日で ${markovAtLeastOnce(pi, STAY_LOW, needAt(STAY_LOW)!).toFixed(4)} になって届く）`,
            "依存があると、要る日数は増えることも減ることもある。独立を前提に立てた計画は、続きやすさ・散らばりやすさを確かめないと信頼できない。1日ごとの確率が同じでも、日どうしのつながりで計画は外れる",
            `題の問いへの答え：雨の次も雨 ${s0} の町では、${planDays} 日の計画は信頼できない（${fmt(markovAtLeastOnce(pi, s0, planDays), 2)} にとどまる）。${needS0} 日いる`,
          ];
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
