// 事象と確率の実験室（stats2-course の issue 680）の画面の共通の部品：記録を貯めるフック・揺れの行・数の書き方。
// ExperimentProb（A〜E の問い）と ExperimentProbPlan（応用の F の問い）が使う。
import { useEffect, useRef, useState } from "react";
import { countBand, createRandom, type Random } from "@math-lab/engine";
import { reduced } from "./motion";
import { useRunner } from "./runner";

export const fmt = (v: number, d = 2) => String(Number(v.toFixed(d)));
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

/** 取った記録を貯めるフック。1回ぶん（1回・1組・1日・1袋）ずつ step で記録に足す。大きい数はコマ送りで見せる */
export function useRuns<R>(seed: number, init: () => R, step: (r: Random, rec: R) => void) {
  const rng = useRef(createRandom(seed));
  const rec = useRef<R>(init());
  const [n, setN] = useState(0);
  const { start, stop } = useRunner();
  const draw = (m: number) => {
    for (let i = 0; i < m; i++) step(rng.current, rec.current);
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
  const clear = () => {
    stop();
    rng.current = createRandom(seed);
    rec.current = init();
    setN(0);
  };
  /** 同じ種から起こし直す（条件を変えたとき。いまの数だけ、すぐに） */
  const redo = (c: number) => {
    clear();
    for (let i = 0; i < c; i++) step(rng.current, rec.current);
    setN(c);
  };
  return { n, rec: rec.current, run, clear, redo, halt: stop };
}

/** 揺れの範囲の1行：k 回（組・日・袋）のうち確率 p で起きる数の範囲を、割合で */
export function bandLine(name: string, k: number, p: number) {
  const b = countBand(k, p);
  return { text: `${name}：${fmt(b.lo / k, 3)}〜${fmt(b.hi / k, 3)}（入る確率 ${pctIn(b.prob)}）`, out: 1 - b.prob };
}
