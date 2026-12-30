// 場面 cross：1日の点だけを上下に動かし、偏差の積（符号の付いた長方形）の合計がどう変わるかを見る（データの共分散。教科書 第12章 12.2。stats2-course の issue 1085）
import { crossDev } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = {
  x: number[];
  y: number[];
  /** 動かす点（0から） */
  at: number;
  min: number;
  max: number;
  knob: string;
  unit: string;
  xlab: string;
  ylab: string;
};
const sgn = (v: number) => {
  const a = String(Number(Math.abs(v).toFixed(1)));
  return a === "0" ? "0" : (v < 0 ? "−" : "＋") + a;
};
const calc = (set: Set, st: State) => {
  const y = set.y.map((v, i) => (i === set.at ? Number(st.y) : v));
  const c = crossDev(set.x, y);
  const cov = Math.abs(c.cov) < 1e-9 ? 0 : c.cov;
  const sum = (k: 1 | -1) => c.prod.reduce((a, p) => (p * k > 1e-9 ? a + p : a), 0);
  return { ...c, y, cov, plus: sum(1), minus: sum(-1) };
};
const W = 360,
  H = 150,
  L = 30,
  R = 8,
  T = 16,
  B = 28;

export const cross: Scene<Set> = {
  init: (set) => ({ y: set.y[set.at]! }),
  knobs: (set) => [
    { key: "y", label: set.knob, kind: "range", min: set.min, max: set.max, step: 1, show: (v) => `${v}${set.unit}` },
  ],
  values(set, state) {
    const c = calc(set, state);
    return {
      y: { v: Number(state.y), s: String(state.y) },
      cov: { v: c.cov, s: sgn(c.cov) },
      plus: { v: c.plus, s: sgn(c.plus) },
      minus: { v: c.minus, s: sgn(c.minus) },
    };
  },
  View({ set, state }) {
    const c = calc(set, state);
    const lo = Math.min(...set.x) - 1,
      hi = Math.max(...set.x) + 1,
      yl = Math.min(set.min, ...set.y) - 2,
      yh = Math.max(set.max, ...set.y) + 2;
    const px = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const py = (v: number) => H - B - ((v - yl) / (yh - yl)) * (H - T - B);
    // 下の帯：正の積の合計と負の積の合計の長さ。つまみの端までの全部が入る目盛りで固定する
    const far = Math.max(
      ...[set.min, set.max].flatMap((v) => {
        const e = calc(set, { y: v });
        return [e.plus, -e.minus];
      }),
    );
    const len = (v: number) => (Math.abs(v) / far) * (W - 76);
    const ticks: number[] = [];
    for (let t = Math.ceil(yl / 10) * 10; t <= yh; t += 10) ticks.push(t);
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${set.x.length}日の点と、2つの平均の線。偏差の積は${c.prod.map((p) => sgn(p)).join("、")}`}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={py(t)} y2={py(t)} className={s.grid} />
              <text x={L - 5} y={py(t) + 4} textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          {set.x.map((t) => (
            <text key={t} x={px(t)} y={H - B + 13} textAnchor="middle">
              {t}
            </text>
          ))}
          <text x={2} y={10}>
            {set.ylab}
          </text>
          <text x={W - R} y={H - 2} textAnchor="end">
            {set.xlab}
          </text>
          {c.y.map((v, i) => (
            <rect
              key={i}
              x={Math.min(px(set.x[i]!), px(c.mx))}
              y={Math.min(py(v), py(c.my))}
              width={Math.abs(px(set.x[i]!) - px(c.mx))}
              height={Math.abs(py(v) - py(c.my))}
              className={c.prod[i]! < 0 ? s.hiSoft : s.mainMid}
            />
          ))}
          <line x1={px(c.mx)} x2={px(c.mx)} y1={T} y2={H - B} className={s.ghost} />
          <line x1={L} x2={W - R} y1={py(c.my)} y2={py(c.my)} className={s.ghost} />
          {c.y.map((v, i) => (
            <circle
              key={i}
              cx={px(set.x[i]!)}
              cy={py(v)}
              r={i === set.at ? 6 : 4}
              className={i === set.at ? s.here : s.main}
            />
          ))}
        </svg>
        <svg viewBox={`0 0 ${W} 38`} className={s.svg} aria-hidden="true">
          <text x={0} y={13}>
            正の積
          </text>
          <rect x={60} y={2} width={len(c.plus)} height={14} className={s.mainMid} />
          <text x={0} y={33}>
            負の積
          </text>
          <rect x={60} y={22} width={len(c.minus)} height={14} className={s.hiSoft} />
        </svg>
      </>
    );
  },
};
