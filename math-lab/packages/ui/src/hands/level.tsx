// 場面 level：傾きを止めた線を上下に動かし、いちばん合う高さで平均の点を通ることを見る（最小二乗法。教科書 第13章 13.2。stats2-course の issue 1085）
import { fitErrors } from "@math-lab/engine";
import s from "./Hands.module.css";
import { axis } from "./line";
import { TriedPlot } from "./plot";
import type { Scene, State } from "./types";

type Set = {
  x: number[];
  y: number[];
  /** 選べる傾き */
  slopes: number[];
  /** 線の左の端（いちばん小さい x）での高さ：はじめ・つまみの端 */
  h: number;
  min: number;
  max: number;
  xlab: string;
  ylab: string;
};
const f = (v: number) => String(Number(v.toFixed(2))).replace("-", "−");
const at = (set: Set, st: State) => {
  const m = Number(st.m),
    x0 = Math.min(...set.x);
  return { m, x0, h: Number(st.h), ...fitErrors(set.x, set.y, m, Number(st.h) - m * x0) };
};
const W = 360,
  H = 140,
  L = 30,
  R = 8,
  T = 16,
  B = 28;

export const level: Scene<Set> = {
  init: (set) => ({ m: String(set.slopes[0]), h: set.h }),
  knobs: (set) => [
    { key: "m", label: "線の傾き", kind: "choice", options: set.slopes.map(String) },
    { key: "h", label: "線の高さ（左の端）", kind: "range", min: set.min, max: set.max, step: 1, show: (v) => `${v}` },
  ],
  values(set, state) {
    const n = at(set, state);
    const best = Math.abs(n.total) < 1e-9 ? "ちょうど" : "ずれている";
    return {
      m: { v: n.m, s: f(n.m) },
      h: { v: n.h, s: f(n.h) },
      sum: { v: n.sum, s: f(n.sum) },
      dev: { v: n.total, s: f(n.total) },
      mx: { v: n.mx, s: f(n.mx) },
      mid: { v: n.c + n.m * n.mx, s: f(n.c + n.m * n.mx) },
      best: { v: best, s: best },
    };
  },
  View({ set, state, tried }) {
    const n = at(set, state);
    const X = axis(set.x, 1),
      Y = axis([...set.y, set.min], 3);
    const px = (v: number) => L + ((v - X.lo) / (X.hi - X.lo)) * (W - L - R);
    const py = (v: number) => H - B - ((v - Y.lo) / (Y.hi - Y.lo)) * (H - T - B);
    const line = (x: number) => py(n.c + n.m * x);
    // 縦の目盛りは、選べる線の全部でいちばん大きい合計に合わせて固定する
    const top = Math.max(...set.slopes.flatMap((m) => [set.min, set.max].map((h) => at(set, { m, h }).sum)));
    const mine = tried.filter((t) => Number(t.m) === n.m);
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${set.x.length}つの点と、傾き${f(n.m)}の線。平均の点の所で、線の高さは${f(n.c + n.m * n.mx)}`}
        >
          <defs>
            <clipPath id="hands-level-clip">
              <rect x={L} y={T - 4} width={W - L - R} height={H - T - B + 4} />
            </clipPath>
          </defs>
          {Y.t.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={py(t)} y2={py(t)} className={s.grid} />
              <text x={L - 5} y={py(t) + 4} textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          {X.t.map((t) => (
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
          <g clipPath="url(#hands-level-clip)">
            {set.x.map((v, i) => {
              const y0 = py(set.y[i]!),
                side = Math.abs(line(v) - y0);
              return (
                <rect
                  key={i}
                  x={px(v) + side > W - R ? px(v) - side : px(v)}
                  y={Math.min(y0, line(v))}
                  width={side}
                  height={side}
                  className={s.square}
                />
              );
            })}
            <line x1={px(X.lo)} y1={line(X.lo)} x2={px(X.hi)} y2={line(X.hi)} className={s.line} />
          </g>
          {set.x.map((v, i) => (
            <circle key={i} cx={px(v)} cy={py(set.y[i]!)} r={3.5} className={s.dot} />
          ))}
          <circle cx={px(n.mx)} cy={py(n.my)} r={6} className={s.pivot} />
        </svg>
        <p className={s.legend}>
          <span>○＝平均の点</span>
          <span>□＝縦のずれの2乗</span>
        </p>
        <TriedPlot
          title="線の高さ（横）と、□の合計（縦）"
          min={set.min}
          max={set.max}
          unit=""
          top={top}
          say={f}
          seen={mine.map((t) => [Number(t.h), at(set, t).sum])}
          now={[n.h, n.sum]}
          h={58}
        />
      </>
    );
  },
};
