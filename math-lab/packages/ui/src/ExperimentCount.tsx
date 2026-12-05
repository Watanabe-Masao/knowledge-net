// ポアソン分布の実験室（model: count。stats2-course の issue 609。渡辺さん 2026-12-02）：1時間を n 個の区切りに分け、区切りごとに
// 「来る」を起こして1時間の件数を数える。何時間分もくり返し、件数ごとの時間の数（100 時間あたり）を棒に積み、理論の点と比べる。
// 1回の実験の単位の呼び名は「1時間」（応用は「2時間の枠」）。組・本と混ぜない（製本 ⑦ の 4）。
// 問いの形：mode（いちばん多い件数）・limit（区切りを細かくする）・cap（上限のある数え方と比べる）・mv（平均と分散）・
// apply（受けられる件数の設計）・break:<反例>（割合が時刻で変わる・続けて来る）。
// 照らしはいつも理論（countPmf・countMoments）から決め、予測や実験の値で決めない。λ は問いが決める（テーマは数える語だけ）。
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  aheadProb,
  anyOut,
  countBand,
  countHour,
  countMoments,
  countMomentsAt,
  countPmf,
  countPmfAt,
  createRandom,
  rateAt,
  type CountProc,
} from "@math-lab/engine";
import { FoundContext, LabShell, r2 } from "./labParts";
import { QuestionMenu, type MenuGroup } from "./ExperimentQuestion";
import { FORM_NAMES } from "./questions/common";
import { haptic, reduced } from "./motion";
import { useRunner } from "./runner";
import { VerdictHead } from "./probParts";
import s from "./Experiment.module.css";

type Range = { min: number; max: number; step: number };
export type CountTheme = {
  id: string;
  name: string;
  /** 古いデータの場面の絵文字。画面には出さない（画面の原則 18） */
  icon?: string;
  /** 数える語（件・人） */
  unit?: string;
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
type CountBreak = {
  id: string;
  name: string;
  /** 反例の場面の数える語・場面の文（テーマの代わりに出す。テーマの「互いに関係なく来る」とぶつからないように） */
  unit?: string;
  story?: string;
  breaks: string;
  /** schedule：割合が時刻で決まる（rates をくり返す）。streak：続けて来やすい（lam・carry）。split：時間帯で分けて数えるときの「昼」の時間 */
  mechanism: {
    kind: "schedule" | "streak" | "excite";
    rates?: number[];
    lam?: number;
    carry?: number;
    lo?: number;
    hi?: number;
    minutes?: number;
    split?: number[];
  };
  concept?: string;
  text: string;
};
export type CountDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "count";
  vary: { n: Range };
  start: { n: number };
  themes: CountTheme[];
  counterexamples?: CountBreak[];
  points?: string[];
  catalog?: { id: string; title: string; items: CatalogItem[] }[];
  /** 理由の式は持たない（ほかの実験室と同じ入口で読むための印） */
  reason?: undefined;
};

const STAGES = ["予測", "実験", "観察", "考察"] as const;
export type CountForm = "mode" | "limit" | "cap" | "mv" | "apply";
export const COUNT_FORMS: readonly CountForm[] = ["mode", "limit", "cap", "mv", "apply"];

/** 問いごとに決めた平均件数・区切り（予測の問いで聞く値。観察のつまみで動かしても照らしは変えない） */
const MODE_LAM = 2.5;
const LAM = 3;
const LIMIT_N = [10, 15, 20, 30, 60, 120, 300, 600, 3600];
const CAP_N = 5;
const CAP_K = 6;
const MV_LAMS = [1, 9];
const APPLY_LAM = 6; // 2時間の枠（1時間に3件）
/** ② 教材上の設定値：受けきれない枠の割合の上限（文の 5% もここから。stats2-course の issue 698） */
const APPLY_TAIL = 0.05;
const TAIL_T = `${Math.round(APPLY_TAIL * 100)}%`;
const APPLY_C = [10, 11, 9]; // 境目の下（9 件：8.4%）を入れ、いちばん少ないものを見当で選べないようにする（⑦ の 3）
const FINE = 3600;
const DEFAULT_SPLIT = [0, 1, 2, 3, 4];

const r2n = (x: number) => Math.round(x * 100) / 100;
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const per100 = (p: number) => `${Math.round(p * 1000) / 10}`;

