// 場面 mix：層ごとの値は変えず、どちらの層に多く入れたかだけを動かして、合わせた値を比べる（交絡 第3章 3.2／合わせた表 第11章 11.4）。stats2-course の issue 1085
import { mixed } from "@math-lab/engine";
import { pct } from "./plot";
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = {
  rows: { name: string; a: number; b: number }[];
  na: number;
  nb: number;
  /** 1つ目の層に入れた数。n1（1つ目の層の総数）があれば、a を増やした分だけ b が減る。なければ、a と b を別々に動かす */
  n1?: number;
  k: number;
  j?: number;
  min: number;
  max: number;
  step: number;
  an: string;
  bn: string;
  /** 数えた物（日・人）と、値の単位。値が割合（0〜1）なら unit は % */
  each: string;
  unit: string;
  top: number;
  knob: string;
  knob2?: string;
};
const at = (set: Set, st: State) =>
  mixed(set.rows, set.na, set.nb, Number(st.k), set.n1 === undefined ? Number(st.j) : set.n1 - Number(st.k));
const say = (set: Set, v: number) => (set.unit === "%" ? pct(v) : `${Number(v.toFixed(1))}${set.unit}`);
const W = 360,
  L = 104,
  R = 46,
  h = 13;

export const mix: Scene<Set> = {
  init: (set) => ({ k: set.k, ...(set.n1 === undefined ? { j: set.j! } : {}) }),
  knobs: (set) =>
    [
      { key: "k", label: set.knob },
      { key: "j", label: set.knob2 ?? "" },
    ]
      .slice(0, set.n1 === undefined ? 2 : 1)
      .map((k) => ({
        ...k,
        kind: "range" as const,
        min: set.min,
        max: set.max,
        step: set.step,
        show: (v: number) => `${v}${set.each}`,
      })),
  values(set, state) {
    const m = at(set, state),
      d = m.a - m.b,
      far = Math.abs(d) > 1e-9;
    const gap = set.unit === "%" ? 100 * d : d;
    return {
      k: { v: Number(state.k), s: String(state.k) },
      j: { v: m.bn[0]!, s: String(m.bn[0]) },
      even: { v: Math.abs(m.an[0]! / set.na - m.bn[0]! / set.nb) < 1e-9 ? "同じ" : "違う", s: "" },
      a: { v: m.a, s: say(set, m.a) },
      b: { v: m.b, s: say(set, m.b) },
      gap: { v: Number(gap.toFixed(6)), s: String(Number(gap.toFixed(0))).replace("-", "−") },
      win: { v: far ? (d > 0 ? set.an : set.bn) : "同じ", s: far ? (d > 0 ? set.an : set.bn) : "同じ" },
    };
  },
  View({ set, state }) {
    const m = at(set, state);
    const rows = [
      ...set.rows.map((r, i) => ({ name: r.name, a: r.a, b: r.b, an: m.an[i]!, bn: m.bn[i]! })),
      { name: "合わせて", a: m.a, b: m.b, an: set.na, bn: set.nb },
    ];
    const step = 2 * h + 22;
    const w = (v: number) => (v / set.top) * (W - L - R);
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${rows.length * step - 2}`}
          className={s.svg}
          role="img"
          aria-label={rows
            .map(
              (r) =>
                `${r.name}：${set.an}は${r.an}${set.each}で${say(set, r.a)}、${set.bn}は${r.bn}${set.each}で${say(set, r.b)}`,
            )
            .join("。")}
        >
          {rows.map((r, i) => (
            <g key={r.name}>
              {i === rows.length - 1 && <line x1={0} x2={W} y1={i * step + 1} y2={i * step + 1} className={s.grid} />}
              <text x={0} y={i * step + 14} className={s.name}>
                {r.name}
              </text>
              {(["a", "b"] as const).map((k, j) => {
                const y = i * step + 18 + j * (h + 1),
                  n = k === "a" ? r.an : r.bn;
                return (
                  <g key={k}>
                    <text x={0} y={y + 11}>
                      {k === "a" ? set.an : set.bn} {n}
                      {set.each}
                    </text>
                    <rect x={L} y={y} width={n ? w(r[k]) : 0} height={h - 1} className={k === "a" ? s.hi : s.main} />
                    <text x={L + (n ? w(r[k]) : 0) + 4} y={y + 11}>
                      {n ? say(set, r[k]) : "なし"}
                    </text>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      </>
    );
  },
};
