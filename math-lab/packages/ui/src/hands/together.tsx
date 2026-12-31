// 場面 together：1人ずつの散らばりは変えず、どの2人の共分散も同じだけ動かして、人数の違う合計の標準偏差を「独立なときの何倍か」で並べる（教科書 第18章 18.7。stats2-course の issue 1037・1085）
import { sumVar } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene } from "./types";

type Set = {
  mean: number;
  v: number;
  ns: number[];
  c: number;
  max: number;
  step: number;
  /** 目盛りの右端（何倍まで） */
  top: number;
  unit: string;
};
const sd = (set: Set, n: number, c: number) => Math.sqrt(sumVar(n, set.v, c));
const ratio = (set: Set, n: number, c: number) => sd(set, n, c) / sd(set, n, 0);
const near = (v: number, d: number) => {
  const r = Number(v.toFixed(d));
  return (Math.abs(v - r) < 1e-9 ? "" : "約") + r;
};
const times = (set: Set, n: number, c: number) => `${near(ratio(set, n, c), 2)}倍`;
const W = 360,
  L = 52,
  R = 62,
  h = 18,
  step = 34,
  T = 18;

export const together: Scene<Set> = {
  init: (set) => ({ c: set.c }),
  knobs: (set) => [
    {
      key: "c",
      label: "2人の共分散",
      kind: "range",
      min: 0,
      max: set.max,
      step: set.step,
      show: (v) => String(Number(v.toFixed(4))),
    },
  ],
  values(set, state) {
    const c = Number(state.c);
    return {
      c: { v: c, s: String(Number(c.toFixed(4))) },
      ...Object.fromEntries(
        set.ns.flatMap((n) => [
          [`r${n}`, { v: ratio(set, n, c), s: times(set, n, c) }],
          [`sd${n}`, { v: sd(set, n, c), s: near(sd(set, n, c), 1) }],
          [`e${n}`, { v: n * set.mean, s: near(n * set.mean, 1) }],
        ]),
      ),
    };
  },
  View({ set, state }) {
    const c = Number(state.c);
    const x = (r: number) => L + (r / set.top) * (W - L - R);
    const H = T + set.ns.length * step;
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.svg}
        role="img"
        aria-label={`合計の標準偏差は、独立なときの何倍か。${set.ns.map((n) => `${n}人の合計は${times(set, n, c)}`).join("、")}`}
      >
        <text x={0} y={10}>
          合計の標準偏差（点線は、独立なとき＝1倍）
        </text>
        {set.ns.map((n, i) => {
          const y = T + i * step + 6,
            r = ratio(set, n, c);
          return (
            <g key={n}>
              <text x={0} y={y + h / 2 + 4} className={s.name}>
                {n}人
              </text>
              <rect x={L} y={y} width={x(1) - L} height={h} className={s.main} />
              <rect x={x(1)} y={y} width={x(r) - x(1)} height={h} className={s.hi} />
              <text x={x(r) + 5} y={y + h / 2 + 4}>
                {times(set, n, c)}
              </text>
            </g>
          );
        })}
        <line x1={x(1)} x2={x(1)} y1={T} y2={H} className={s.ghost} />
      </svg>
    );
  },
};
