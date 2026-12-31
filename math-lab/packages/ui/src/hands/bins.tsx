// 場面 bins：同じデータを、区切り方（幅・始まり）だけ変えて、はじめの図と上下に並べる（ヒストグラム。教科書 第7章 7.4。stats2-course の issue 1085）
import { binCounts } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = { x: number[]; w: number; from: number; widths: number[]; starts: number[]; end: number; unit: string };
const at = (set: Set, st: State) => {
  const w = Number(st.w),
    from = Number(st.from);
  const bins = binCounts(set.x, w, from, set.end);
  const top = Math.max(...bins.map((b) => b.n));
  const used = bins.map((b, i) => (b.n ? i : -1)).filter((i) => i >= 0);
  return {
    w,
    from,
    bins,
    top,
    peak: bins.filter((b) => b.n === top).map((b) => `${b.from}〜${b.from + w}`),
    gap: bins.slice(used[0], used.at(-1)! + 1).some((b) => !b.n),
  };
};
const W = 360,
  L = 8,
  h = 62;

export const bins: Scene<Set> = {
  init: (set) => ({ w: String(set.w), from: String(set.from) }),
  knobs: (set) => [
    { key: "w", label: `階級の幅（${set.unit}）`, kind: "choice", options: set.widths.map(String) },
    { key: "from", label: `始まり（${set.unit}）`, kind: "choice", options: set.starts.map(String) },
  ],
  values(set, state) {
    const n = at(set, state);
    return {
      w: { v: n.w, s: String(n.w) },
      from: { v: n.from, s: String(n.from) },
      peak: { v: n.peak[0]!, s: n.peak.join("と") },
      top: { v: n.top, s: String(n.top) },
      gap: { v: n.gap ? "あり" : "なし", s: n.gap ? "あり" : "なし" },
      n: { v: set.x.length, s: String(set.x.length) },
    };
  },
  View({ set, state, first }) {
    const all = [at(set, first), at(set, state)] as const;
    // 縦の目盛りは、選べる区切り方の全部でいちばん高い柱に合わせて固定する
    const every = set.widths.flatMap((w) => set.starts.map((from) => at(set, { w, from })));
    const high = Math.max(...every.map((n) => n.top));
    const lo = Math.min(...set.starts);
    // 横の右の端も、選べる区切り方の全部で、いちばん右の柱の終わりに合わせる（幅20・始まり10なら70まで届く）
    const right = Math.max(...every.map((n) => n.bins.at(-1)!.from + n.w));
    const x = (v: number) => L + ((v - lo) / (right - lo)) * (W - 2 * L);
    const tick: number[] = [];
    for (let t = Math.ceil(lo / 10) * 10; t <= right; t += 10) tick.push(t);
    const y0 = 16,
      gap = 34;
    const base = [y0 + h, y0 + h + gap + h] as const;
    return (
      <svg
        viewBox={`0 0 ${W} ${base[1] + 18}`}
        className={s.svg}
        role="img"
        aria-label={all
          .map(
            (n, i) =>
              `${i ? "今の図" : "はじめの図"}：幅${n.w}、${n.from}から。度数は${n.bins.map((b) => b.n).join("、")}`,
          )
          .join("。")}
      >
        {all.map((n, i) => (
          <g key={i}>
            <text x={W - L} y={base[i]! - h - 2} textAnchor="end">
              {i ? "今の図" : "はじめの図"}（幅{n.w}、{n.from}から）
            </text>
            <line x1={L} x2={W - L} y1={base[i]} y2={base[i]} className={s.grid} />
            {n.bins.map((b) => (
              <rect
                key={b.from}
                x={x(b.from)}
                y={base[i]! - (b.n / high) * h}
                width={x(b.from + n.w) - x(b.from)}
                height={(b.n / high) * h}
                className={`${s.bar} ${b.n === n.top ? s.hi : s.mainSoft}`}
              />
            ))}
          </g>
        ))}
        {/* 2つの図の間に、データの値そのものを置く（どちらの図も同じ値を数えている） */}
        {set.x.map((v, i) => (
          <line key={i} x1={x(v)} x2={x(v)} y1={base[0] + 3} y2={base[0] + 11} className={s.rug} />
        ))}
        {tick.map((t) => (
          <text key={t} x={x(t)} y={base[1] + 13} textAnchor="middle">
            {t}
          </text>
        ))}
        <text x={W} y={base[0] + 14} textAnchor="end">
          元の値
        </text>
      </svg>
    );
  },
};
