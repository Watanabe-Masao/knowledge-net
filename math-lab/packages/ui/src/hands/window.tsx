// 場面 window：移動平均の窓の幅を変え、くり返しの波が消える幅を探す（移動平均。教科書 第14章 14.4。stats2-course の issue 1085）
import { trailing } from "@math-lab/engine";
import s from "./Hands.module.css";
import { TriedPlot } from "./plot";
import type { Scene } from "./types";

type Set = { y: number[]; m: number; max: number; ylab: string };
const W = 360,
  H = 140,
  L = 30,
  R = 8,
  T = 24,
  B = 28;
const f = (v: number) => v.toFixed(1);

export const win: Scene<Set> = {
  init: (set) => ({ m: set.m }),
  knobs: (set) => [{ key: "m", label: "窓の幅", kind: "range", min: 1, max: set.max, step: 1, show: (v) => `${v}日` }],
  values(set, state) {
    const t = trailing(set.y, Number(state.m));
    return {
      m: { v: Number(state.m), s: String(state.m) },
      sway: { v: t.sway, s: f(t.sway) },
    };
  },
  View({ set, state, tried }) {
    const m = Number(state.m),
      t = trailing(set.y, m);
    const n = set.y.length;
    const lo = Math.floor(Math.min(...set.y) / 10) * 10,
      hi = Math.ceil(Math.max(...set.y) / 10) * 10;
    const px = (day: number) => L + ((day - 1) / (n - 1)) * (W - L - R);
    const py = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
    const path = (ys: number[], from: number) => ys.map((v, i) => `${i ? "L" : "M"}${px(from + i)} ${py(v)}`).join("");
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += 10) ticks.push(v);
    // 縦の目盛りは、つまみの範囲の全部でいちばん大きい値に合わせて固定する
    const top = Math.max(...Array.from({ length: set.max }, (_, i) => trailing(set.y, i + 1).sway));
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${n}日の記録と、${m}日の移動平均の線。線が1日で動く大きさは平均${f(t.sway)}`}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} className={s.grid} />
              <text x={L - 5} y={py(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {[1, 8, 15, 22, 28].map((d) => (
            <text key={d} x={px(d)} y={H - B + 13} textAnchor="middle">
              {d}
            </text>
          ))}
          <text x={2} y={10}>
            {set.ylab}
          </text>
          <text x={W - R} y={H - 2} textAnchor="end">
            日
          </text>
          <path d={path(set.y, 1)} className={s.rawLine} />
          <path d={path(t.ma, m)} className={s.nowLine} />
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyMain} />
            毎日の記録
          </span>
          <span>
            <i className={s.keyHi} />
            移動平均
          </span>
        </p>
        <TriedPlot
          title="窓の幅（横）と、線が1日で動く大きさ（縦）"
          min={1}
          max={set.max}
          unit="日"
          top={top}
          say={f}
          seen={tried.map((a) => [Number(a.m), trailing(set.y, Number(a.m)).sway])}
          now={[m, t.sway]}
          h={76}
        />
      </>
    );
  },
};
