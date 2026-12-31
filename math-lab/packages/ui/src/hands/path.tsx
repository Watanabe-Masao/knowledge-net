// 場面 path：期ごとの値の動き。stats2-course の issue 1085
//   back：上がったあと、何%下げると元に戻るか（第6章 6.4）／same：毎年同じ率で増えたとしたら、どこに着くか（6.5）／base：100にする月を替える（6.6）
import s from "./Hands.module.css";
import type { Scene, State, Values } from "./types";

type Back = {
  kind: "back";
  from: number;
  up: number;
  v: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  names: string[];
};
type Same = {
  kind: "same";
  y: number[];
  v: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  names: string[];
};
type Base = { kind: "base"; rows: { name: string; y: number[] }[]; names: string[]; start: string };
type Set = Back | Same | Base;
const r1 = (v: number) => String(Number(v.toFixed(1)));
const rate = (v: number) => (v > 0 ? `＋${v}` : String(v).replace("-", "−"));
const grow = (from: number, g: number, n: number) => Array.from({ length: n }, (_, i) => from * (1 + g / 100) ** i);
const index = (set: Base, base: string) => {
  const b = set.names.indexOf(base);
  return set.rows.map((r) => r.y.map((v) => (100 * v) / r.y[b]!));
};
const W = 360,
  T = 16,
  B = 20;

