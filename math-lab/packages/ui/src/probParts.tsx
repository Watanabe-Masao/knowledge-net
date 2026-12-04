// 事象と確率の実験室（stats2-course の issue 680）の画面の共通の部品：記録を貯めるフック・揺れの行・数の書き方。
// ExperimentProb（A〜E の問い）と ExperimentProbPlan（応用の F の問い）が使う。
import { useEffect, useRef, useState } from "react";
import { countBand, createRandom, type Random } from "@math-lab/engine";
import { reduced } from "./motion";
import { useRunner } from "./runner";
import s from "./Experiment.module.css";

export const fmt = (v: number, d = 2) => String(Number(v.toFixed(d)));
/** 予測の答えは、理論の値に最も近い選び肢（選び肢の文の最初の数で比べる）。答えの文を手で書かない（stats2-course の issue 698） */
export const nearestChoice = (choices: readonly string[], v: number): string => {
  const num = (c: string) => Number(c.match(/\d+(?:\.\d+)?/)?.[0] ?? NaN);
  return choices.reduce((a, c) => (Math.abs(num(c) - v) < Math.abs(num(a) - v) ? c : a));
};
/** 確率を小数3桁で。0.9995 以上を 1 に、0.0005 未満の正の値を 0 に丸めて見せない（1 に届かない・0 にならない量を丸めで言い換えない） */
export const fmtP = (v: number) =>
  v >= 0.9995 && v < 1 ? "0.999 より大きい" : v > 0 && v < 0.0005 ? "0.001 未満" : fmt(v, 3);
/** 有効数字3桁（0.8ⁿ のように小さくなる量） */
export const sig3 = (v: number) => String(Number(v.toPrecision(3)));
export const pct1 = (p: number) => `${(p * 100).toFixed(1)}%`;
/** 入る確率：99.95% 以上を 100.0% に丸めて見せない（⑦ の 2） */
export const pctIn = (p: number) => (p >= 0.9995 ? "99.9% より大きい" : pct1(p));
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[Number(d)]!);
export const frac = (v: number) => {
  for (let q = 1; q <= 36; q++) {
    const p = Math.round(v * q);
    if (Math.abs(p / q - v) < 1e-9) return q === 1 ? String(p) : `${p}/${q}`;
  }
  return fmt(v, 3);
};

/** 再挑戦（もう一度予測する）ごとの種：試行の番号 trial で決まる新しい種（trial 0 は元の種のまま。同じ試行の中では変えない） */
export const trialSeed = (seed: number, trial: number) => (trial === 0 ? seed : (seed + trial * 7919) % 2147483647);

/** 取った記録を貯めるフック。1回ぶん（1回・1組・1日・1袋）ずつ step で記録に足す。大きい数はコマ送りで見せる。
 *  clear() は同じ種から取り直す（同じ試行の中で数え直すとき）。clear(true) は次の試行の新しい種にする（もう一度予測するとき。渡辺さん 2026-12-04） */
export function useRuns<R>(seed: number, init: () => R, step: (r: Random, rec: R) => void) {
  const trial = useRef(0);
  const [seedNow, setSeedNow] = useState(seed);
  const rng = useRef(createRandom(seed));
  const rec = useRef<R>(init());
  const [n, setN] = useState(0);
  const nRef = useRef(0); // 起こした数（描く前の今の値。fill が使う）
  const { start, stop } = useRunner();
  const draw = (m: number) => {
    for (let i = 0; i < m; i++) step(rng.current, rec.current);
    nRef.current += m;
    setN((c) => c + m);
  };
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (c: number) => {
    stop();
    if (c <= 10 || reduced()) return draw(c);
    let done = 0;
    const per = Math.ceil(c / 10);
    start(() => {
      const m = Math.min(per, c - done);
      done += m;
      draw(m);
      return done >= c;
    }, 45);
  };
  const clear = (fresh = false) => {
    stop();
    if (fresh) trial.current += 1;
    const sd = trialSeed(seed, trial.current);
    setSeedNow(sd);
    rng.current = createRandom(sd);
    rec.current = init();
    nRef.current = 0;
    setN(0);
  };
  /** 同じ種から起こし直す（条件を変えたとき。いまの数だけ、すぐに） */
  const redo = (c: number) => {
    clear();
    for (let i = 0; i < c; i++) step(rng.current, rec.current);
    nRef.current = c;
    setN(c);
  };
  /** コマ送りを止め、c まで足りない分をすぐに起こす（観察へ進むとき、並べる行の数をそろえる） */
  const fill = (c: number) => {
    stop();
    if (c > nRef.current) draw(c - nRef.current);
  };
  /** 今の数（コマ送りの途中でも、描く前の値） */
  const count = () => nRef.current;
  return { n, rec: rec.current, run, clear, redo, halt: stop, fill, count, seed: seedNow };
}

/** 揺れの範囲の1行：k 回（組・日・袋）のうち確率 p で起きる数の範囲を、割合で */
export function bandLine(name: string, k: number, p: number) {
  const b = countBand(k, p);
  return { text: `${name}：${fmtP(b.lo / k)}〜${fmtP(b.hi / k)}（入る確率 ${pctIn(b.prob)}）`, out: 1 - b.prob };
}

/** 答え合わせの見出し：観察で条件を動かして、予測で聞いた条件と違う値を見ているときは、どの条件の答え合わせかを書く
 *  （答え合わせは最初の予測への採点で、観察の条件では変わらない。渡辺さんの確かめ 2026-12-04：切り替えると「同じ」と食い違って見えた） */
export function VerdictHead({ moved, cond }: { moved: boolean; cond: string }) {
  if (!moved) return null;
  return (
    <span className={s.bandLine} data-testid="exp-verdict-head">
      最初の問い（{cond}）の答え合わせ
    </span>
  );
}
