// 標本調査の実験室（model: survey。stats2-course の issue 691。渡辺さん 2026-12-04：段5 の続きの案の順で 10 個目）。
// 起き方は「取る」と「動かす」：
//   取る（frame・weight・strat・cluster・period・incl・break:nonresp）：問いごとに決まった町（engine の survey.ts。値は種つきで固定）から、
//     選び方ごとに標本を何個も選ぶ。標本ごとに種を1つ残し、観察で条件（選ぶ数・配分・地区の差・傾向・名簿の並び・答える確率）を動かしても、
//     同じ種から選び直して数え直す。比べる2つの側は別々の種で起こす（揺れの行は余事象でまとめる）。
//   動かす（plan）：乱数なし。偏りのつまみで、正規の近似の式とグラフを見る。
// 照らしは予測で聞いた条件の理論（主張 ④-54・77〜81 の式に町の値を入れた値）で決め、観察で動かしても変えない（docs/rollout.md 6）。
// 数える語：世帯は「世帯」、選び直しのまとまりは「標本」で「個」（stats2-course の issue 389）。金額は千円。
import { useMemo, useState, type ReactNode } from "react";
import {
  anyOut,
  countBand,
  clusterDraw,
  clusterVar,
  createRandom,
  meanOf,
  naiveMean,
  normalCdf,
  respond,
  respondCenter,
  srs,
  srsVar,
  stratDraw,
  stratEstimates,
  stratVar,
  systematicDraw,
  systematicGroups,
  townClusters,
  townDistricts,
  townFrame,
  townHousehold,
  townRoster,
  twoStageDraw,
  twoStageIncl,
  withinProb,
  SCHOOL_SIZES,
} from "@math-lab/engine";
import { FoundContext, Keys, LabShell } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { about } from "./QuestionParts";
import { haptic } from "./motion";
import s from "./Experiment.module.css";
import { fmt, useRuns, VerdictHead } from "./probParts";

export type SurveyTheme = { id: string; name: string; icon?: string; unit: string; item?: string; story?: string };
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
type SurveyBreak = {
  id: string;
  name: string;
  breaks: string;
  /** nonresp：性質あり（賛成）は agree、なし（反対）は disagree の確率で、互いに独立に答える */
  mechanism: { kind: "nonresp"; agree: number; disagree: number };
  concept?: string;
  text: string;
  story?: string;
};
export type SurveyDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "survey";
  themes: SurveyTheme[];
  counterexamples?: SurveyBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type SurveyForm = "frame" | "weight" | "strat" | "cluster" | "period" | "incl" | "plan";
export const SURVEY_FORMS: readonly SurveyForm[] = ["frame", "weight", "strat", "cluster", "period", "incl", "plan"];

/** 条件（予測で聞いた値） */
const N_SMALL = 20,
  N_BIG = 160; // frame
const K_BIG = 10; // weight：大家族から選ぶ数（合わせて 20）
const DIFF = 8; // strat：地区の平均の差（千円）
const STRENGTHS = [
  { name: "なし", v: 0 },
  { name: "中", v: Math.sqrt(3) },
  { name: "強", v: 3 },
] as const;
const STRENGTH0 = 1; // cluster：中
const E_N = 100,
  E_TOWN = 500,
  E_AGREE = 200; // break：100 世帯を 500 世帯から。賛成 200 世帯（0.4）
/** plan の注で例に出す偏り（③ 実験条件） */
const PLAN_BIAS_EX = 0.05;
const PLAN_P = 0.4,
  PLAN_N1 = 500,
  PLAN_N2 = 5000,
  PLAN_BIAS = 0.02,
  PLAN_H = 0.03; // plan
const SCH_PICK = 2,
  SCH_N = 10; // incl：4 校区から 2、10 世帯ずつ

const OUT2 = 2 * normalCdf(-2); // 正規の近似で ±2 標準誤差の外に出る確率（約 4.55%）
const f1 = (v: number) => fmt(v, 1);
const f2 = (v: number) => fmt(v, 2);
const f3 = (v: number) => fmt(v, 3);
const sdOf = (xs: readonly number[]) => {
  if (xs.length < 2) return NaN;
  const m = meanOf(xs);
  return Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / (xs.length - 1));
};
/** 標本の種：1個ずつ 32 ビットの種を残す（条件を変えても同じ種から選び直す） */
const seedStep = (r: { next(): number }, rec: number[]) => {
  rec.push(Math.floor(r.next() * 4294967296));
};
/** 比べた標準誤差の比から、予測の選び肢（小さい・ほぼ同じ・大きい）を決める */
const cmp3 = (ratio: number) => (ratio < 0.9 ? 0 : ratio > 1.1 ? 2 : 1);

