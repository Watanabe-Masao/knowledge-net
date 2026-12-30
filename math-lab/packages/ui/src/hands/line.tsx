// 場面 line：平均の点を軸に線を回し、縦のずれの2乗（正方形の面積）の合計を小さくする（教科書 第13章 13.2。stats2-course の issue 1085）
import { turnedLine } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = { x: number[]; y: number[]; m: number; min: number; max: number; step: number; xlab: string; ylab: string };
const f = (v: number, d = 2) => String(Number(v.toFixed(d))).replace("-", "−");
const nice = (span: number) => {
  const p = 10 ** Math.floor(Math.log10(span / 4));
  return [1, 2, 5, 10].map((k) => k * p).find((k) => span / k <= 5)!;
};
export const axis = (v: number[], pad: number) => {
  const lo = Math.min(...v) - pad,
    hi = Math.max(...v) + pad,
    st = nice(hi - lo);
  const t: number[] = [];
  for (let k = Math.ceil(lo / st) * st; k <= hi + 1e-9; k += st) t.push(k);
  return { lo, hi, t };
};
const at = (set: Set, m: number) => turnedLine(set.x, set.y, m);

/** 試した中で、合計がいちばん小さい線 */
const lowest = (set: Set, tried: State[]) =>
  tried.map((t) => at(set, Number(t.m))).reduce((p, q) => (q.sum < p.sum - 1e-9 ? q : p));

const W = 360,
  H = 172,
  L = 34,
  R = 8,
  T = 18,
  B = 30;
/** 谷の図（試した傾きと合計） */
const VH = 66;

export const line: Scene<Set> = {
  init: (set) => ({ m: set.m }),
  knobs: (set) => [
    { key: "m", label: "線の傾き", kind: "range", min: set.min, max: set.max, step: set.step, show: (v) => f(v) },
  ],
  values(set, state, first, tried) {
    const n = at(set, Number(state.m)),
      a = at(set, Number(first.m));
    // はじめの傾きから見て、いちばん合う傾きの手前か、通り越したか（どちら側から始めても同じ言葉になる）
    const side =
      Math.abs(n.m - n.best) < 1e-9 ? "ちょうど" : (n.m - n.best) * (a.m - n.best) < 0 ? "通り越した" : "手前";
    const low = lowest(set, [...tried, state]);
    return {
      m: { v: n.m, s: f(n.m) },
      sum: { v: n.sum, s: f(n.sum) },
      first: { v: a.sum, s: f(a.sum) },
      low: { v: low.sum, s: f(low.sum) },
      lowM: { v: low.m, s: f(low.m) },
      hit: { v: n.hit, s: n.hit ? `${n.hit}つ` : "なし" },
      side: { v: side, s: side },
    };
  },
  View({ set, state, first, tried }) {
    const n = at(set, Number(state.m)),
      a = at(set, Number(first.m));
    const X = axis(set.x, 1),
      Y = axis(set.y, 1.5);
    const px = (v: number) => L + ((v - X.lo) / (X.hi - X.lo)) * (W - L - R);
    const py = (v: number) => H - B - ((v - Y.lo) / (Y.hi - Y.lo)) * (H - T - B);
    const seg = (l: { m: number; c: number }) => ({
      x1: px(X.lo),
      y1: py(l.c + l.m * X.lo),
      x2: px(X.hi),
      y2: py(l.c + l.m * X.hi),
    });
    // 谷の図：横は傾き、縦は合計。つまみの範囲の全部が入る目盛りで固定する（動かしても目盛りは変わらない）
    const top = Math.max(at(set, set.min).sum, at(set, set.max).sum);
    const vx = (m: number) => L + ((m - set.min) / (set.max - set.min)) * (W - L - R);
    const vy = (v: number) => VH - 16 - (v / top) * (VH - 26);
    const low = lowest(set, [...tried, state]);
    const seen = [...new Map(tried.map((t) => [Number(t.m), at(set, Number(t.m)).sum])).entries()];
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${set.x.length}つの点と線。傾き${f(n.m)}、縦のずれの2乗の合計${f(n.sum)}`}
        >
          <defs>
            <clipPath id="hands-line-clip">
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
          <text x={W - R} y={H - 3} textAnchor="end">
            {set.xlab}
          </text>
          <g clipPath="url(#hands-line-clip)">
            {set.x.map((v, i) => {
              const y0 = py(set.y[i]!),
                y1 = py(n.c + n.m * v),
                side = Math.abs(y1 - y0);
              // 正方形は、線のある側と反対（右）へ。右の端の点は左へ
              const left = px(v) + side > W - R;
              return (
                <rect
                  key={i}
                  x={left ? px(v) - side : px(v)}
                  y={Math.min(y0, y1)}
                  width={side}
                  height={side}
                  className={s.square}
                />
              );
            })}
            {n.m !== a.m && <line {...seg(a)} className={s.ghost} />}
            <line {...seg(n)} className={s.line} />
          </g>
          {set.x.map((v, i) => (
            <circle key={i} cx={px(v)} cy={py(set.y[i]!)} r={3.5} className={s.dot} />
          ))}
          <circle cx={px(n.mx)} cy={py(n.my)} r={6} className={s.pivot} />
        </svg>
        <p className={s.legend}>
          <span>○＝平均の点（いちばん合う線は必ず通る）</span>
          <span>□＝縦のずれの2乗</span>
          <span>点線＝はじめ</span>
        </p>
        <svg
          viewBox={`0 0 ${W} ${VH}`}
          className={s.svg}
          role="img"
          aria-label={`試した傾きと合計：${seen.map(([m, v]) => `傾き${f(m)}で${f(v)}`).join("、")}`}
        >
          <line x1={L} x2={W - R} y1={VH - 16} y2={VH - 16} className={s.grid} />
          {[set.min, set.max].map((t) => (
            <text key={t} x={vx(t)} y={VH - 3} textAnchor={t === set.max ? "end" : "middle"}>
              {f(t)}
            </text>
          ))}
          <text x={2} y={10}>
            傾き（横）と□の合計（縦）
          </text>
          <text x={W - R} y={10} textAnchor="end">
            ●今　◎試した中の最小
          </text>
          {seen.map(([m, v]) => (
            <circle key={m} cx={vx(m)} cy={vy(v)} r={3} className={s.trail} />
          ))}
          <circle cx={vx(low.m)} cy={vy(low.sum)} r={7} className={s.low} />
          <circle cx={vx(n.m)} cy={vy(n.sum)} r={4} className={s.here} />
        </svg>
      </>
    );
  },
};
