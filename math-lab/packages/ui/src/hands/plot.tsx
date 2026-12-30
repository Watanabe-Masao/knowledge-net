// 体験学習の部品：試した所が点で残る図（横＝つまみの値、縦＝割合％）。目盛りは固定で、動かしても変わらない（stats2-course の issue 1085）
import s from "./Hands.module.css";

export const pct = (v: number, d = 0) => `${Number((100 * v).toFixed(d))}%`;
const W = 360,
  L = 38,
  R = 10,
  T = 16,
  B = 16;

export function TriedPlot(p: {
  title: string;
  /** 横の目盛り（端の字） */
  min: number;
  max: number;
  unit: string;
  /** 目標の線（0〜1） */
  goal?: number;
  /** 試した所と、今の所 */
  seen: [number, number][];
  now: [number, number];
  h?: number;
}) {
  const H = p.h ?? 84;
  const x = (v: number) => L + ((v - p.min) / (p.max - p.min)) * (W - L - R);
  const y = (v: number) => H - B - v * (H - T - B);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={s.svg}
      role="img"
      aria-label={`${p.title}。今は、${p.now[0]}${p.unit}で${pct(p.now[1], 1)}`}
    >
      <text x={2} y={10}>
        {p.title}
      </text>
      {[0, 1].map((v) => (
        <line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={s.grid} />
      ))}
      {p.goal !== undefined && (
        <>
          <line x1={L} x2={W - R} y1={y(p.goal)} y2={y(p.goal)} className={s.ghost} />
          <text x={L - 4} y={y(p.goal) + 4} textAnchor="end">
            {pct(p.goal)}
          </text>
        </>
      )}
      <text x={L - 4} y={y(0) + 2} textAnchor="end">
        0%
      </text>
      <text x={L} y={H - 3}>
        {p.min}
        {p.unit}
      </text>
      <text x={W - R} y={H - 3} textAnchor="end">
        {p.max}
        {p.unit}
      </text>
      {p.seen.map(([a, b]) => (
        <circle key={a} cx={x(a)} cy={y(b)} r={3} className={s.main} />
      ))}
      <circle cx={x(p.now[0])} cy={y(p.now[1])} r={5} className={s.here} />
    </svg>
  );
}