/** 折れ線（横は期、縦は0から）。字は、端の点の右か上に置く */
function Lines(p: {
  names: string[];
  top: number;
  label: string;
  lines: {
    y: number[];
    from: number;
    cls: string;
    dot: string;
    say?: (v: number, i: number) => string | null;
  }[];
  h: number;
}) {
  const x = (i: number) => 26 + (i / (p.names.length - 1)) * (W - 62);
  const y = (v: number) => p.h - B - (v / p.top) * (p.h - T - B);
  /** 同じ期に、もっと高い線の字があれば、点の下に置く（字どうしを重ねない） */
  const below = (l: (typeof p.lines)[number], v: number, i: number) =>
    p.lines.some((o) => o !== l && o.say && (o.y[l.from + i - o.from] ?? -1) > v);
  return (
    <svg viewBox={`0 0 ${W} ${p.h}`} className={s.svg} role="img" aria-label={p.label}>
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} className={s.grid} />
      {p.names.map((n, i) => (
        <text key={n} x={x(i)} y={p.h - 5} textAnchor="middle">
          {n}
        </text>
      ))}
      {p.lines.map((l, k) => (
        <g key={k}>
          <path d={l.y.map((v, i) => `${i ? "L" : "M"}${x(l.from + i)} ${y(v)}`).join("")} className={l.cls} />
          {l.y.map((v, i) => {
            const t = l.say?.(v, i);
            return (
              <g key={i}>
                <circle cx={x(l.from + i)} cy={y(v)} r={4} className={l.dot} />
                {t && (
                  <text x={x(l.from + i)} y={y(v) + (below(l, v, i) ? 17 : -8)} textAnchor="middle">
                    {t}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

export const path: Scene<Set> = {
  init: (set): State => (set.kind === "base" ? { v: set.start } : { v: set.v }),
  knobs: (set) =>
    set.kind === "base"
      ? [{ key: "v", label: "100にする月", kind: "choice", options: set.names }]
      : [
          {
            key: "v",
            label: set.kind === "back" ? `${set.names[2]}の増減率` : "毎年同じ増減率",
            kind: "range",
            min: set.min,
            max: set.max,
            step: set.step,
            show: (v) => `${rate(v)}%`,
          },
        ],
  values(set, state): Values {
    if (set.kind === "base") {
      const [a, b] = index(set, String(state.v)) as [number[], number[]];
      const x = a.at(-1)!,
        y = b.at(-1)!;
      const up = Math.abs(x - y) < 1e-9 ? "並ぶ" : x > y ? set.rows[0]!.name : set.rows[1]!.name;
      return {
        v: { v: String(state.v), s: String(state.v) },
        up: { v: up, s: up },
        a: { v: x, s: r1(x) },
        b: { v: y, s: r1(y) },
      };
    }
    const g = Number(state.v);
    if (set.kind === "back") {
      const end = set.from * (1 + set.up / 100) * (1 + g / 100);
      return {
        v: { v: g, s: rate(g) },
        end: { v: end, s: r1(end) },
        from: { v: set.from, s: String(set.from) },
        gap: {
          v: end - set.from,
          s:
            Math.abs(end - set.from) < 1e-9
              ? "ちょうど同じ"
              : `${r1(Math.abs(end - set.from))}${set.unit}${end > set.from ? "高い" : "安い"}`,
        },
      };
    }
    const n = set.y.length,
      real = set.y.at(-1)!,
      end = grow(set.y[0]!, g, n).at(-1)!;
    const near = Array.from(
      { length: Math.round((set.max - set.min) / set.step) + 1 },
      (_, i) => set.min + i * set.step,
    )
      .map((c) => Math.abs(grow(set.y[0]!, c, n).at(-1)! - real))
      .reduce((a, b) => Math.min(a, b));
    const fit = Math.abs(Math.abs(end - real) - near) < 1e-9 ? "いちばん近い" : end > real ? "高い" : "低い";
    const next = grow(real, g, n).at(-1)!;
    return {
      v: { v: g, s: rate(g) },
      end: { v: end, s: r1(end) },
      real: { v: real, s: String(real) },
      fit: { v: fit, s: fit },
      next: { v: next, s: r1(next) },
    };
  },
  View({ set, state }) {
    if (set.kind === "base") {
      const rows = index(set, String(state.v));
      // いちばん上の点の字が、図の上で切れないように、少し余らせる
      const top = Math.max(...set.names.flatMap((n) => index(set, n).flat())) * 1.1;
      return (
        <>
          <Lines
            names={set.names}
            top={top}
            h={176}
            label={`${state.v}＝100の指数。${set.rows.map((r, k) => `${r.name}は${rows[k]!.map(r1).join("、")}`).join("。")}`}
            lines={rows.map((y, k) => ({
              y,
              from: 0,
              cls: k ? s.nowLine! : s.line2!,
              dot: k ? s.hi! : s.main!,
              // 2つの店が同じ高さなら、字は1つ
              say: (v, i) => (k && Math.abs(v - rows[0]![i]!) < 1e-9 ? null : r1(v)),
            }))}
          />
          <p className={s.legend}>
            {set.rows.map((r, k) => (
              <span key={r.name}>
                <i className={k ? s.keyHi : s.keyMain} />
                {r.name}（売上 {r.y.join("→")}）
              </span>
            ))}
          </p>
        </>
      );
    }
    const g = Number(state.v);
    if (set.kind === "back") {
      const mid = set.from * (1 + set.up / 100),
        ys = [set.from, mid, mid * (1 + g / 100)];
      const h = 150,
        top = mid * 1.05,
        y = (v: number) => h - B - (v / top) * (h - T - B),
        w = W / 3;
      return (
        <svg
          viewBox={`0 0 ${W} ${h}`}
          className={s.svg}
          role="img"
          aria-label={ys.map((v, i) => `${set.names[i]}${r1(v)}${set.unit}`).join("、")}
        >
          {ys.map((v, i) => (
            <g key={i}>
              <rect
                x={i * w + 26}
                y={y(v)}
                width={w - 52}
                height={y(0) - y(v)}
                className={i === 2 ? s.hi : s.mainMid}
              />
              <text x={i * w + w / 2} y={y(v) - 4} textAnchor="middle">
                {r1(v)}
              </text>
              <text x={i * w + w / 2} y={h - 5} textAnchor="middle">
                {set.names[i]}
                {i === 1 ? `（${rate(set.up)}%）` : ""}
              </text>
            </g>
          ))}
          <line x1={0} x2={W} y1={y(set.from)} y2={y(set.from)} className={s.ghost} />
        </svg>
      );
    }
    const n = set.y.length,
      real = set.y.at(-1)!;
    return (
      <>
        <Lines
          names={set.names}
          top={Math.max(...set.y, ...grow(real, set.max, n), ...grow(set.y[0]!, set.max, n)) * 1.1}
          h={160}
          label={`実際は${set.y.join("、")}${set.unit}。毎年${rate(g)}%なら、${grow(set.y[0]!, g, n).map(r1).join("、")}${set.unit}`}
          lines={[
            { y: set.y, from: 0, cls: s.line2!, dot: s.main!, say: (v) => r1(v) },
            { y: grow(set.y[0]!, g, n), from: 0, cls: s.nowLine!, dot: s.hi! },
            {
              y: grow(real, g, n),
              from: n - 1,
              cls: s.ghost2!,
              dot: s.trail!,
              say: (v, i) => (i === n - 1 ? r1(v) : null),
            },
          ]}
        />
        <p className={s.legend}>
          <span>
            <i className={s.keyMain} />
            実際の売上
          </span>
          <span>
            <i className={s.keyHi} />
            毎年同じ率なら
          </span>
          <span>点線＝この先も同じ率なら</span>
        </p>
      </>
    );
  },
};