/** 件数を起こし続けるフック。条件が変わったら、keep のときは前と同じ時間数をすぐ起こし直す（観察の段のつまみ。#609 の 11-30 の録画） */
function useCounts(proc: CountProc, seed: number, keep = false) {
  const rng = useRef(createRandom(seed));
  const [xs, setXs] = useState<number[]>([]);
  const count = useRef(0);
  count.current = xs.length;
  const { start, stop } = useRunner();
  const draw = (m: number, cur: number[]) => {
    const out = [...cur];
    for (let i = 0; i < m; i++) out.push(countHour(rng.current, proc, out.length));
    return out;
  };
  useEffect(() => {
    stop();
    rng.current = createRandom(seed);
    setXs(draw(keep ? count.current : 0, []));
  }, [JSON.stringify(proc), seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (c: number) => {
    stop();
    if (c <= 10 || reduced()) {
      setXs((cur) => draw(c, cur));
      return;
    }
    let done = 0;
    const per = Math.ceil(c / 10);
    start(() => {
      const m = Math.min(per, c - done);
      done += m;
      setXs((cur) => draw(m, cur));
      return done >= c; // 済んだら true（runner の決まり）
    }, 45);
  };
  /** 予測の段に戻ったとき、2つの条件をそろえて空にする（作り直さずに観察へ進めない。⑦ の 2） */
  const clear = () => {
    stop();
    rng.current = createRandom(seed);
    setXs([]);
  };
  const H = xs.length;
  const mean = H ? xs.reduce((a, x) => a + x, 0) / H : undefined;
  const variance = H > 1 ? xs.reduce((a, x) => a + (x - mean!) ** 2, 0) / (H - 1) : undefined;
  return { xs, run, clear, H, mean, variance };
}

/** 件数の棒（100 時間あたりの時間の数）と理論の点。hi の件数の棒は2つ目の色にし、名前を添える（色だけで伝えない。原則 7）。
 *  縦の物差しは理論から決め、起こした数で動かさない（原則 1） */
function Bars({
  xs,
  th,
  kmax,
  hi,
  hiLabel,
  label,
  unit,
  axis,
}: {
  xs: number[];
  th: number[];
  kmax: number;
  hi?: (k: number) => boolean;
  hiLabel?: string;
  label: string;
  unit: string;
  /** 横軸の名前（「1時間の件数」「2時間の枠の件数」） */
  axis: string;
}) {
  const W = 320,
    H = 182,
    T = 18,
    B = 128;
  const n = xs.length;
  const got = Array.from({ length: kmax + 1 }, () => 0);
  let over = 0;
  for (const x of xs) {
    if (x <= kmax) got[x]!++;
    else over++;
  }
  const share = got.map((c) => (n ? c / n : 0));
  const yMax = Math.max(1e-9, ...th) * 1.35;
  const bw = W / (kmax + 1);
  const X = (k: number) => k * bw;
  const Y = (p: number) => B - (Math.min(p, yMax) / yMax) * (B - T);
  const every = kmax > 20 ? 5 : kmax > 10 ? 2 : 1;
  const hiKs = hi ? got.map((_, k) => k).filter(hi) : [];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={label} data-testid="count-bars">
      {share.map((p, k) =>
        p > 0 ? (
          <rect
            key={k}
            x={X(k) + 1}
            y={Y(p)}
            width={Math.max(1, bw - 2)}
            height={B - Y(p)}
            className={hi?.(k) ? s.cntHi : s.bar}
            data-k={k}
          />
        ) : null,
      )}
      {th.map((p, k) => (
        <circle key={`t${k}`} cx={X(k) + bw / 2} cy={Y(p)} r={3} className={s.dot} />
      ))}
      {hiKs.length > 0 &&
        hiLabel &&
        (() => {
          // 名前は目立たせた棒の真上（理論の点と棒の高い方の上）。右の端なら右に寄せる
          const k0 = hiKs[0]!;
          const x0 = X(k0) + bw / 2;
          // 右の端に寄せると名前が左の高い棒に重なるので、そのときは図のいちばん上に置く
          const end = x0 > W - 90;
          return (
            <text
              x={end ? W : x0}
              y={11}
              textAnchor={end ? "end" : x0 < 30 ? "start" : "middle"}
              className={s.tick}
              data-testid="count-hi-label"
            >
              {hiLabel}
            </text>
          );
        })()}
      <line x1={0} x2={W} y1={B} y2={B} className={s.base} />
      {got.map((_, k) =>
        k % every === 0 ? (
          <text key={`x${k}`} x={X(k) + bw / 2} y={B + 14} textAnchor="middle" className={s.tick}>
            {k}
          </text>
        ) : null,
      )}
      {/* 凡例と横軸の名前は目盛りの下に（色と形だけで伝えない。原則 7）。字を 11px にすると1行に並ばないので2行にする（issue 664） */}
      <text x={0} y={B + 30} className={s.tick} data-testid="count-legend">
        棒：数えた割合　●：理論
      </text>
      <text x={0} y={B + 46} className={s.tick}>
        横：{axis}
        {over > 0 ? `（${kmax + 1}${unit}以上 ${over}）` : ""}
      </text>
    </svg>
  );
}

type QProps = { def: CountDef; item?: CatalogItem; seed?: number; onBack?: () => void };
type Cond = { proc: CountProc; name: string };

export function CountQ({ def, item, seed, onBack, form, cx }: QProps & { form: CountForm | "break"; cx?: CountBreak }) {
  const [stage, setStage] = useState(0);
  const [reached, setReached] = useState(0);
  const [theme, setTheme] = useState(def.themes[0]!);
  // 反例と応用は場面を問いが持つ（テーマを切り替えない。反例の場面の数える語・文はその反例から。応用は窓口の問い合わせ）
  const ownScene = form === "break" || form === "apply";
  const unit = form === "break" ? (cx?.unit ?? "件") : form === "apply" ? "件" : (theme.unit ?? "件");
  const [guess, setGuess] = useState<number | undefined>(undefined);
  const [limitI, setLimitI] = useState(LIMIT_N.length - 1);
  const [mvLam, setMvLam] = useState(MV_LAMS[1]!);
  // 反例 E-02 は、予測で聞いた「分けて数えた分散」から見せる（E-01 は「まとめて」から）
  const splitFirst = form === "break" && cx?.mechanism.kind !== "schedule";
  const [split, setSplit] = useState(splitFirst);
  useEffect(() => setGuess(undefined), [theme]);
  const slots = (lam: number, n = FINE): CountProc => ({ kind: "slots", lam, n });
  // つながる起き方は 6 秒の区切り（600 個）で起こす（確率の DP を画面で速く求めるため。割合が上がる分数より十分細かい）
  const EXC_N = 600;
  const breakProc: CountProc | undefined = cx
    ? cx.mechanism.kind === "schedule"
      ? { kind: "schedule", rates: cx.mechanism.rates ?? [LAM], n: FINE }
      : cx.mechanism.kind === "excite"
        ? {
            kind: "excite",
            lo: cx.mechanism.lo ?? 1,
            hi: cx.mechanism.hi ?? 10,
            m: Math.round(((cx.mechanism.minutes ?? 5) * EXC_N) / 60),
            n: EXC_N,
          }
        : { kind: "streak", lam: cx.mechanism.lam ?? LAM, n: FINE, carry: cx.mechanism.carry ?? 0 }
    : undefined;
  const noon = cx?.mechanism.split ?? DEFAULT_SPLIT;
  const dayLen = cx?.mechanism.kind === "schedule" ? (cx.mechanism.rates?.length ?? 10) : 10;
  const isNoon = (h: number) => noon.includes(h % dayLen);
  const conds: Cond[] = (() => {
    switch (form) {
      case "mode":
        return [{ proc: slots(MODE_LAM), name: `平均 ${MODE_LAM} ${unit}の1時間` }];
      case "limit":
        return [
          { proc: slots(LAM, LIMIT_N[0]), name: `${LIMIT_N[0]} 個に区切る` },
          { proc: slots(LAM, LIMIT_N[limitI]), name: `${LIMIT_N[limitI]!.toLocaleString()} 個に区切る` },
        ];
      case "cap":
        return [
          { proc: slots(LAM, CAP_N), name: `上限 ${CAP_N} ${unit}（二項分布）` },
          { proc: slots(LAM), name: "上限なし（ポアソン分布）" },
        ];
      case "mv":
        return [
          { proc: slots(MV_LAMS[0]!), name: `平均 ${MV_LAMS[0]} ${unit}` },
          { proc: slots(mvLam), name: `平均 ${mvLam} ${unit}` },
        ];
      case "apply":
        return [{ proc: slots(APPLY_LAM, FINE * 2), name: `2時間の枠（平均 ${APPLY_LAM} ${unit}）` }];
      case "break":
        return [
          { proc: slots(LAM), name: "比べる側（割合が一定・互いに関係なく来る）" },
          { proc: breakProc!, name: cx?.name ?? "" },
        ];
    }
  })();
  const seed0 = useMemo(() => seed ?? Date.now() % 100000, [seed]);
  const keep = stage === 2;
  const A = useCounts(conds[0]!.proc, seed0, keep);
  const Bc = useCounts((conds[1] ?? conds[0]!).proc, seed0 + 1, keep);
  const two = conds.length === 2;
  const go = (i: number) => {
    haptic();
    if (i === 0) {
      // 予測し直すときは、2つとも空にする（前の記録を残したまま観察へ進めない。時間数をそろえる）
      A.clear();
      Bc.clear();
      setLimitI(LIMIT_N.length - 1);
      setMvLam(MV_LAMS[1]!);
      setSplit(splitFirst);
    }
    setStage(i);
    setReached((r) => (i === 0 ? 0 : Math.max(r, i)));
  };
  // 棒の横の幅：比べる条件の理論で、裾の確率が 0.1% を切る所まで（起こした数で動かさない）
  const kmaxOf = (ps: CountProc[]) => {
    let k = 6;
    for (const p of ps) {
      const pm = countPmf(p, 60);
      let tail = 1,
        j = 0;
      while (j < 60 && tail > 0.001) tail -= pm[j++]!;
      k = Math.max(k, j);
    }
    return Math.min(60, k);
  };
  const kmax = kmaxOf(conds.map((c) => c.proc));
  const pmfs = conds.map((c) => countPmf(c.proc, kmax));
  const mom = conds.map((c) => countMoments(c.proc));
  const H = two ? Math.min(A.H, Bc.H) : A.H;
  const per = form === "apply" ? "枠" : "時間";
  // 照らしの理論（予測で聞いた条件で決める）
  const modeK = (() => {
    const pm = countPmf(slots(MODE_LAM), 12);
    return pm.indexOf(Math.max(...pm));
  })();
  const p0Fine = countPmf(slots(LAM), 0)[0]!;
  const p0Coarse = countPmf(slots(LAM, LIMIT_N[0]), 0)[0]!;
  // 上側の確率は、1 から引かずに上の件数の確率を直接足す（1−Σ だと二項分布の上限より上に 2e-16 が残り、0 と比べられない。公開前のレビュー 2026-12-02）
  const tailOf = (p: CountProc, k: number) =>
    countPmf(p, k + 80)
      .slice(k)
      .reduce((a, x) => a + x, 0);
  const capTail = [tailOf(slots(LAM, CAP_N), CAP_K), tailOf(slots(LAM), CAP_K)];
  const needC = (() => {
    const pm = countPmf(slots(APPLY_LAM, FINE * 2), 40);
    let c = 0,
      cum = pm[0]!;
    while (1 - cum > APPLY_TAIL) cum += pm[++c]!;
    void cum;
    return c;
  })();
  const ratio = breakProc ? countMoments(breakProc).variance / countMoments(breakProc).mean : 1;
  const noonRatio = breakProc
    ? countMomentsAt(breakProc, noon[0] ?? 0).variance / countMomentsAt(breakProc, noon[0] ?? 0).mean
    : 1;
  const pick = (t: CountTheme) => {
    haptic();
    setTheme(t);
  };
  // 予測の選び肢と、理論の答え（選び肢の字で決める。並びは問いごとに変え、答えの位置を寄せない。⑦ の 3）
  const ch: { ask: string; choices: string[]; answer: string } = (() => {
    switch (form) {
      case "mode":
        return {
          ask: `1時間に平均 ${MODE_LAM} ${unit}（1時間の平均件数を λ と書く。ここでは λ＝${MODE_LAM}）。1時間ごとに数えることを何時間もくり返すと、いちばん多い件数は？`,
          choices: [`2 ${unit}`, `平均 ${MODE_LAM} を切り上げた 3 ${unit}`, `1 ${unit}`],
          answer: modeK === 3 ? `平均 ${MODE_LAM} を切り上げた 3 ${unit}` : `${modeK} ${unit}`,
        };
      case "limit":
        return {
          ask: `1時間に平均 ${LAM} ${unit}。1時間を ${LIMIT_N[0]} 個の区切りに分け、区切りごとに確率 ${LAM}÷${LIMIT_N[0]} で来るとして数える。区切りを ${FINE.toLocaleString()} 個まで細かくすると、0 ${unit}の時間は 100 時間あたり何時間くらい？`,
          choices: [
            "0 時間に近づく",
            `約 ${Math.round(p0Coarse * 100)} 時間（${LIMIT_N[0]} 個のときと同じ）`,
            "約 5 時間",
          ],
          answer:
            Math.abs(p0Fine * 100 - 5) < 0.5
              ? "約 5 時間"
              : Math.abs(p0Fine - p0Coarse) < 0.005
                ? `約 ${Math.round(p0Coarse * 100)} 時間（${LIMIT_N[0]} 個のときと同じ）`
                : "0 時間に近づく",
        };
      case "cap": {
        // 上限なしの側の数を変えて並べる（数も確かめる。公開前のレビュー）。答えは理論の数に近いもの
        const cands = [1, Math.round(capTail[1]! * 100), 20];
        const c1 = "どちらも 0 時間",
          c2 = `上限なしは約 ${cands[0]} 時間（上限 ${CAP_N} ${unit}は 0 時間）`,
          c3 = `上限なしは約 ${cands[1]} 時間（上限 ${CAP_N} ${unit}は 0 時間）`;
        return {
          ask: `どちらも 1時間に平均 ${LAM} ${unit}。上限のある数え方（${CAP_N} 回の機会に、それぞれ確率 ${LAM / CAP_N} で来る）と、上限のない数え方。${CAP_K} ${unit}以上の時間は、100 時間あたり何時間？`,
          choices: [c2, c3, c1],
          answer: capTail[0]! < 1e-9 && capTail[1]! > 0.04 ? c3 : capTail[0]! < 1e-9 && capTail[1]! > 0.005 ? c2 : c1,
        };
      }
      case "mv": {
        const v0 = countMoments(slots(MV_LAMS[0]!)).variance,
          v1 = countMoments(slots(MV_LAMS[1]!)).variance;
        const same = Math.abs(v0 - MV_LAMS[0]!) < 0.05 && Math.abs(v1 - MV_LAMS[1]!) < 0.05;
        return {
          ask: `1時間に平均 ${MV_LAMS[0]} ${unit}と、平均 ${MV_LAMS[1]} ${unit}。件数のばらつき（分散）は、それぞれいくつくらい？`,
          choices: [
            `平均の2乗（${MV_LAMS[0]! ** 2} と ${MV_LAMS[1]! ** 2}）`,
            `平均と同じ（${MV_LAMS[0]} と ${MV_LAMS[1]}）`,
            `平均によらず同じくらい`,
          ],
          answer: same ? `平均と同じ（${MV_LAMS[0]} と ${MV_LAMS[1]}）` : "平均によらず同じくらい",
        };
      }
      case "apply":
        return {
          ask: `窓口への問い合わせは 1時間に平均 ${APPLY_LAM / 2} ${unit}（時間帯によらず同じ割合で、互いに関係なく来る。2時間の枠では平均 ${APPLY_LAM} ${unit}）。枠ごとに何${unit}まで受けられる体制にすれば、受けきれない枠が ${TAIL_T} 以下になる？（いちばん少ない件数）`,
          choices: APPLY_C.map((c) => `${c} ${unit}`),
          answer: `${needC} ${unit}`,
        };
      case "break":
        return cx?.mechanism.kind === "schedule"
          ? {
              ask: `${cx.name}：昼の ${noon.length} 時間は 1時間に平均 ${rateAt(breakProc!, noon[0] ?? 0)} ${unit}、ほかの時間は平均 ${rateAt(breakProc!, dayLen - 1)} ${unit}（1日の平均は ${r2(countMoments(breakProc!).mean)} ${unit}）。全部の時間をまとめて数えると、件数の分散は？`,
              choices: ["平均より大きい", `平均（${r2(countMoments(breakProc!).mean)}）と同じくらい`, "平均より小さい"],
              answer:
                ratio > 1.3
                  ? "平均より大きい"
                  : ratio < 0.77
                    ? "平均より小さい"
                    : `平均（${r2(countMoments(breakProc!).mean)}）と同じくらい`,
            }
          : {
              ask:
                cx?.mechanism.kind === "excite"
                  ? `1${unit}来ると、そのあと ${cx.mechanism.minutes} 分は来やすくなる（どの時間帯も同じ起き方で、1時間の平均は約 ${r2(countMoments(breakProc!).mean)} ${unit}）。昼の時間（1日10時間のうち最初の5時間）とほかの時間に分けて数えると、それぞれの分散は平均に戻る？`
                  : `${cx?.name ?? ""}：1${unit}来ると、続けてもう1${unit}来やすい（1時間の平均は ${LAM} ${unit}のまま）。昼の時間とほかの時間に分けて数えると、それぞれの分散は平均に戻る？`,
              choices: ["戻る（平均と同じくらい）", "平均より小さくなる", "戻らない（平均より大きいまま）"],
              answer:
                noonRatio > 1.3
                  ? "戻らない（平均より大きいまま）"
                  : noonRatio < 0.77
                    ? "平均より小さくなる"
                    : "戻る（平均と同じくらい）",
            };
    }
  })();
  const actual = ch.choices.indexOf(ch.answer);
  // 棒の中で目立たせる件数と、その名前
  const hiOf: { hi?: (k: number) => boolean; label?: string } =
    form === "limit"
      ? { hi: (k) => k === 0, label: `0 ${unit}` }
      : form === "cap"
        ? { hi: (k) => k >= CAP_K, label: `${CAP_K} ${unit}以上` }
        : form === "apply"
          ? {
              hi: (k) => k > (APPLY_C[guess ?? 0] ?? needC),
              label: `${(APPLY_C[guess ?? 0] ?? needC) + 1} ${unit}以上（受けきれない）`,
            }
          : {};
  const card = (
    c: Cond,
    I: ReturnType<typeof useCounts>,
    i: number,
    testid: string,
    part?: { name: string; xs: number[]; th: number[] },
  ) => (
    <section className={s.card}>
      <p className={s.h}>
        {part?.name ?? c.name}
        <span data-testid={testid} style={{ whiteSpace: "nowrap" }}>
          {(part?.xs ?? I.xs).length ? `${(part?.xs ?? I.xs).length.toLocaleString()} ${per}` : `0 ${per}`}
        </span>
      </p>
      <Bars
        xs={part?.xs ?? I.xs}
        th={part?.th ?? pmfs[i]!}
        kmax={kmax}
        hi={hiOf.hi}
        hiLabel={hiOf.label}
        label={part?.name ?? c.name}
        unit={unit}
        axis={
          form === "apply"
            ? `2時間の枠の${unit === "人" ? "人数" : "件数"}`
            : `1時間の${unit === "人" ? "人数" : "件数"}`
        }
      />
    </section>
  );
  // 場面の文：反例はその反例の文、応用は問いの文に場面を書く。ほかはテーマの文に「時間帯によらず同じ割合で、互いに関係なく来るとする」を添える
  const story =
    form === "break"
      ? (cx?.story ?? "")
      : form === "apply"
        ? "窓口への問い合わせ。2時間ごとの枠に分けて件数を数えることを、何日分もくり返す。"
        : `${theme.story ?? ""}時間帯によらず同じ割合で、互いに関係なく来るとする。`;
  let body: ReactNode, cta: ReactNode;
  if (stage === 0) {
    body = (
      <>
        {!ownScene && def.themes.length > 1 && (
          <div className={s.themes} role="radiogroup" aria-label="テーマ">
            {def.themes.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t.id === theme.id} onClick={() => pick(t)}>
                {t.name}
              </button>
            ))}
          </div>
        )}
        <section className={s.card}>
          <p className={s.h}>
            場面<span>{form === "break" ? (cx?.name ?? "") : form === "apply" ? "窓口" : theme.name}</span>
          </p>
          {story && (
            <p className={s.story} data-testid="count-story">
              {story}
            </p>
          )}
          {/* 反例の説明の文（cx.text）は結果を言うので、予測の段では出さない（⑦：予測の前に答えを見せない） */}
        </section>
        <section className={s.card}>
          <p className={s.h}>{ch.ask}</p>
          <div className={s.choice} role="radiogroup" aria-label="予測" data-testid="count-pred">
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
        data-testid="count-to-run"
      >
        {guess === undefined ? "まず予測を選ぶ" : "この予測で数えてみる"}
      </button>
    );
  } else if (stage === 1) {
    body = (
      <>
        {card(conds[0]!, A, 0, "count-h1")}
        {two && card(conds[1]!, Bc, 1, "count-h2")}
        <p className={s.muted}>
          棒は 1{per === "枠" ? "つの枠" : "時間"}ごとに数えた件数の分かれ方（その件数だった{per}の割合）。点は理論
        </p>
      </>
    );
    const runBoth = (c: number) => {
      A.run(c);
      if (two) Bc.run(c);
    };
    cta = (
      <>
        <div className={s.two}>
          <button type="button" className={s.secondary} onClick={() => runBoth(10)} data-testid="count-run-10">
            10 {per}
          </button>
          <button type="button" className={s.primary} onClick={() => runBoth(1000)} data-testid="count-run-1000">
            ▶ 1000 {per}
          </button>
        </div>
        <button
          type="button"
          className={s.next}
          disabled={H < 100}
          onClick={() => go(2)}
          data-testid="count-to-observe"
        >
          {H < 100 ? `あと ${100 - H} ${per}で観察できる` : "観察する →"}
        </button>
      </>
    );
  } else if (stage === 2) {
    const ok = guess === actual;
    const theory = (() => {
      switch (form) {
        case "mode":
          return `いちばん起こりやすいのは ${modeK} ${unit}（確率 ${pct(countPmf(slots(MODE_LAM), modeK)[modeK]!)}）`;
        case "limit":
          return `0 ${unit}の時間は 100 時間あたり ${per100(p0Coarse)} → ${per100(p0Fine)} 時間（e⁻³≒${Math.round(Math.exp(-3) * 10000) / 10000}）`;
        case "cap":
          return `${CAP_K} ${unit}以上は 100 時間あたり 上限 ${CAP_N}：${per100(capTail[0]!)}・上限なし：${per100(capTail[1]!)} 時間`;
        case "mv":
          return `ポアソン分布の分散は λ：${MV_LAMS.join(" と ")}（平均と同じ）`;
        case "apply":
          return `${needC} ${unit}までなら受けきれない枠は ${pct(tailOf(slots(APPLY_LAM, FINE * 2), needC + 1))}（${needC - 1} ${unit}では ${pct(tailOf(slots(APPLY_LAM, FINE * 2), needC))}）`;
        case "break":
          return cx?.mechanism.kind === "schedule"
            ? `まとめた分散 ${r2(countMoments(breakProc!).variance)}・平均 ${r2(countMoments(breakProc!).mean)}`
            : `昼だけの分散 ${r2(countMomentsAt(breakProc!, noon[0] ?? 0).variance)}・平均 ${r2(countMomentsAt(breakProc!, noon[0] ?? 0).mean)}`;
      }
    })();
    const tile = (id: string, name: string, got: string, th: string) => (
      <div data-testid={id} key={id}>
        {name}
        <b>{got}</b>
        <i>理論 {th}</i>
      </div>
    );
    const num = (x: number | undefined) => (x === undefined ? "—" : r2(x));
    const shareOf = (I: ReturnType<typeof useCounts>, f: (k: number) => boolean) =>
      I.H ? I.xs.filter(f).length / I.H : undefined;
    // 揺れの目安：その件数の時間の数は二項分布 B(時間数, 確率) に従う（正確な分布で出す。docs/rollout.md 6）
    // タイルと同じ単位で書く（100 時間あたり。応用は % ）。範囲は二項分布で数えた時間の数を、いまの時間数で割ったもの
    const band = (p: number, name: string, I: ReturnType<typeof useCounts>) => {
      if (I.H < 1) return undefined;
      const b = countBand(I.H, p);
      const f = (c: number) => (form === "apply" ? pct(c / I.H) : per100(c / I.H));
      const r = b.lo === b.hi ? f(b.lo) : `${f(b.lo)}〜${f(b.hi)}`;
      return {
        text: `${name}：${r}${form === "apply" ? "" : " 時間（100 時間あたり）"}（入る確率 ${pct(b.prob)}）`,
        out: 1 - b.prob,
      };
    };
    const bandRows = (() => {
      switch (form) {
        case "mode": {
          const pm = countPmf(slots(MODE_LAM), 4);
          return [band(pm[2]!, `2 ${unit}の時間`, A), band(pm[3]!, `3 ${unit}の時間`, A)];
        }
        case "limit":
          return [
            band(p0Coarse, `0 ${unit}（${conds[0]!.name}）`, A),
            band(pmfs[1]![0]!, `0 ${unit}（${conds[1]!.name}）`, Bc),
          ];
        case "cap":
          return [band(capTail[1]!, `${CAP_K} ${unit}以上（上限なし）`, Bc)];
        case "apply": {
          const c = APPLY_C[guess ?? 0] ?? needC;
          return [band(tailOf(slots(APPLY_LAM, FINE * 2), c + 1), `受けきれない枠（${c} ${unit}まで）`, A)];
        }
        default:
          return [];
      }
    })().filter((r): r is { text: string; out: number } => r !== undefined);
    const bandLines = bandRows.map((r) => r.text);
    // 2行のどちらかが外に出る確率（⑦ の 2。stats2-course の issue 659）。行ごとの入る確率は二項分布で正確に出しているので、その値から：
    // 別々に数えた2つ（limit）は余事象 1−Π(入る確率)、同じ時間から数えた2行（mode）は和で抑えた上限（engine の anyOut）
    const bandAny =
      bandRows.length === 2
        ? anyOut(
            bandRows.map((r) => r.out),
            form !== "limit",
          )
        : undefined;
    // 時間帯で分けて数える（反例の観察）
    const bandOf = (I: ReturnType<typeof useCounts>, f: (h: number) => boolean) => {
      const ys = I.xs.filter((_, h) => f(h));
      const m = ys.length ? ys.reduce((a, x) => a + x, 0) / ys.length : undefined;
      const v = ys.length > 1 ? ys.reduce((a, x) => a + (x - m!) ** 2, 0) / (ys.length - 1) : undefined;
      return { m, v, n: ys.length };
    };
    body = (
      <>
        <div className={ok ? s.ok : s.ng} data-testid="exp-verdict">
          {/* 観察で条件を問いから動かしたら、最初の問いの答え合わせと書く（stats2-course の issue 689） */}
          <VerdictHead
            moved={(form === "limit" && limitI !== LIMIT_N.length - 1) || (form === "mv" && mvLam !== MV_LAMS[1])}
            cond={
              form === "limit" ? `${FINE.toLocaleString()} 個に区切る` : `平均 ${MV_LAMS[0]} と ${MV_LAMS[1]} ${unit}`
            }
          />
          <b>{ok ? "✓ 予測どおり" : "✗ 予測と違った"}</b>　「{ch.answer}」（理論：{theory}）。予測は「
          {ch.choices[guess!]}」。
          <span className={s.shape}>
            {form === "mode"
              ? "棒の高い所と、点（理論）の高い所を比べる"
              : form === "mv" || form === "break"
                ? "下のタイルの平均と分散を、理論と比べる"
                : "目立たせた棒の高さを、点（理論）と下のタイルで比べる"}
          </span>
        </div>
        {form === "break" && (
          // 切り替えは図の上に置く。分けると、下の2つ目の図も昼の時間とほかの時間の2つに分かれる（図ごと替わる。12-02 の確認：図が変わらないと、押しても効かなかったと受け取りやすい）
          <section className={s.card}>
            <div className={s.choice} role="radiogroup" aria-label="数え方" data-testid="count-split">
              {["まとめて数える", "時間帯で分けて数える"].map((t, i) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={split === (i === 1)}
                  onClick={() => {
                    haptic();
                    setSplit(i === 1);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </section>
        )}
        {card(conds[0]!, A, 0, "count-h1")}
        {two &&
          (form === "break" && split
            ? [true, false].map((nn) => {
                const hour = nn
                  ? (noon[0] ?? 0)
                  : (Array.from({ length: dayLen }, (_, h) => h).find((h) => !isNoon(h)) ?? 0);
                return (
                  <div key={String(nn)} data-testid={nn ? "count-part-noon" : "count-part-other"}>
                    {card(conds[1]!, Bc, 1, nn ? "count-h2" : "count-h3", {
                      name: `${cx?.name ?? ""}：${nn ? "昼の時間" : "ほかの時間"}`,
                      xs: Bc.xs.filter((_, h) => isNoon(h) === nn),
                      th: countPmfAt(breakProc!, hour, kmax),
                    })}
                  </div>
                );
              })
            : card(conds[1]!, Bc, 1, "count-h2"))}
        {form === "limit" && (
          <section className={s.card}>
            <label className={s.peak}>
              <span>区切りの数（変えると、同じ時間数で数え直す）</span>
              <b data-testid="count-n">{LIMIT_N[limitI]!.toLocaleString()} 個</b>
              <input
                type="range"
                min={0}
                max={LIMIT_N.length - 1}
                step={1}
                value={limitI}
                style={{ "--fill": `${(limitI / (LIMIT_N.length - 1)) * 100}%` } as CSSProperties}
                onChange={(e) => setLimitI(Number(e.target.value))}
                aria-label="区切りの数"
              />
            </label>
            <p className={s.muted} data-testid="count-now">
              いまの {LIMIT_N[limitI]!.toLocaleString()} 個では、0 {unit}の時間は理論 100 時間あたり{" "}
              {per100(pmfs[1]![0]!)} 時間
            </p>
          </section>
        )}
        {form === "mv" && (
          <section className={s.card}>
            <label className={s.peak}>
              <span>2つ目の平均件数（変えると、同じ時間数で数え直す）</span>
              <b data-testid="count-lam">
                {mvLam} {unit}
              </b>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={mvLam}
                style={{ "--fill": `${((mvLam - 1) / 11) * 100}%` } as CSSProperties}
                onChange={(e) => setMvLam(Number(e.target.value))}
                aria-label="2つ目の平均件数"
              />
            </label>
          </section>
        )}

        <div className={s.tiles}>
          {form === "mode" &&
            tile(
              "count-mode",
              "いちばん多い件数",
              A.H
                ? `${(() => {
                    const g = Array.from({ length: kmax + 1 }, (_, k) => A.xs.filter((x) => x === k).length);
                    return g.indexOf(Math.max(...g));
                  })()} ${unit}`
                : "—",
              `${modeK} ${unit}`,
            )}
          {form === "limit" &&
            conds.map((c, i) =>
              tile(
                `count-p0-${i + 1}`,
                `0 ${unit}の時間（${c.name}。100 時間あたり）`,
                (() => {
                  const sh = shareOf(i === 0 ? A : Bc, (k) => k === 0);
                  return sh === undefined ? "—" : per100(sh);
                })(),
                per100(pmfs[i]![0]!),
              ),
            )}
          {form === "cap" &&
            conds.map((c, i) =>
              tile(
                `count-tail-${i + 1}`,
                `${CAP_K} ${unit}以上（${c.name}。100 時間あたり）`,
                (() => {
                  const sh = shareOf(i === 0 ? A : Bc, (k) => k >= CAP_K);
                  return sh === undefined ? "—" : per100(sh);
                })(),
                per100(capTail[i]!),
              ),
            )}
          {form === "apply" &&
            (() => {
              const c = APPLY_C[guess ?? 0] ?? needC;
              const sh = shareOf(A, (k) => k > c);
              return tile(
                "count-over",
                `受けきれない枠（${c} ${unit}まで）`,
                sh === undefined ? "—" : pct(sh),
                pct(tailOf(slots(APPLY_LAM, FINE * 2), c + 1)),
              );
            })()}
          {(form === "mv" || (form === "break" && !split)) &&
            conds.flatMap((c, i) => {
              const I = i === 0 ? A : Bc;
              return [
                tile(`count-mean-${i + 1}`, `平均（${c.name}）`, num(I.mean), r2(mom[i]!.mean)),
                tile(
                  `count-var-${i + 1}`,
                  `分散（${c.name}）`,
                  num(I.variance),
                  // 細かく区切った一定の割合は、ポアソン分布の理論 λ を出す（区切りの二項分布の 8.98 などを出さない）
                  c.proc.kind === "slots" && c.proc.n >= FINE ? r2(c.proc.lam) : r2(mom[i]!.variance),
                ),
              ];
            })}
          {form === "break" &&
            split &&
            [true, false].flatMap((nn) => {
              const g = bandOf(Bc, (h) => isNoon(h) === nn);
              const hour = nn
                ? (noon[0] ?? 0)
                : (Array.from({ length: dayLen }, (_, h) => h).find((h) => !isNoon(h)) ?? 0);
              const th = countMomentsAt(breakProc!, hour);
              const nm = nn ? "昼の時間" : "ほかの時間";
              return [
                tile(`count-split-mean-${nn ? 1 : 2}`, `平均（${nm}）`, num(g.m), r2(th.mean)),
                tile(`count-split-var-${nn ? 1 : 2}`, `分散（${nm}）`, num(g.v), r2(th.variance)),
              ];
            })}
        </div>
        <p className={s.muted} data-testid="count-band">
          {bandLines.length > 0 && (
            <>
              {`理論どおりでも、数えるたびに揺れる。いまの ${H.toLocaleString()} ${per}なら、ふつうはこの範囲（二項分布から）：`}
              {bandLines.map((l) => (
                <span key={l} className={s.bandLine}>
                  {l}
                </span>
              ))}
            </>
          )}
          {bandAny === undefined
            ? ""
            : form === "limit"
              ? `（2つは別々に数えているので、どちらかが外に出ることも理論どおりで約 ${pct(bandAny)} ある）`
              : `（同じ時間から数えた2行なので、どちらかが外に出ることは、理論どおりでも最大で約 ${pct(bandAny)} ある）`}
          {form === "mode" &&
            A.H > 0 &&
            (() => {
              // いちばん高い棒が頂（2 件）から隣（3 件）にずれる確率（多項分布で正確に。時間数が多いと数えない）
              const pm = countPmf(slots(MODE_LAM), 4);
              const a = aheadProb(A.H, pm[modeK]!, pm[modeK + 1]!);
              return a === undefined
                ? ""
                : `${modeK + 1} ${unit}の棒が ${modeK} ${unit}の棒より高くなることも、理論どおりで約 ${pct(a)} ある（いまの ${A.H.toLocaleString()} 時間。100 時間なら約 ${pct(aheadProb(100, pm[modeK]!, pm[modeK + 1]!)!)}）。`;
            })()}
          {(form === "mv" || form === "break") &&
            (() => {
              // 分散の揺れの目安（おおよそ）：s² の標準偏差 ≒ √{(μ4 − σ⁴(n−3)/(n−1))/n}。ポアソン分布は μ4＝λ＋3λ²。±2 個ぶん。
              // タイルと同じ群・同じ時間数で出す（分けて数えたときは、その群の時間数。公開前のレビュー 2026-12-02）
              const rng = (lam: number, n0: number) => {
                const sd = Math.sqrt((lam + 3 * lam * lam - (lam * lam * (n0 - 3)) / (n0 - 1)) / n0);
                return `${r2(Math.max(0, lam - 2 * sd))}〜${r2(lam + 2 * sd)}`;
              };
              const groups: { name: string; lam: number; n: number }[] =
                form === "mv"
                  ? [
                      { name: `平均 ${MV_LAMS[0]} ${unit}`, lam: MV_LAMS[0]!, n: A.H },
                      { name: `平均 ${mvLam} ${unit}`, lam: mvLam, n: Bc.H },
                    ]
                  : split
                    ? [true, false].map((nn) => {
                        const hour = nn
                          ? (noon[0] ?? 0)
                          : (Array.from({ length: dayLen }, (_, h) => h).find((h) => !isNoon(h)) ?? 0);
                        return {
                          name: nn ? "昼の時間" : "ほかの時間",
                          lam: r2n(countMomentsAt(breakProc!, hour).mean),
                          n: Bc.xs.filter((_, h) => isNoon(h) === nn).length,
                        };
                      })
                    : [{ name: "比べる側", lam: LAM, n: A.H }];
              const ok = groups.filter((g) => g.n >= 4);
              if (!ok.length) return "";
              return (
                <>
                  分散も数えるたびに揺れる。同じ平均のポアソン分布なら、分散はおおよそこの範囲（4次の積率から求めたおおよその幅）：
                  {ok.map((g) => (
                    <span key={g.name} className={s.bandLine}>
                      {`${g.name}（平均 ${g.lam}・${g.n.toLocaleString()} 時間）：${rng(g.lam, g.n)}`}
                    </span>
                  ))}
                </>
              );
            })()}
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
        case "mode":
          return [
            `ポアソン分布の確率は P(X＝k)＝e^(−λ)λᵏ÷k!。隣どうしの比は P(k)÷P(k−1)＝λ÷k`,
            `λ＝${MODE_LAM} なら、k＝2 までは比が 1 より大きく（増え）、k＝3 で ${MODE_LAM}÷3＝${r2(MODE_LAM / 3)}（減る）。だから山の頂は ${modeK} ${unit}`,
            "山の頂は平均より少し左にあり、右へ裾を引く。平均が大きく見えるのは、ときどき多い時間があるから",
            "λ が整数（たとえば 3）なら、k＝λ−1 と k＝λ の確率がちょうど同じになり、頂が2つ並ぶ",
            `題の問いへの答え：平均 ${MODE_LAM} ${unit}のとき、いちばん多いのは ${modeK} ${unit}（平均より少ない）`,
          ];
        case "limit":
          return [
            `区切りが n 個なら、0 ${unit}の確率は「どの区切りでも来ない」＝(1−${LAM}÷n)ⁿ`,
            `n＝10 で ${r2(p0Coarse)}、n＝60 で ${r2(countPmf(slots(LAM, 60), 0)[0]!)}、n＝${FINE.toLocaleString()} で ${r2(p0Fine)}。細かくするほど増えるが、ある値で止まる`,
            `(1−λ÷n)ⁿ は n を大きくすると e^(−λ) に近づく（e の定義と同じ形）。λ＝${LAM} なら e⁻³＝${r2(Math.exp(-3))}`,
            "1つの区切りに2件来ることを考えなくてよいほど細かくすると、件数の分布は二項分布 B(n, λ÷n) からポアソン分布 Po(λ) に移る（ほかの件数の確率も同じように落ち着く）",
            `題の問いへの答え：区切りを細かくしても 0 時間には近づかず、100 時間あたり約 ${Math.round(p0Fine * 100)} 時間に落ち着く`,
          ];
        case "cap":
          return [
            `上限のある数え方は二項分布 B(${CAP_N}, ${LAM / CAP_N})。機会が ${CAP_N} 回しかないので、${CAP_K} ${unit}以上は起こりえない（確率 0）`,
            `ポアソン分布には上限がない。平均 ${LAM} ${unit}でも ${CAP_K} ${unit}以上の時間が 100 時間あたり約 ${per100(capTail[1]!)} 時間ある`,
            "同じ平均でも、上限のある数え方は外れ方が小さく、上限のない数え方は大きい側へ長く裾を引く",
            "どれだけばらつくかは、次の問い（平均と分散）で確かめる",
            `題の問いへの答え：${CAP_K} ${unit}以上は、上限 ${CAP_N} ${unit}では 0 時間、上限なしでは 100 時間あたり約 ${Math.round(capTail[1]! * 100)} 時間`,
          ];
        case "mv":
          return [
            "区切りが n 個の二項分布の分散は n×(λ÷n)×(1−λ÷n)＝λ(1−λ÷n)。細かくすると λ に近づく",
            "だからポアソン分布では、平均も分散も λ。平均が 9 なら分散も 9（標準偏差は 3）",
            "平均が大きいほどばらつきも大きいが、平均の2乗ほどには増えない",
            "逆は言えない：平均と分散が同じでも、ポアソン分布とは限らない（形や起き方も確かめる）",
            `題の問いへの答え：分散は平均と同じ（${MV_LAMS[0]} と ${MV_LAMS[1]}）`,
          ];
        case "apply":
          return [
            `2時間の枠の件数は、平均 ${APPLY_LAM / 2}×2＝${APPLY_LAM} のポアソン分布（長さ t の時間は平均 λt）`,
            `受けきれないのは「件数＞受けられる数 c」のとき。確率は 1−P(X≦c)`,
            `c＝${needC - 1} なら ${pct(tailOf(slots(APPLY_LAM, FINE * 2), needC))}、c＝${needC} なら ${pct(tailOf(slots(APPLY_LAM, FINE * 2), needC + 1))}。${TAIL_T} 以下になるいちばん少ない c は ${needC}`,
            `平均の2倍（${APPLY_LAM * 2}）は多すぎ、平均＋2×標準偏差（${r2(APPLY_LAM + 2 * Math.sqrt(APPLY_LAM))}）は正規分布で近似した目安。裾の確率を直接足すと ${needC} ${unit}で足りる`,
            `題の問いへの答え：${needC} ${unit}まで受けられる体制にすれば、受けきれない枠は ${TAIL_T} 以下`,
          ];
        case "break":
          return cx?.mechanism.kind === "schedule"
            ? [
                "昼の時間だけ・ほかの時間だけを見ると、それぞれは割合が一定で、件数はポアソン分布（分散≒平均）。1日の合計の件数もポアソン分布のまま",
                `外れるのは、全部の時間帯から集めた「1時間の件数」の分布。割合の違う時間が混ざるので、分散＝時間の中のばらつきの平均＋時間ごとの平均のばらつき（${r2(countMoments(breakProc!).variance)}）になり、平均（${r2(countMoments(breakProc!).mean)}）より大きい`,
                "「平均 λ のポアソン過程」と言えるのは、起きる平均の割合 λ が一定のとき。割合が時刻で変わるなら、1日の1時間をまとめて1つのポアソン分布にしてはいけない",
                "時間帯で分けて数えると、それぞれはポアソン分布に戻る（観察の「時間帯で分けて数える」）",
                "分散が平均より大きいことから、ポアソン過程の条件のどれかが崩れていることは分かるが、どれが崩れたかは分からない（E-02 の続けて来るクレームも同じように大きくなる）",
                `題の問いへの答え：まとめて数えると分散は平均より大きい（${r2(countMoments(breakProc!).variance)}）`,
              ]
            : [
                `1${unit}来ると、そのあとしばらく来やすくなる。件数は「来ない時間」と「まとまって来る時間」に分かれ、分散が平均より大きくなる（約 ${r2(ratio)} 倍）`,
                "これは割合が時刻で変わったせいではない。どの時間帯を取り出しても、同じように続けて来る。崩れているのは「重ならない時間の件数が互いに独立」",
                "だから時間帯で分けて数えても、分散は平均に戻らない。割合が時刻で変わる反例（昼に集中する来店）とは、ここで見分けられる",
                "分散が平均より大きいことから、ポアソン過程の条件のどれかが崩れていることは分かるが、どれが崩れたかは分からない。時間帯ごとに分けて見る・続けて起きているかを見る・同じ瞬間に重なっているか（団体で来るか）を見る、で切り分ける",
                "題の問いへの答え：時間帯で分けても、分散は平均より大きいまま（互いに関係なく来る、が崩れている）",
              ];
      }
    })();
    body = (
      <section className={s.card} data-testid="count-reason">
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
const COUNT_FORM_NAME: Record<string, keyof typeof FORM_NAMES> = {
  mode: "shape",
  limit: "conv",
  cap: "compare",
  mv: "var",
  apply: "prob",
};

/** 入口：テーマ体系（まとまり → 問い）。open のない問いは「まだ」 */
export function CountEntry(props: {
  def: CountDef;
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
          it.open && ((COUNT_FORMS as readonly string[]).includes(it.open) || cxOf(it.open))
            ? { id: it.open, key: short(it.id), form: COUNT_FORM_NAME[it.open] ?? "break", title: it.title }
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
  const form: CountForm | "break" = cx
    ? "break"
    : (COUNT_FORMS as readonly string[]).includes(pick)
      ? (pick as CountForm)
      : "mode";
  return (
    <FoundContext.Provider value={props.found?.(item)}>
      <CountQ key={pick} def={def} item={item} seed={props.seed} onBack={back} form={form} cx={cx} />
    </FoundContext.Provider>
  );
}
