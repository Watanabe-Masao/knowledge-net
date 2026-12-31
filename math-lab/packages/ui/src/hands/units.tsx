// 場面 units：同じ2つの物を、単位ごとの0から棒にして、「何倍」が単位で変わるかを見る（測定尺度。教科書 第5章 5.4。stats2-course の issue 1085）
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

/** 値 v を、別の単位では v×k＋b と書く */
type Item = {
  name: string;
  a: number;
  b: number;
  an: string;
  bn: string;
  units: { u: string; k: number; b: number }[];
};
type Set = { items: Item[]; start: string };
const item = (set: Set, st: State) => set.items.find((d) => d.name === st.data)!;
const num = (v: number) => String(Number(v.toFixed(2)));
const rows = (d: Item) =>
  d.units.map((u) => {
    const a = d.a * u.k + u.b,
      b = d.b * u.k + u.b;
    return { u: u.u, a, b, r: b / a };
  });
const times = (r: number) => (Math.abs(r - Number(r.toFixed(3))) < 1e-9 ? "" : "約") + String(Number(r.toFixed(3)));
const W = 360,
  L = 38,
  R = 146,
  h = 12;

export const units: Scene<Set> = {
  init: (set) => ({ data: set.start }),
  knobs: (set) => [{ key: "data", label: "データ", kind: "choice", options: set.items.map((d) => d.name) }],
  values(set, state) {
    const d = item(set, state),
      r = rows(d);
    const same = r.every((x) => Math.abs(x.r - r[0]!.r) < 1e-9) ? "同じ" : "違う";
    return {
      data: { v: d.name, s: d.name },
      same: { v: same, s: same },
      list: { v: r.length, s: r.map((x) => `${x.u}で${times(x.r)}倍`).join("、") },
    };
  },
  View({ set, state }) {
    const d = item(set, state),
      r = rows(d);
    const most = Math.max(...set.items.map((i) => i.units.length)),
      step = 2 * h + 22;
    return (
      <svg
        viewBox={`0 0 ${W} ${most * step + 4}`}
        className={s.svg}
        role="img"
        aria-label={r.map((x) => `${x.u}：${d.an}${num(x.a)}、${d.bn}${num(x.b)}、${times(x.r)}倍`).join("。")}
      >
        {r.map((x, i) => (
          <g key={x.u}>
            <line x1={L} x2={L} y1={i * step + 4} y2={i * step + 2 * h + 12} className={s.shelf} />
            {([x.a, x.b] as const).map((v, j) => (
              <g key={j}>
                <text x={0} y={i * step + 18 + j * (h + 2)}>
                  {j ? d.bn : d.an}
                </text>
                <rect
                  x={L}
                  y={i * step + 8 + j * (h + 2)}
                  width={(v / x.b) * (W - L - R)}
                  height={h}
                  className={j ? s.hi : s.main}
                />
                <text x={L + (v / x.b) * (W - L - R) + 4} y={i * step + 18 + j * (h + 2)}>
                  {num(v)}
                  {x.u}
                </text>
              </g>
            ))}
            <text x={W} y={i * step + 25} textAnchor="end" className={s.name}>
              {times(x.r)}倍
            </text>
          </g>
        ))}
      </svg>
    );
  },
};
