// 場面 repeat：同じ確率のくじを、ほかの回に左右されずに何回も引き、1回も当たらない人を見込みの人数で見る（独立。教科書 第16章 16.8。stats2-course の issue 1085）
import { atLeastOnce } from "@math-lab/engine";
import s from "./Hands.module.css";
import { pct, TriedPlot } from "./plot";
import type { Scene } from "./types";

type Set = { a: number; b: number; n: number; max: number; goal: number };
const W = 360,
  COLS = 25;

export const repeat: Scene<Set> = {
  init: (set) => ({ n: set.n }),
  knobs: (set) => [
    { key: "n", label: "引く回数", kind: "range", min: 1, max: set.max, step: 1, show: (v) => `${v}回` },
  ],
  values(set, state) {
    const any = atLeastOnce(set.a / set.b, Number(state.n));
    const none = Math.round(100 * (1 - any));
    return {
      n: { v: Number(state.n), s: String(state.n) },
      any: { v: 100 * any, s: pct(any, 1) },
      none: { v: none, s: `${none}人` },
    };
  },
  View({ set, state, tried }) {
    const at = (n: number) => atLeastOnce(set.a / set.b, n);
    const n = Number(state.n),
      none = Math.round(100 * (1 - at(n)));
    const d = W / COLS;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${d * 4 + 14}`}
          className={s.svg}
          role="img"
          aria-label={`100人が${n}回ずつ引くと、1回も当たらない人はおよそ${none}人の見込み`}
        >
          <text x={0} y={10}>
            100人が、それぞれ引く（見込みの人数）
          </text>
          {Array.from({ length: 100 }, (_, i) => (
            <circle
              key={i}
              cx={(i % COLS) * d + d / 2}
              cy={14 + Math.floor(i / COLS) * d + d / 2}
              r={5}
              className={i < none ? s.hi : s.mainSoft}
            />
          ))}
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyHi} />
            1回も当たらない
          </span>
          <span>
            <i className={s.keyMainSoft} />
            1回以上当たる
          </span>
        </p>
        <TriedPlot
          title="引いた回数（横）と、1回以上当たる確率（縦）"
          min={1}
          max={set.max}
          unit="回"
          goal={set.goal / 100}
          seen={tried.map((t) => [Number(t.n), at(Number(t.n))])}
          now={[n, at(n)]}
        />
      </>
    );
  },
};