export function SurveyQ({
  def,
  item,
  seed,
  onBack,
  form,
  cx,
}: {
  def: SurveyDef;
  item?: CatalogItem;
  seed?: number;
  onBack?: () => void;
  form: SurveyForm | "break";
  cx?: SurveyBreak;
}) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const mech = (cx ?? def.counterexamples?.find((c) => c.mechanism.kind === "nonresp"))?.mechanism ?? {
    kind: "nonresp" as const,
    agree: 0.8,
    disagree: 0.4,
  };
  const [nBig, setNBig] = useState(N_BIG); // frame：2つ目の側の選ぶ数（観察）
  const [kBig, setKBig] = useState(K_BIG); // weight：大家族から選ぶ数（観察）
  const [diff, setDiff] = useState(DIFF); // strat：地区の平均の差（観察）
  const [str, setStr] = useState(STRENGTH0); // cluster：傾向（観察）
  const [order, setOrder] = useState<"group" | "kana">("group"); // period：名簿の並び（観察）
  const [ra, setRa] = useState(mech.agree); // break：賛成の答える確率（観察）
  const [rd, setRd] = useState(mech.disagree); // break：反対の答える確率（観察）
  const [bias, setBias] = useState(PLAN_BIAS); // plan：名簿の偏り
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);

  // ---- 町（問いごとに1回だけ作る） ----
  const frameTown = useMemo(() => townFrame(), []);
  const house = useMemo(() => townHousehold(), []);
  const breakTown = useMemo(() => Array.from({ length: E_TOWN }, (_, i) => (i < E_AGREE ? 1 : 0)), []);
  const equalR = (E_AGREE / E_TOWN) * mech.agree + (1 - E_AGREE / E_TOWN) * mech.disagree; // 比べる側：答える数の期待値をそろえる

  // ---- 起こす：標本ごとに種を残す。2つの側は別々の種 ----
  const A = useRuns(seed0, () => [] as number[], seedStep);
  const B = useRuns(seed0 + 1, () => [] as number[], seedStep);
  const two = form === "frame" || form === "strat" || form === "cluster" || form === "period" || form === "break";
  const runners = form === "plan" ? [] : two ? [A, B] : [A];
  const ran = runners.length ? Math.min(...runners.map((R) => R.n)) : 0;
  const need = 100;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      setNBig(N_BIG);
      setKBig(K_BIG);
      setDiff(DIFF);
      setStr(STRENGTH0);
      setOrder("group");
      setRa(mech.agree);
      setRd(mech.disagree);
      setBias(PLAN_BIAS);
      [A, B].forEach((R) => R.clear(true)); // もう一度予測する：次の試行は新しい種（観察の中で条件を動かすときは同じ種のまま）
      setGuess(undefined); // 予測を未選択に戻す
    }
    if (i === 2 && runners.length) runners.forEach((R) => R.fill(Math.max(...runners.map((x) => x.count()))));
    if (i >= 2) [A, B].forEach((R) => R.halt()); // 観察へ進んだら数を止める（画面の原則 1）
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };

  // ---- 種から、いまの条件で推定値を作る ----
  const est = {
    frame: (sd: number, n: number) => meanOf(srs(createRandom(sd), frameTown.inFrame, n)),
    weight: (sd: number, k: number) => stratEstimates(house, stratDraw(createRandom(sd), house, [k, N_SMALL - k])),
    strat: (sd: number, d: number) => {
      const t = townDistricts(d);
      return stratEstimates(t, stratDraw(createRandom(sd), t, [10, 10])).weighted;
    },
    srsOf: (sd: number, vals: readonly number[], n: number) => meanOf(srs(createRandom(sd), vals, n)),
    cluster: (sd: number, st: number) => meanOf(clusterDraw(createRandom(sd), townClusters(st), 1)),
    period: (sd: number, o: "group" | "kana") => meanOf(systematicDraw(createRandom(sd), townRoster(o), 5)),
    incl: (sd: number) =>
      twoStageDraw(
        createRandom(sd),
        SCHOOL_SIZES,
        SCH_PICK,
        SCHOOL_SIZES.map(() => SCH_N),
      ).map(([k]) => k),
    resp: (sd: number, r1: number, r0: number) => {
      const r = createRandom(sd);
      const a = respond(r, srs(r, breakTown, E_N), r1, r0);
      return a.length ? meanOf(a) : null;
    },
  };

  // ---- 予測の選び肢と照らし（予測の条件の理論） ----
  const townMean = meanOf(frameTown.all),
    frameMean = meanOf(frameTown.inFrame);
  // 層の大きさと割合（③ 実験条件。文の 240・24・0.1 などはここから出す。stats2-course の issue 698）
  const NB = house[0]!.length,
    NR = house[1]!.length,
    NT = NB + NR;
  const SB = f2(NB / NT),
    SR = f2(NR / NT),
    PROP = Math.round((N_SMALL * NB) / NT); // 層の大きさに比例した大家族の数
  const IN_SH = f2(frameTown.inFrame.length / frameTown.all.length),
    OUT_SH = f2(frameTown.outFrame.length / frameTown.all.length);
  const houseMean = meanOf(house.flat());
  const stTown = townDistricts(DIFF);
  const ratioStrat = Math.sqrt(stratVar(stTown, [10, 10]) / srsVar(stTown.flat(), 20));
  const clTown = townClusters(STRENGTHS[STRENGTH0].v);
  const ratioCl = Math.sqrt(clusterVar(clTown, 1) / srsVar(clTown.flat(), 20));
  const roster = townRoster("group");
  const ratioSys = Math.sqrt(clusterVar(systematicGroups(roster, 5), 1) / srsVar(roster, 48));
  const se1 = Math.sqrt((PLAN_P * (1 - PLAN_P)) / PLAN_N1),
    se2 = Math.sqrt((PLAN_P * (1 - PLAN_P)) / PLAN_N2);
  const inP = (b: number, se: number) => withinProb(b, se, PLAN_H, normalCdf);
  const breakC = respondCenter(E_AGREE / E_TOWN, mech.agree, mech.disagree);

  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "frame":
        return {
          ask: `町の 240 世帯のうち、自治会の名簿に載っているのは 180 世帯。載っていない 60 世帯（単身・転入したばかり）は、1 か月の野菜の購入額が少ない。名簿から単純無作為に選んだ世帯の平均で、町の平均を推し量る。選ぶ世帯を ${N_SMALL} から ${N_BIG} に増やすと、標本平均の分布の中心と町の平均の差は？`,
          choices: ["変わらない", "小さくなる", "大きくなる"],
          answer: "変わらない",
        };
      case "weight":
        return {
          ask: `町の ${NT} 世帯のうち、大家族は ${NB} 世帯（全体の ${SB}）、それ以外は ${NR} 世帯（${SR}）。大家族の方が購入額が多い。大家族から ${K_BIG} 世帯、それ以外から ${N_SMALL - K_BIG} 世帯を単純無作為に選び、20 世帯をそのまま平均する。その値の分布の中心は、町の平均と比べて？`,
          choices: ["ほぼ同じ", "小さい側にずれる", "大きい側にずれる"],
          answer: naiveMean(house, [K_BIG, N_SMALL - K_BIG]) > houseMean ? "大きい側にずれる" : "小さい側にずれる",
        };
      case "strat":
        return {
          ask: `町の 240 世帯が東西2つの地区に 120 世帯ずつ。西の平均は 12 千円、東の平均は ${12 + DIFF} 千円で、地区の中の世帯は似ている（標準偏差 2 千円）。地区ごとに 10 世帯ずつ選ぶ（層化）と、町全体から 20 世帯を単純無作為に選ぶときと比べて、推定値のばらつき（標準誤差）は？`,
          choices: ["小さい", "ほぼ同じ", "大きい"],
          answer: ["小さい", "ほぼ同じ", "大きい"][cmp3(ratioStrat)]!,
        };
      case "cluster":
        return {
          ask: "町の 240 世帯が 20 世帯ずつ 12 の町内会に分かれ、同じ町内会の世帯は購入額が似ている。町内会を 1 つくじで選び、その 20 世帯を全部調べる（集落抽出）。町全体から 20 世帯を単純無作為に選ぶときと比べて、推定値のばらつき（標準誤差）は？",
          choices: ["小さい", "ほぼ同じ", "大きい"],
          answer: ["小さい", "ほぼ同じ", "大きい"][cmp3(ratioCl)]!,
        };
      case "period":
        return {
          ask: "町の名簿は 48 班 × 5 世帯で、班ごとに並び、どの班も先頭が班長の世帯（班長の世帯は購入額が多い）。最初の世帯を 1〜5 番からくじで選び、そこから 5 世帯おきに 48 世帯を選ぶ（系統抽出）。48 世帯を単純無作為に選ぶときと比べて、推定値のばらつき（標準誤差）は？",
          choices: ["大きい", "ほぼ同じ", "小さい"],
          answer: ["小さい", "ほぼ同じ", "大きい"][cmp3(ratioSys)]!,
        };
      case "incl":
        return {
          ask: `町の 240 世帯が ${SCHOOL_SIZES.join("・")} 世帯の 4 つの校区に分かれている。校区を ${SCH_PICK} つくじで選び、選んだ校区でそれぞれ ${SCH_N} 世帯をくじで選ぶ。30 世帯の校区のある世帯が選ばれる確率は？`,
          choices: ["1/3", "1/6", "1/12"],
          answer: (() => {
            const p = twoStageIncl(4, SCH_PICK, 30, SCH_N);
            return Math.abs(p - 1 / 3) < 1e-12 ? "1/3" : Math.abs(p - 1 / 6) < 1e-12 ? "1/6" : "1/12";
          })(),
        };
      case "plan":
        return {
          ask: `市の賛成の割合（本当は ${PLAN_P}。調べる側は知らない）を調べる。無作為に選んだ ${PLAN_N1.toLocaleString()} 世帯と、中心が ${PLAN_BIAS} ずれる名簿から選んだ ${PLAN_N2.toLocaleString()} 世帯。推定が本当の割合 ±${PLAN_H} に入ることが多いのは？`,
          choices: [`${PLAN_N1.toLocaleString()} 世帯`, `${PLAN_N2.toLocaleString()} 世帯`, "ほぼ同じ"],
          answer: (() => {
            const a = inP(0, se1),
              b = inP(PLAN_BIAS, se2);
            return Math.abs(a - b) < 0.02
              ? "ほぼ同じ"
              : a > b
                ? `${PLAN_N1.toLocaleString()} 世帯`
                : `${PLAN_N2.toLocaleString()} 世帯`;
          })(),
        };
      case "break":
        return {
          ask: `町の ${E_TOWN} 世帯のうち賛成は ${E_AGREE} 世帯（割合 ${E_AGREE / E_TOWN}）。名簿から ${E_N} 世帯を単純無作為に選んで聞く。賛成の世帯は ${mech.agree}、反対の世帯は ${mech.disagree} の確率で答える。答えた世帯だけで賛成の割合を出す。何個も聞き直したとき、その割合の分布の中心は？`,
          choices: [
            `${E_AGREE / E_TOWN} のまわり`,
            `${E_AGREE / E_TOWN} より大きい所`,
            `${E_AGREE / E_TOWN} より小さい所`,
          ],
          answer:
            Math.abs(breakC - E_AGREE / E_TOWN) < 0.01
              ? `${E_AGREE / E_TOWN} のまわり`
              : breakC > E_AGREE / E_TOWN
                ? `${E_AGREE / E_TOWN} より大きい所`
                : `${E_AGREE / E_TOWN} より小さい所`,
        };
    }
  })();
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

  /** 推定値の点の帯：1つの側の推定値を横軸に並べる（30 の区切りの棒）。marks は縦の目印（観察だけ） */
  const strip = (
    xs: readonly number[],
    lo: number,
    hi: number,
    testid: string,
    label: string,
    marks: { x: number; name: string; strong?: boolean }[] = [],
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
    const top = Math.max(1, ...bins);
    const X = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const bw = (W - L - R) / nb;
    return (
      <>
        <p className={s.muted} style={{ margin: "4px 0 0" }}>
          {label}
        </p>
        <svg
          viewBox={`0 0 ${W} ${HH}`}
          className={s.svg}
          role="img"
          aria-label={`${label}の推定値（${xs.length.toLocaleString()} 個）`}
          data-testid={testid}
        >
          <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
          {bins.map((c, i) => (
            <rect
              key={i}
              x={L + i * bw + 0.5}
              y={B - (c / top) * (B - T)}
              width={Math.max(1, bw - 1)}
              height={(c / top) * (B - T)}
              className={s.pbBar}
            />
          ))}
          {marks.map((m) => (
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
              {fmt(v, hi - lo < 1 ? 2 : 1)}
            </text>
          ))}
        </svg>
        {outside > 0 && (
          <p className={s.muted} style={{ margin: 0 }}>
            図の外（{fmt(lo, 2)} より小さいか {fmt(hi, 2)} 以上）：{outside} 個
          </p>
        )}
      </>
    );
  };

  /** 2つの側の推定値の列（いまの条件で、同じ種から） */
  const sides = (): {
    a: number[];
    b: number[];
    aName: string;
    bName: string;
    thA: number;
    thB: number;
    seA: number;
    seB: number;
    lo: number;
    hi: number;
    town?: number;
  } => {
    switch (form) {
      case "frame": {
        return {
          a: A.rec.map((sd) => est.frame(sd, N_SMALL)),
          b: B.rec.map((sd) => est.frame(sd, nBig)),
          aName: `${N_SMALL} 世帯`,
          bName: `${nBig} 世帯`,
          thA: frameMean,
          thB: frameMean,
          seA: Math.sqrt(srsVar(frameTown.inFrame, N_SMALL)),
          seB: Math.sqrt(srsVar(frameTown.inFrame, nBig)),
          lo: 10,
          hi: 19,
          town: townMean,
        };
      }
      case "strat": {
        const t = townDistricts(diff);
        const m = meanOf(t.flat());
        return {
          a: A.rec.map((sd) => est.strat(sd, diff)),
          b: B.rec.map((sd) => est.srsOf(sd, t.flat(), 20)),
          aName: "層化（地区ごとに 10 世帯）",
          bName: "単純無作為（町全体から 20 世帯）",
          thA: m,
          thB: m,
          seA: Math.sqrt(stratVar(t, [10, 10])),
          seB: Math.sqrt(srsVar(t.flat(), 20)),
          lo: m - 3,
          hi: m + 3,
        };
      }
      case "cluster": {
        const t = townClusters(STRENGTHS[str]!.v);
        const m = meanOf(t.flat());
        return {
          a: A.rec.map((sd) => est.cluster(sd, STRENGTHS[str]!.v)),
          b: B.rec.map((sd) => est.srsOf(sd, t.flat(), 20)),
          aName: "集落（1 町内会の 20 世帯）",
          bName: "単純無作為（町全体から 20 世帯）",
          thA: m,
          thB: m,
          seA: Math.sqrt(clusterVar(t, 1)),
          seB: Math.sqrt(srsVar(t.flat(), 20)),
          lo: m - 8,
          hi: m + 8,
        };
      }
      case "period": {
        const l = townRoster(order);
        const m = meanOf(l);
        return {
          a: A.rec.map((sd) => est.period(sd, order)),
          b: B.rec.map((sd) => est.srsOf(sd, l, 48)),
          aName: "系統（5 世帯おきに 48 世帯）",
          bName: "単純無作為（48 世帯）",
          thA: m,
          thB: m,
          seA: Math.sqrt(clusterVar(systematicGroups(l, 5), 1)),
          seB: Math.sqrt(srsVar(l, 48)),
          lo: m - 5,
          hi: m + 5,
        };
      }
      default: {
        // break
        const a = A.rec.map((sd) => est.resp(sd, ra, rd)).filter((x): x is number => x !== null);
        const b = B.rec.map((sd) => est.resp(sd, equalR, equalR)).filter((x): x is number => x !== null);
        const p = E_AGREE / E_TOWN;
        // 答える世帯の数の期待値（丸める）。答えた世帯は 500 世帯からの単純無作為抽出の形（④-81）なので、有限母集団修正を入れる
        const mA = Math.max(1, Math.round(E_N * (p * ra + (1 - p) * rd))),
          mB = Math.max(1, Math.round(E_N * equalR));
        const fpc = (m: number) => (E_TOWN - m) / (E_TOWN - 1);
        const cA = respondCenter(p, ra, rd);
        return {
          a,
          b,
          aName: `賛成 ${f1(ra)}・反対 ${f1(rd)} で答える`,
          bName: `どの世帯も ${f2(equalR)} で答える`,
          thA: cA,
          thB: p,
          seA: Math.sqrt(((cA * (1 - cA)) / mA) * fpc(mA)),
          seB: Math.sqrt(((p * (1 - p)) / mB) * fpc(mB)),
          lo: 0,
          hi: 1,
        };
      }
    }
  };

  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    const story = form === "break" ? (cx?.story ?? "") : "";
    body = (
      <>
        {story && (
          <section className={s.card}>
            <p className={s.story} data-testid="sv-story">
              {story}
            </p>
          </section>
        )}
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="sv-pred">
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
        data-testid="sv-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : form === "plan" ? "この予測で動かしてみる" : "この予測で起こしてみる"}
      </button>
    );
  } else if (stage === 1 && form === "plan") {
    body = (
      <>
        {planCard()}
        <p className={s.muted}>乱数を使わない。正規の近似の式で、偏りごとの確率がちょうど決まる</p>
      </>
    );
    cta = (
      <button type="button" className={s.next} onClick={() => go(2)} data-testid="sv-to-observe">
        観察する →
      </button>
    );
  } else if (stage === 1) {
    let now: ReactNode = null;
    if (two) {
      const sd = sides();
      now = (
        <>
          {strip(sd.a, sd.lo, sd.hi, "sv-strip-a", sd.aName)}
          {strip(sd.b, sd.lo, sd.hi, "sv-strip-b", sd.bName)}
        </>
      );
    } else if (form === "weight") {
      const xs = A.rec.map((sd) => est.weight(sd, K_BIG).naive);
      now = strip(xs, 12, 40, "sv-strip-a", "20 世帯をそのまま平均した値");
    } else {
      const hits = SCHOOL_SIZES.map(() => 0);
      for (const sd of A.rec) for (const k of est.incl(sd)) hits[k]! += 1;
      now = (
        <p className={s.muted} data-testid="sv-incl-now">
          選ばれた世帯の数：
          {SCHOOL_SIZES.map((M, k) => (
            <span key={k} className={s.bandLine}>
              {M} 世帯の校区 {hits[k]!.toLocaleString()} 世帯
            </span>
          ))}
        </p>
      );
    }
    body = (
      <section className={s.card}>
        <p className={s.h}>
          取った標本
          <span data-testid="sv-count" data-seed={A.seed} style={{ whiteSpace: "nowrap" }}>
            　{ran.toLocaleString()} 個{two ? "（2つの側を同じ個数ずつ、別々に）" : ""}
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
            data-testid="sv-run-small"
          >
            10 個
          </button>
          <button
            type="button"
            className={s.primary}
            onClick={() => runners.forEach((R) => R.run(need))}
            data-testid="sv-run-big"
          >
            ▶ {need.toLocaleString()} 個
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={ran < need}
          onClick={() => go(2)}
          data-testid="sv-to-observe"
        >
          {ran < need ? `あと ${(need - ran).toLocaleString()} 個で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const away = {
      frame: { moved: nBig !== N_BIG, cond: `${N_SMALL} 世帯と ${N_BIG} 世帯` },
      weight: { moved: kBig !== K_BIG, cond: `大家族から ${K_BIG} 世帯` },
      strat: { moved: diff !== DIFF, cond: `地区の平均の差 ${DIFF} 千円` },
      cluster: { moved: str !== STRENGTH0, cond: `町内会の傾向 ${STRENGTHS[STRENGTH0].name}` },
      period: { moved: order !== "group", cond: "班ごとに並んだ名簿" },
      incl: { moved: false, cond: "" },
      plan: { moved: Math.abs(bias - PLAN_BIAS) > 1e-9, cond: `偏り ${PLAN_BIAS}` },
      break: {
        moved: Math.abs(ra - mech.agree) > 1e-9 || Math.abs(rd - mech.disagree) > 1e-9,
        cond: `賛成 ${mech.agree}・反対 ${mech.disagree} で答える`,
      },
    }[form];
    const theory = (() => {
      switch (form) {
        case "frame":
          return `中心は名簿の 180 世帯の平均 ${f1(frameMean)} 千円で、町の平均 ${f1(townMean)} 千円との差 ${f1(frameMean - townMean)} は、選ぶ世帯の数によらない`;
        case "weight":
          return `そのまま平均した値の中心は ${f1(naiveMean(house, [K_BIG, N_SMALL - K_BIG]))} 千円、町の平均は ${f1(houseMean)} 千円`;
        case "strat":
          return `層化の標準誤差は単純無作為の約 ${f2(ratioStrat)} 倍`;
        case "cluster":
          return `この町では、集落抽出の標準誤差は単純無作為の約 ${f1(ratioCl)} 倍`;
        case "period":
          return `この名簿では、系統抽出の標準誤差は単純無作為の約 ${f1(ratioSys)} 倍`;
        case "incl":
          return `(${SCH_PICK}/4)×(${SCH_N}/30)＝1/6`;
        case "plan":
          return `${PLAN_N1.toLocaleString()} 世帯はおおよそ ${pct(inP(0, se1))}、${PLAN_N2.toLocaleString()} 世帯は偏り ${PLAN_BIAS} でもおおよそ ${pct(inP(PLAN_BIAS, se2))}（正規の近似）`;
        case "break":
          return `中心は約 ${f2(breakC)}（${E_AGREE / E_TOWN}×${mech.agree}÷(${E_AGREE / E_TOWN}×${mech.agree}＋${1 - E_AGREE / E_TOWN}×${mech.disagree})）で、答えやすい賛成の側にずれる`;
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
    if (two) {
      const sd = sides();
      const k = Math.min(sd.a.length, sd.b.length);
      const center = form === "frame" || form === "break";
      tiles = center
        ? [
            tile(
              "sv-got-1",
              `${sd.aName}：中心`,
              f2(meanOf(sd.a)),
              `${form === "break" && Math.abs(ra - rd) > 1e-9 ? "約 " : ""}${f2(sd.thA)}${sd.town !== undefined ? `（町の平均 ${f1(sd.town)}）` : ""}`,
            ),
            tile(
              "sv-got-2",
              `${sd.bName}：中心`,
              f2(meanOf(sd.b)),
              `${f2(sd.thB)}${sd.town !== undefined ? `（町の平均 ${f1(sd.town)}）` : ""}`,
            ),
          ]
        : [
            tile("sv-got-1", `${sd.aName}：推定値の標準偏差`, f2(sdOf(sd.a)), `標準誤差 ${f2(sd.seA)}`),
            tile("sv-got-2", `${sd.bName}：推定値の標準偏差`, f2(sdOf(sd.b)), `標準誤差 ${f2(sd.seB)}`),
          ];
      const marks = (th: number) => [
        { x: th, name: "th", strong: true },
        ...(sd.town !== undefined ? [{ x: sd.town, name: "town" }] : []),
      ];
      extra = (
        <section className={s.card}>
          {strip(sd.a, sd.lo, sd.hi, "sv-strip-a", sd.aName, marks(sd.thA))}
          {strip(sd.b, sd.lo, sd.hi, "sv-strip-b", sd.bName, marks(sd.thB))}
          <p className={s.muted} style={{ margin: 0 }}>
            点線（濃い）：理論の中心{sd.town !== undefined ? `　点線（薄い）：町の平均 ${f1(sd.town)} 千円` : ""}
          </p>
        </section>
      );
      // 揺れの行：中心は平均の正規の近似、標準偏差は標本の標準偏差の近似（2つの側は別々に起こしたので余事象）
      // 標準誤差が 0（名簿の全部を調べた）の行は外に出ない
      const outOf = (se: number) => (se > 1e-12 ? OUT2 : 0);
      // 集落・系統の側は、推定値が取る値が少ない（町内会 12 通り・開始点 5 通り）。標本の標準偏差の揺れは正規の近似から大きく外れる
      // （系統・五十音順の 100 個で、範囲の外に出るのは数え上げて約 0.58%、近似では 4.55%。渡辺さんの確かめ 2026-12-04）ので、範囲と頻度を出さない
      const few = form === "period" ? "開始点は 5 通り" : form === "cluster" ? "選ぶ町内会は 12 通り" : "";
      const rows: { text: string; out: number | null }[] = center
        ? [
            {
              text: `${sd.aName}の中心：${f2(sd.thA - (2 * sd.seA) / Math.sqrt(k))}〜${f2(sd.thA + (2 * sd.seA) / Math.sqrt(k))}`,
              out: outOf(sd.seA),
            },
            {
              text: `${sd.bName}の中心：${f2(sd.thB - (2 * sd.seB) / Math.sqrt(k))}〜${f2(sd.thB + (2 * sd.seB) / Math.sqrt(k))}`,
              out: outOf(sd.seB),
            },
          ]
        : [
            few
              ? {
                  text: `${sd.aName}：${few}。${k.toLocaleString()} 個の標本から求めた標準偏差も、取り直すと揺れる`,
                  out: null,
                }
              : {
                  text: `${sd.aName}の標準偏差：${f2(sd.seA * (1 - 2 / Math.sqrt(2 * (k - 1))))}〜${f2(sd.seA * (1 + 2 / Math.sqrt(2 * (k - 1))))}`,
                  out: outOf(sd.seA),
                },
            {
              text: `${sd.bName}の標準偏差：${f2(sd.seB * (1 - 2 / Math.sqrt(2 * (k - 1))))}〜${f2(sd.seB * (1 + 2 / Math.sqrt(2 * (k - 1))))}`,
              out: outOf(sd.seB),
            },
          ];
      band = (
        <p className={s.muted} data-testid="sv-band">
          理論どおりでも、取るたびに揺れる（{k.toLocaleString()} 個ずつ。ふつうはこの範囲。正規の近似）。
          {rows.every((r) => r.out !== null)
            ? `2 行は別々に起こしているので、どちらかが外に出るのは約 ${(
                anyOut(
                  rows.map((r) => r.out!),
                  false,
                ) * 100
              ).toFixed(1)}%：`
            : `範囲を出した行の外に出るのは約 ${(
                anyOut(
                  rows.flatMap((r) => (r.out === null ? [] : [r.out])),
                  false,
                ) * 100
              ).toFixed(1)}%：`}
          {rows.map((r) => (
            <span key={r.text} className={s.bandLine}>
              {r.text}
            </span>
          ))}
        </p>
      );
      if (!center) {
        // 理論どおりでも、2つの標準偏差の大小が逆に見える頻度（標本の標準偏差の近似：相対の揺れ 1/√(2(k−1))）
        const v = (x: number) => (x * x) / (2 * (k - 1));
        const z = (sd.seB - sd.seA) / Math.sqrt(v(sd.seA) + v(sd.seB));
        notes.push(
          Math.abs(sd.seA - sd.seB) / Math.max(sd.seA, sd.seB) < 0.05
            ? `理論の標準誤差がほぼ同じなので、${k.toLocaleString()} 個ずつでは大小がどちらにも見える`
            : `理論どおりでも、2つの標準偏差の大小が逆に見えるのは、いまの ${k.toLocaleString()} 個ずつで ${about(normalCdf(-Math.abs(z)))}（正規の近似${few ? `。${few}なので目安` : ""}）`,
        );
        notes.push(`比：${f2(sd.seA / sd.seB)} 倍（理論の標準誤差の比）`);
      }
      switch (form) {
        case "frame": {
          // 2つの中心の差：理論では 0。別々に起こした平均どうしなので、差の目安は ±2√(seA²＋seB²)÷√k
          const dh = (2 * Math.sqrt(sd.seA ** 2 + sd.seB ** 2)) / Math.sqrt(k);
          notes.push(
            `2つの中心の差は理論では 0 で、いまは ${f2(meanOf(sd.b) - meanOf(sd.a))}。${k.toLocaleString()} 個ずつでは、理論どおりでも ±${f2(dh)} くらいは違って見える（その外に出るのは約 ${fmt(OUT2 * 100, 1)}%）。差の向きは半々で、「小さくなった」「大きくなった」のどちらにも見える`,
          );
          notes.push(
            `選ぶ世帯を増やすとばらつきは小さくなる（標準誤差 ${f2(sd.seA)} → ${f2(sd.seB)}）が、中心は名簿の平均 ${f1(frameMean)} のまま。町の平均との差 ${f1(frameMean - townMean)} は残る`,
          );
          if (nBig === 180)
            notes.push("名簿の 180 世帯を全部調べるとばらつき（標準誤差）は 0 になる。それでも町の平均との差は残る");
          ctrl = slider("2つ目の側で選ぶ世帯", nBig, (v) => setNBig(v), 20, 180, 20, "sv-n", `${nBig} 世帯`);
          break;
        }
        case "strat":
          notes.push(
            diff === 0
              ? "地区の差が 0 なら、層化しても単純無作為とほぼ同じ"
              : "地区の間の差は層化のばらつきに入らず、地区の中のばらつきだけが効く",
          );
          ctrl = slider("2つの地区の平均の差", diff, setDiff, 0, 8, 2, "sv-diff", `${diff} 千円`);
          break;
        case "cluster":
          notes.push(
            str === 0
              ? "町内会の傾向がない（世帯を町内会にでたらめに振り分けた）と、1 町内会の 20 世帯も町の縮図に近く、単純無作為とほぼ同じ"
              : "同じ町内会の世帯は似ているので、20 世帯を調べても 1 町内会ぶんの情報しかない",
          );
          ctrl = choiceRow(
            STRENGTHS.map((x) => x.name),
            str,
            setStr,
            "町内会の傾向",
            "sv-str",
          );
          break;
        case "period":
          notes.push(
            order === "group"
              ? "班の 5 世帯の並びの周期と、間隔 5 が合う。開始点が 1 番なら班長ばかり、ほかなら班長なしの 48 世帯になる。中心は町の平均のまま（偏らない）"
              : "五十音順に並べ替えると周期が消え、系統抽出は単純無作為とほぼ同じ",
          );
          ctrl = choiceRow(
            ["班ごと", "五十音順"],
            order === "group" ? 0 : 1,
            (i) => setOrder(i === 0 ? "group" : "kana"),
            "名簿の並び",
            "sv-order",
          );
          break;
        case "break":
          notes.push(
            Math.abs(ra - rd) < 1e-9
              ? `答える確率が同じなら、答えた世帯は選んだ世帯からの単純無作為抽出になり、中心は ${f2(E_AGREE / E_TOWN)}`
              : `ずれは答える確率の比（${f2(ra / rd)}）で決まる。中心は約 ${f2(respondCenter(E_AGREE / E_TOWN, ra, rd))}。比が同じなら、両方を半分にしても変わらない（答える世帯が減ってばらつきは大きくなる）`,
          );
          ctrl = (
            <>
              {slider(
                "賛成の世帯の答える確率",
                ra,
                (v) => setRa(Math.round(v * 10) / 10),
                0.2,
                1,
                0.1,
                "sv-ra",
                f1(ra),
              )}
              {slider(
                "反対の世帯の答える確率",
                rd,
                (v) => setRd(Math.round(v * 10) / 10),
                0.2,
                1,
                0.1,
                "sv-rd",
                f1(rd),
              )}
            </>
          );
          break;
      }
    } else if (form === "weight") {
      const res = A.rec.map((sd) => est.weight(sd, kBig));
      const thN = naiveMean(house, [kBig, N_SMALL - kBig]);
      tiles = [
        tile(
          "sv-got-1",
          `大家族 ${kBig}・それ以外 ${N_SMALL - kBig}：そのまま平均の中心`,
          f2(meanOf(res.map((x) => x.naive))),
          f2(thN),
        ),
        tile("sv-got-2", "層の割合で重みを付けた平均の中心", f2(meanOf(res.map((x) => x.weighted))), f2(houseMean)),
      ];
      extra = (
        <section className={s.card}>
          {strip(
            res.map((x) => x.naive),
            12,
            40,
            "sv-strip-a",
            "そのまま平均した値",
            [
              { x: thN, name: "th", strong: true },
              { x: houseMean, name: "town" },
            ],
          )}
          {strip(
            res.map((x) => x.weighted),
            12,
            40,
            "sv-strip-b",
            "重みを付けた平均",
            [{ x: houseMean, name: "th", strong: true }],
          )}
          <p className={s.muted} style={{ margin: 0 }}>
            点線（濃い）：理論の中心　点線（薄い）：町の平均 {f1(houseMean)} 千円
          </p>
        </section>
      );
      notes.push(
        kBig === PROP
          ? `大家族 ${PROP}・それ以外 ${N_SMALL - PROP} は層の大きさ（${SB}・${SR}）に比例した配分。そのまま平均しても重みを付けた平均と同じ中心になる`
          : `大家族は町の ${SB} なのに、${N_SMALL} 世帯の ${f2(kBig / N_SMALL)} を占める。そのまま平均すると大家族に引っ張られる`,
      );
      {
        // 2枚のタイルは同じ記録から出すので、どちらかが外に出るのは最大で和
        const k = res.length;
        const seN = Math.sqrt(
          (kBig / N_SMALL) ** 2 * srsVar(house[0]!, kBig) +
            ((N_SMALL - kBig) / N_SMALL) ** 2 * srsVar(house[1]!, N_SMALL - kBig),
        );
        const seW = Math.sqrt(stratVar(house, [kBig, N_SMALL - kBig]));
        const line = (name: string, th: number, se: number) =>
          `${name}の中心：${f2(th - (2 * se) / Math.sqrt(k))}〜${f2(th + (2 * se) / Math.sqrt(k))}`;
        band = (
          <p className={s.muted} data-testid="sv-band">
            理論どおりでも、取るたびに揺れる（{k.toLocaleString()} 個。ふつうはこの範囲。正規の近似）。2
            行は同じ標本から出しているので、どちらかが外に出るのは最大で約{" "}
            {(anyOut([OUT2, OUT2], true) * 100).toFixed(1)}%：
            <span className={s.bandLine}>{line("そのまま平均", thN, seN)}</span>
            <span className={s.bandLine}>{line("重みを付けた平均", houseMean, seW)}</span>
          </p>
        );
      }
      ctrl = slider("大家族から選ぶ数", kBig, setKBig, 2, 18, 1, "sv-k", `${kBig} 世帯（それ以外 ${N_SMALL - kBig}）`);
    } else if (form === "incl") {
      const hits = SCHOOL_SIZES.map(() => 0);
      for (const sd of A.rec) for (const k of est.incl(sd)) hits[k]! += 1;
      const k = A.rec.length;
      tiles = SCHOOL_SIZES.map((M, i) =>
        tile(
          `sv-got-${i + 1}`,
          `${M} 世帯の校区：選ばれた割合`,
          f3(hits[i]! / (M * k)),
          f3(twoStageIncl(4, SCH_PICK, M, SCH_N)),
        ),
      );
      // 校区が選ばれた標本の数は二項分布 B(k, 2/4)。選ばれた割合＝(10/M)×（選ばれた標本の数）÷k。4 行は同じ記録から出すので最大で和
      const b = countBand(k, SCH_PICK / 4);
      band = (
        <p className={s.muted} data-testid="sv-band">
          理論どおりでも、取るたびに揺れる。ふつうはこの範囲（校区が選ばれた標本の数が二項分布 B({k.toLocaleString()},
          1/2) の {b.lo}〜{b.hi} 個に入る確率 {fmt(b.prob * 100, 1)}%）。4
          行は同じ標本から出しているので、どれかが外に出るのは最大で約{" "}
          {(
            anyOut(
              SCHOOL_SIZES.map(() => 1 - b.prob),
              true,
            ) * 100
          ).toFixed(1)}
          %：
          {SCHOOL_SIZES.map((M) => (
            <span key={M} className={s.bandLine}>
              {M} 世帯の校区：{f3(((SCH_N / M) * b.lo) / k)}〜{f3(((SCH_N / M) * b.hi) / k)}
            </span>
          ))}
        </p>
      );
      notes.push(
        `選ばれた割合＝選ばれた世帯の数÷（校区の世帯の数×標本の個数）。校区が選ばれる確率 ${SCH_PICK}/4 と、校区の中で選ばれる確率 ${SCH_N}/校区の世帯の数 の積`,
      );
      notes.push(
        "同じ数ずつ選ぶと、小さい校区の世帯ほど選ばれやすい。校区の大きさに比例した数を選ぶと、どの世帯も同じ確率になる",
      );
    } else {
      extra = planCard();
      notes.push(
        `${PLAN_N2.toLocaleString()} 世帯の方が多いのは、偏りが約 ${fmt(planCross(), 3)} より小さいとき。偏り ${PLAN_BIAS_EX} ならおおよそ ${pct(inP(PLAN_BIAS_EX, se2))}（正規の近似）`,
      );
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
          <p className={s.muted} data-testid="sv-note">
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
        case "frame":
          return [
            `名簿から単純無作為に選ぶと、標本平均の期待値は名簿の 180 世帯の平均 ${f1(frameMean)} 千円（選ばれる確率がどの世帯も n/180）`,
            `町の平均 ${f1(townMean)} 千円との差 ${f1(frameMean - townMean)} は、名簿に載っていない 60 世帯から来る。選ぶ数 n は式に入らないので、n を増やしても変わらない（偏り）`,
            `n を増やして小さくなるのはばらつき（標準誤差）：n＝${N_SMALL} で ${f2(Math.sqrt(srsVar(frameTown.inFrame, N_SMALL)))}、n＝${N_BIG} で ${f2(Math.sqrt(srsVar(frameTown.inFrame, N_BIG)))}、180 世帯を全部調べると 0`,
            `偏りを消すには、名簿の外の世帯も選べるようにする。載っていない ${frameTown.outFrame.length} 世帯からも別に選び、名簿の側を ${IN_SH}、載っていない側を ${OUT_SH} の重みで合わせると、中心が町の平均になる（層化と同じ考え方）`,
            "題の問いへの答え：変わらない",
          ];
        case "weight":
          return [
            `大家族は町の ${SB} なのに、${K_BIG} 世帯ずつ選ぶと ${N_SMALL} 世帯の ${f2(K_BIG / N_SMALL)} を占める。そのまま平均した値の期待値は ${f2(K_BIG / N_SMALL)}×大家族の平均＋${f2(1 - K_BIG / N_SMALL)}×それ以外の平均＝${f1(naiveMean(house, [K_BIG, N_SMALL - K_BIG]))} 千円`,
            `層の割合（${SB}・${SR}）で重みを付けると、期待値は ${SB}×大家族の平均＋${SR}×それ以外の平均＝町の平均 ${f1(houseMean)} 千円（層化の推定量は不偏）`,
            `層の大きさに比例した数（大家族 ${PROP}・それ以外 ${N_SMALL - PROP}）を選ぶと、選ぶ数の割合が層の割合と同じになるので、そのまま平均しても重みを付けた平均と同じ中心になる`,
            "題の問いへの答え：大きい側にずれる",
          ];
        case "strat":
          return [
            "層化の推定量の分散は、層ごとの（層の中の）ばらつきだけで決まり、層の平均どうしの違いは入らない",
            `単純無作為では、地区の平均の差も世帯のばらつきに入る。この町では層化の標準誤差は単純無作為の約 ${f2(ratioStrat)} 倍`,
            "層の中が似ていて層の間が違う分け方ほど、層化が効く。地区の差が 0 ならほぼ同じ（配分が極端だと、単純無作為より悪くなることもある）",
            "題の問いへの答え：小さい",
          ];
        case "cluster":
          return [
            "集落抽出の推定値の分散は (1−m/K)×（集落の平均の分散）÷m で、集落の平均どうしの違いだけで決まる",
            `同じ町内会の世帯は似ているので、20 世帯を全部調べても「1 町内会ぶん」の情報しかない。この町では単純無作為の約 ${f1(ratioCl)} 倍`,
            `町内会を 2 つ選んで全部（40 世帯）調べると、標準誤差は 1 つのときの約 ${f2(Math.sqrt(clusterVar(clTown, 2) / clusterVar(clTown, 1)))} 倍。調べる単位（集落）を増やすほど小さくなる`,
            "題の問いへの答え：大きい",
          ];
        case "period":
          return [
            "5 世帯おきに選ぶ系統抽出は、開始点 1〜5 の 5 つの組を集落とみて、1 つを選ぶ集落抽出と同じ形（240＝48×5）",
            `名簿の並びの周期（班の 5 世帯）と間隔 5 が合うと、組ごとの平均が大きく違う（班長ばかりの組と、班長なしの組）。この名簿では単純無作為の約 ${f1(ratioSys)} 倍`,
            "最初の世帯を等しい確率で選ぶので、中心は町の平均のまま（偏りではなく、ばらつきが大きくなる）。名簿を並べ替えると周期が消え、単純無作為とほぼ同じ",
            "題の問いへの答え：大きい",
          ];
        case "incl":
          return [
            `ある世帯が選ばれるのは、その校区が選ばれ（${SCH_PICK}/4）、かつ校区の中で選ばれる（${SCH_N}/校区の世帯の数）とき。2 つの確率を掛ける`,
            `30 世帯の校区は (${SCH_PICK}/4)×(${SCH_N}/30)＝1/6、60 世帯は 1/12、90 世帯は 1/18。1/3 は 1 段目を忘れた値、1/12 は全体の 20÷240`,
            "選ばれる確率が世帯で違うので、そのまま平均すると小さい校区に引っ張られる。確率の逆数で重みを付けるか、校区の大きさに比例した数（5・10・10・15）を選ぶと、どの世帯も 1/12",
            `題の問いへの答え：${ch.answer}`,
          ];
        case "plan":
          return [
            `${PLAN_N1.toLocaleString()} 世帯の標準誤差は √(${PLAN_P}×${1 - PLAN_P}÷${PLAN_N1})≒${f3(se1)}、${PLAN_N2.toLocaleString()} 世帯は ≒${f3(se2)}`,
            `±${PLAN_H} に入る確率（正規の近似）：${PLAN_N1.toLocaleString()} 世帯は偏りなしでおおよそ ${pct(inP(0, se1))}、${PLAN_N2.toLocaleString()} 世帯は偏り ${PLAN_BIAS} でもおおよそ ${pct(inP(PLAN_BIAS, se2))}`,
            `偏りが約 ${fmt(planCross(), 3)} を超えると逆転する。偏りは標本を増やしても減らないので、偏りが大きい名簿なら、少なくても無作為に選んだ方が近い`,
            `題の問いへの答え：${ch.answer}`,
          ];
        case "break":
          return [
            `どの世帯も同じ確率で答えるなら、答えた世帯は選んだ世帯からの単純無作為抽出になり、中心は ${E_AGREE / E_TOWN}`,
            `賛成の方が答えやすい（${mech.agree}・${mech.disagree}）と、答えた世帯の中の賛成は ${E_AGREE / E_TOWN}×${mech.agree}÷(${E_AGREE / E_TOWN}×${mech.agree}＋${1 - E_AGREE / E_TOWN}×${mech.disagree})≒${f2(breakC)} に集まる`,
            "崩れているのは「答える確率が値によらない」という条件だけ。選び方は無作為のままでも、答えなかった世帯の分だけずれる（非標本誤差）",
            `ずれは答える確率の比で決まる。両方を半分（${mech.agree / 2}・${mech.disagree / 2}）にしても約 ${f2(respondCenter(E_AGREE / E_TOWN, mech.agree / 2, mech.disagree / 2))} のまま。回答率を上げるだけでは偏りが減らない`,
            `題の問いへの答え：${ch.answer}`,
          ];
      }
    })();
    body = (
      <section className={s.card} data-testid="sv-reason">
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

  function pct(v: number) {
    return v < 0.001 ? "0.1% 未満" : v > 0.999 ? "99.9% より大きい" : `${fmt(v * 100, 1)}%`;
  }
  /** 2つの側の確率が等しくなる偏り（二分法） */
  function planCross() {
    const target = inP(0, se1);
    let lo = 0,
      hi = 0.1;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (inP(m, se2) > target) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  }
  /** 偏りのつまみと、偏りごとの ±0.03 に入る確率の点（動かす） */
  function planCard() {
    const W = 320,
      HH = 150,
      L = 34,
      R = 8,
      T = 12,
      B = 122;
    const xs = Array.from({ length: 21 }, (_, i) => i * 0.005);
    const X = (v: number) => L + (v / 0.1) * (W - L - R);
    const Y = (v: number) => B - v * (B - T);
    const a = inP(0, se1);
    return (
      <section className={s.card}>
        <svg
          viewBox={`0 0 ${W} ${HH}`}
          className={s.svg}
          role="img"
          aria-label={`名簿の偏りごとの、${PLAN_N2.toLocaleString()} 世帯の推定が ±${PLAN_H} に入る確率と、${PLAN_N1.toLocaleString()} 世帯の確率の線`}
          data-testid="sv-plan-chart"
        >
          <line x1={L} x2={W - R} y1={B} y2={B} className={s.base} />
          <line x1={L} x2={W - R} y1={Y(a)} y2={Y(a)} className={s.pbTarget} />
          {xs.map((b) => (
            <circle
              key={b}
              cx={X(b)}
              cy={Y(inP(b, se2))}
              r={Math.abs(b - bias) < 1e-9 ? 5 : 2.5}
              className={Math.abs(b - bias) < 1e-9 ? s.pbPtOn : inP(b, se2) > a ? s.pbPtOk : s.pbPt}
            />
          ))}
          <text x={L - 4} y={Y(1) + 4} textAnchor="end" className={s.tick}>
            1
          </text>
          <text x={L - 4} y={B + 4} textAnchor="end" className={s.tick}>
            0
          </text>
          {[0, 0.05, 0.1].map((v) => (
            <text
              key={v}
              x={X(v)}
              y={HH - 6}
              textAnchor={v === 0 ? "start" : v === 0.1 ? "end" : "middle"}
              className={s.tick}
            >
              {v}
            </text>
          ))}
        </svg>
        <Keys
          items={[
            [
              "点",
              <>
                その偏りで、{PLAN_N2.toLocaleString()} 世帯の推定が ±{PLAN_H} に入る確率（濃い点：
                {PLAN_N1.toLocaleString()} 世帯より高い）
              </>,
            ],
            [
              "点線",
              <>
                無作為の {PLAN_N1.toLocaleString()} 世帯（おおよそ {pct(a)}）
              </>,
            ],
          ]}
        />
        <p className={s.muted} data-testid="sv-plan-now">
          偏り {f3(bias)}：{PLAN_N2.toLocaleString()} 世帯は {pct(inP(bias, se2))}、{PLAN_N1.toLocaleString()} 世帯は{" "}
          {pct(a)}（正規の近似）
        </p>
        {slider("名簿の偏り", bias, (v) => setBias(Math.round(v * 1000) / 1000), 0, 0.1, 0.005, "sv-bias", f3(bias))}
      </section>
    );
  }
}

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function SurveyEntry(props: {
  def: SurveyDef;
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
        : open === "frame" || open === "weight"
          ? "shift"
          : open === "incl"
            ? "prob"
            : open === "plan"
              ? "plan"
              : "spread";
    const groups: MenuGroup[] = (def.catalog ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      items: g.items
        .filter((it) => !it.retired)
        .map((it) =>
          it.open && ((SURVEY_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: formOf(it.open), title: it.title }
            : { id: it.id, key: short(it.id), form: "spread" as const, title: it.title, draft: true },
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
  const form: SurveyForm | "break" = cx
    ? "break"
    : (SURVEY_FORMS as readonly string[]).includes(pick)
      ? (pick as SurveyForm)
      : "frame";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <SurveyQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
