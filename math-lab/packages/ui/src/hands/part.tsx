// 場面 part：同じ量を、何を100%と見るかで読み替える。stats2-course の issue 1085
//   price：もうけが、原価の何%か・売価の何%か（第6章 6.1）／point：同じポイント差が、前の割合の何%増か（第6章 6.3）
import s from "./Hands.module.css";
import { TriedPlot } from "./plot";
import type { Scene, Values } from "./types";

type Price = { kind: "price"; cost: number; v: number; min: number; max: number; step: number };
type Point = { kind: "point"; add: number; v: number; min: number; max: number; step: number; name: string };
type Set = Price | Point;
const f = (v: number) => (Math.abs(v - Number(v.toFixed(1))) < 1e-9 ? "" : "約") + String(Number(v.toFixed(1)));
const W = 360;

export const part: Scene<Set> = {
  init: (set) => ({ v: set.v }),
  knobs: (set) => [
    {
      key: "v",
      label: set.kind === "price" ? "売価" : `前の${set.name}`,
      kind: "range",
      min: set.min,
      max: set.max,
      step: set.step,
      show: (v) => `${v}${set.kind === "price" ? "円" : "%"}`,
    },
  ],
  values(set, state): Values {
    const v = Number(state.v);
    if (set.kind === "price") {
      const gain = v - set.cost;
      return {
        v: { v, s: String(v) },
        gain: { v: gain, s: String(gain) },
        cost: { v: (100 * gain) / set.cost, s: f((100 * gain) / set.cost) },
        price: { v: (100 * gain) / v, s: f((100 * gain) / v) },
      };
    }
    const up = (100 * set.add) / v;
    return { v: { v, s: String(v) }, after: { v: v + set.add, s: String(v + set.add) }, up: { v: up, s: f(up) } };
  },
  View({ set, state, tried }) {
    const v = Number(state.v);
    if (set.kind === "price") {
      const x = (a: number) => (a / set.max) * W;
      const gain = v - set.cost;
      const rows = [
        { name: "原価を100%と見る", whole: set.cost, y: 58 },
        { name: "売価を100%と見る", whole: v, y: 98 },
      ];
      return (
        <svg
          viewBox={`0 0 ${W} 126`}
          className={s.svg}
          role="img"
          aria-label={`原価${set.cost}円、もうけ${gain}円、売価${v}円。もうけは、原価の${f((100 * gain) / set.cost)}%、売価の${f((100 * gain) / v)}%`}
        >
          <rect x={0} y={4} width={x(set.cost)} height={26} className={s.mainMid} />
          <rect x={x(set.cost)} y={4} width={x(gain)} height={26} className={s.hi} />
          <text x={6} y={21}>
            原価{set.cost}円
          </text>
          <text x={x(set.cost) + 1} y={44}>
            もうけ{gain}円
          </text>
          {rows.map((r) => (
            <g key={r.name}>
              <line x1={0} x2={x(r.whole)} y1={r.y + 8} y2={r.y + 8} className={s.shelf} />
              <line x1={x(r.whole)} x2={x(r.whole)} y1={r.y + 3} y2={r.y + 13} className={s.shelf} />
              <text x={0} y={r.y + 24}>
                {r.name}と、もうけは{f((100 * gain) / r.whole)}%
              </text>
            </g>
          ))}
        </svg>
      );
    }
    const L = 34,
      top = set.max + set.add,
      w = (a: number) => (a / top) * (W - L - 44);
    return (
      <>
        <svg
          viewBox={`0 0 ${W} 52`}
          className={s.svg}
          role="img"
          aria-label={`前${v}%、後${v + set.add}%。前の割合に対して${f((100 * set.add) / v)}%増`}
        >
          {(["前", "後"] as const).map((n, i) => (
            <g key={n}>
              <text x={0} y={17 + i * 24}>
                {n}
              </text>
              <rect x={L} y={4 + i * 24} width={w(v)} height={18} className={s.mainMid} />
              {i === 1 && <rect x={L + w(v)} y={4 + i * 24} width={w(set.add)} height={18} className={s.hi} />}
              <text x={L + w(v + i * set.add) + 5} y={17 + i * 24}>
                {v + i * set.add}%
              </text>
            </g>
          ))}
        </svg>
        <TriedPlot
          title={`前の${set.name}（横）と、「何%増」（縦）`}
          min={set.min}
          max={set.max}
          unit="%"
          top={(100 * set.add) / set.min}
          say={(q) => `${f(q)}%`}
          seen={tried.map((a) => [Number(a.v), (100 * set.add) / Number(a.v)])}
          now={[v, (100 * set.add) / v]}
          h={92}
        />
      </>
    );
  },
};
