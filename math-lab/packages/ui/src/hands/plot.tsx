// 体験ノートの部品：試した所が点で残る図（横＝つまみの値、縦＝割合％）。目盛りは固定で、動かしても変わらない（stats2-course の issue 1085）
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
  /** 縦の上の端（割合でない量のとき）と、その書き方 */
  top?: number;
  say?: (v: number) => string;
  /** 縦の下の端（負になる量のとき。0の線も引く） */
  bottom?: number;
  /** 目標の線の字（割合でない量のとき） */
  goalText?: string;
}) {
  const H = p.h ?? 84,
    top = p.top ?? 1,
    bot = p.bottom ?? 0,
    say = p.say ?? ((v: number) => pct(v, 1));
  const x = (v: number) => L + ((v - p.min) / (p.max - p.min)) * (W - L - R);
  const y = (v: number) => H - B - ((v - bot) / (top - bot)) * (H - T - B);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={s.svg}
      role="img"
      aria-label={`${p.title}。今は、${p.now[0]}${p.unit}で${say(p.now[1])}`}
    >
      <text x={2} y={10}>
        {p.title}
      </text>
      {[0, top].map((v) => (
        <line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={s.grid} />
      ))}
      {p.goal !== undefined && (
        <>
          <line x1={L} x2={W - R} y1={y(p.goal)} y2={y(p.goal)} className={s.ghost} />
          <text x={L - 4} y={y(p.goal) + 4} textAnchor="end">
            {p.goalText ?? pct(p.goal)}
          </text>
        </>
      )}
      <text x={L - 4} y={y(0) + 2} textAnchor="end">
        {p.top ? 0 : "0%"}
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
