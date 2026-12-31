// 場面 loss：代表の値を動かして、外れ方の合計がいちばん小さい所を探す。測り方（距離・2乗）を替えると、所が移る（第8章 8.8。stats2-course の issue 1085）
import { misses } from "@math-lab/engine";
import s from "./Hands.module.css";
import { TriedPlot } from "./plot";
import type { Scene, State } from "./types";

type Set = { x: number[]; a: number; min: number; max: number };
const WAYS = ["距離の合計", "2乗の合計"];
const total = (set: Set, way: unknown, a: number) => misses(set.x, a)[way === WAYS[0] ? "abs" : "sq"];
const all = (set: Set, way: unknown) =>
  Array.from({ length: set.max - set.min + 1 }, (_, i) => total(set, way, set.min + i));
const W = 360,
  L = 38,
  R = 10;

export const loss: Scene<Set> = {
  init: (set): State => ({ way: WAYS[0]!, a: set.a }),
  knobs: (set) => [
    { key: "way", label: "外れ方の測り方", kind: "choice", options: WAYS },
    { key: "a", label: "代表の値", kind: "range", min: set.min, max: set.max, step: 1, show: String },
  ],
  values(set, state) {
    const a = Number(state.a),
      t = total(set, state.way, a);
    const best = t <= Math.min(...all(set, state.way)) + 1e-9 ? "いちばん小さい" : "まだ小さくなる";
    return {
      way: { v: state.way!, s: String(state.way) },
      a: { v: a, s: String(a) },
      sum: { v: t, s: String(t) },
      best: { v: best, s: best },
    };
  },
  View({ set, state, tried }) {
    const a = Number(state.a),
      sq = state.way === WAYS[1];
    const x = (v: number) => L + ((v - set.min) / (set.max - set.min)) * (W - L - R);
    const y0 = 24;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${y0 + set.x.length * 20 + 6}`}
          className={s.svg}
          role="img"
          aria-label={`代表の値${a}。${set.x.map((v) => `${v}までは${Math.abs(v - a)}${sq ? `、2乗で${(v - a) ** 2}` : ""}`).join("。")}`}
        >
          <line x1={x(a)} x2={x(a)} y1={14} y2={y0 + set.x.length * 20 + 4} className={s.shelf} />
          <text x={x(a)} y={11} textAnchor={a > set.max - 1 ? "end" : "middle"}>
            代表 {a}
          </text>
          {set.x.map((v, i) => {
            const y = y0 + i * 20 + 6,
              d = Math.abs(v - a);
            const right = v > a || (v === a && v < set.max - 2);
            const roomy = right ? x(v) + 60 < W : x(v) - 60 > 0;
            return (
              <g key={i}>
                <line x1={x(a)} x2={x(v)} y1={y} y2={y} className={s.nowLine} />
                <circle cx={x(v)} cy={y} r={6} className={s.dot} />
                <text
                  x={roomy ? x(v) + (right ? 10 : -10) : x(v) + (right ? -10 : 10)}
                  y={roomy ? y + 4 : y - 6}
                  textAnchor={roomy === right ? "start" : "end"}
                >
                  {sq ? `${d}×${d}＝${d * d}` : `距離${d}`}
                </text>
              </g>
            );
          })}
        </svg>
        <TriedPlot
          title={`代表の値（横）と、${state.way}（縦）`}
          min={set.min}
          max={set.max}
          unit=""
          top={Math.max(...all(set, state.way))}
          say={String}
          seen={tried.filter((t) => t.way === state.way).map((t) => [Number(t.a), total(set, t.way, Number(t.a))])}
          now={[a, total(set, state.way, a)]}
          h={100}
        />
      </>
    );
  },
};
