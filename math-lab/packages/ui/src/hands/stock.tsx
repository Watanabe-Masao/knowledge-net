// 場面 stock：回帰直線の見込みどおりに用意し、足りない日と余りを数えながら上乗せを決める（最小二乗法。教科書 第13章 13.2。stats2-course の issue 1085）
import { stockByLine } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = { x: number[]; y: number[]; days: string[]; add: number; max: number; unit: string };
const at = (set: Set, st: State) => stockByLine(set.x, set.y, Number(st.add));
const W = 360,
  L = 30,
  T = 8,
  B = 34,
  H = 180;

export const stock: Scene<Set> = {
  init: (set) => ({ add: set.add }),
  knobs: (set) => [
    {
      key: "add",
      label: "見込みへの上乗せ",
      kind: "range",
      min: 0,
      max: set.max,
      step: 1,
      show: (v) => `${v}${set.unit}`,
    },
  ],
  values(set, state) {
    const n = at(set, state);
    return {
      add: { v: Number(state.add), s: String(state.add) },
      short: { v: n.short, s: String(n.short) },
      left: { v: n.left, s: String(n.left) },
    };
  },
  View({ set, state }) {
    const n = at(set, state);
    const lo = Math.floor(Math.min(...set.y) - 2),
      hi = Math.max(...set.y, ...at(set, { add: set.max }).ready) + 1;
    const y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
    const w = (W - L) / set.x.length;
    const ticks = Array.from(
      { length: Math.floor(hi / 5) - Math.ceil(lo / 5) + 1 },
      (_, i) => (Math.ceil(lo / 5) + i) * 5,
    );
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={set.days
            .map((d, i) => `${d}曜は${n.ready[i]}${set.unit}用意し、買いに来た数は${set.y[i]}${set.unit}`)
            .join("。")}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W} y1={y(t)} y2={y(t)} className={s.grid} />
              <text x={L - 5} y={y(t) + 4} textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          {set.days.map((d, i) => {
            const cx = L + w * (i + 0.5),
              q = n.ready[i]!,
              v = set.y[i]!;
            return (
              <g key={d}>
                <rect
                  x={cx - 9}
                  y={y(Math.max(q, v))}
                  width={18}
                  height={Math.abs(y(q) - y(v))}
                  className={v > q ? s.hi : s.mainSoft}
                />
                <line x1={cx - 22} x2={cx + 22} y1={y(q)} y2={y(q)} className={s.shelf} />
                <circle cx={cx} cy={y(v)} r={5} className={s.dot} />
                <text x={cx} y={H - 19} textAnchor="middle">
                  {d}
                </text>
                <text x={cx} y={H - 4} textAnchor="middle">
                  {v > q ? "足りない" : v < q ? "余り" : "ちょうど"}
                </text>
              </g>
            );
          })}
        </svg>
        <p className={s.legend}>
          <span>─＝用意した数</span>
          <span>●＝買いに来た数</span>
          <span>
            <i className={s.keyHi} />
            足りない分
          </span>
          <span>
            <i className={s.keyMainSoft} />
            余った分
          </span>
        </p>
      </>
    );
  },
};
