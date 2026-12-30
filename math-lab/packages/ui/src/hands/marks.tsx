// 場面 marks：数直線の上の点と、そこから決まる印（平均・中央値・柵）。1つだけ動かして、どの印が動くかを見る。stats2-course の issue 1085
//   score：段階に付ける点を動かす（第5章 5.4）／top：いちばん大きい1人を動かす（第8章 8.3）／z：同じ1人の z と柵（第10章 10.3）
import { dataMedian, topZ } from "@math-lab/engine";
import s from "./Hands.module.css";
import { TriedPlot } from "./plot";
import type { Scene, Values } from "./types";

type Score = {
  kind: "score";
  rows: { name: string; n: number[] }[];
  levels: string[];
  v: number;
  min: number;
  max: number;
};
type Top = { kind: "top" | "z"; x: number[]; v?: number; min: number; max: number; unit: string; who: string };
type Set = Score | Top;
const init = (set: Set) => (set.kind === "score" ? set.v : (set.v ?? Math.max(...set.x)));
const f = (v: number, d = 2) => String(Number(v.toFixed(d))).replace("-", "−");
const means = (set: Score, v: number) =>
  set.rows.map((r) => r.n.reduce((t, n, i) => t + n * (i ? i + 1 : v), 0) / r.n.reduce((a, b) => a + b, 0));
const moved = (set: Top, v: number) => [...[...set.x].sort((a, b) => a - b).slice(0, -1), v];
const W = 360,
  L = 22,
  R = 20;

export const marks: Scene<Set> = {
  init: (set) => ({ v: init(set) }),
  knobs: (set) => [
    {
      key: "v",
      label: set.kind === "score" ? `「${set.levels[0]}」に付ける点` : set.who,
      kind: "range",
      min: set.min,
      max: set.max,
      step: 1,
      show: (v) => (set.kind === "score" ? `${f(v)}点` : `${v}${set.unit}`),
    },
  ],
  values(set, state): Values {
    const v = Number(state.v);
    if (set.kind === "score") {
      const [a, b] = means(set, v) as [number, number];
      const win = Math.abs(a - b) < 1e-9 ? "同じ" : a > b ? set.rows[0]!.name : set.rows[1]!.name;
      return { v: { v, s: f(v) }, a: { v: a, s: f(a) }, b: { v: b, s: f(b) }, win: { v: win, s: win } };
    }
    const x = moved(set, v),
      t = topZ(x);
    return {
      v: { v, s: String(v) },
      mean: { v: t.mean, s: f(t.mean, 1) },
      med: { v: dataMedian(x), s: f(dataMedian(x), 1) },
      z: { v: t.z, s: t.z.toFixed(3) },
      fence: { v: t.fence, s: f(t.fence, 1) },
    };
  },
  View({ set, state, tried }) {
    const v = Number(state.v);
    if (set.kind === "score") {
      const n = set.levels.length,
        ms = means(set, v);
      const x = (p: number) => L + ((p - set.min) / (n - set.min)) * (W - L - R);
      const most = Math.max(...set.rows.flatMap((r) => r.n));
      return (
        <svg
          viewBox={`0 0 ${W} 164`}
          className={s.svg}
          role="img"
          aria-label={set.rows.map((r, i) => `${r.name}の平均は${f(ms[i]!)}点`).join("。")}
        >
          {set.rows.map((r, i) => {
            const y = 60 + i * 74;
            return (
              <g key={r.name}>
                <text x={L} y={y - 42} className={s.name}>
                  {r.name}
                </text>
                <line x1={L} x2={W - R} y1={y} y2={y} className={s.grid} />
                {r.n.map((c, j) =>
                  c ? (
                    <g key={j}>
                      <rect
                        x={x(j ? j + 1 : v) - 7}
                        y={y - (c / most) * 32}
                        width={14}
                        height={(c / most) * 32}
                        className={j ? s.mainMid : s.main}
                      />
                      <text x={x(j ? j + 1 : v)} y={y - (c / most) * 32 - 3} textAnchor="middle">
                        {c}人
                      </text>
                    </g>
                  ) : null,
                )}
                <path d={`M${x(ms[i]!)} ${y + 1}l-6 10h12z`} className={s.hi} />
                <text x={x(ms[i]!) - 9} y={y + 13} textAnchor="end">
                  平均{f(ms[i]!)}
                </text>
              </g>
            );
          })}
          {Array.from({ length: n - set.min + 1 }, (_, i) => set.min + i)
            .filter((p) => p % 2 !== 0)
            .map((p) => (
              <text key={p} x={x(p)} y={161} textAnchor="middle">
                {f(p)}
              </text>
            ))}
        </svg>
      );
    }
    const xs = moved(set, v),
      t = topZ(xs),
      med = dataMedian(xs);
    const x = (p: number) => L + (p / set.max) * (W - L - R);
    const seen = new Map<number, number>();
    const y = 62;
    const step = set.max > 100 ? 50 : set.max > 40 ? 10 : 5;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} 104`}
          className={s.svg}
          role="img"
          aria-label={`${set.who}${v}${set.unit}。平均${f(t.mean, 1)}、${set.kind === "z" ? `柵${f(t.fence, 1)}` : `中央値${f(med, 1)}`}`}
        >
          <line x1={L} x2={W - R} y1={y} y2={y} className={s.grid} />
          {xs.map((p, i) => {
            const k = seen.get(p) ?? 0;
            seen.set(p, k + 1);
            return (
              <circle key={i} cx={x(p)} cy={y - 6 - k * 11} r={5} className={i === xs.length - 1 ? s.hi : s.dot} />
            );
          })}
          <path d={`M${x(t.mean)} ${y + 1}l-6 10h12z`} className={s.ink} />
          <text x={x(t.mean) + 9} y={y + 12}>
            平均
          </text>
          <line
            x1={x(set.kind === "z" ? t.fence : med)}
            x2={x(set.kind === "z" ? t.fence : med)}
            y1={12}
            y2={y}
            className={s.shelf}
          />
          <text x={x(set.kind === "z" ? t.fence : med) + 4} y={11}>
            {set.kind === "z" ? "柵" : "中央値"}
          </text>
          {Array.from({ length: Math.floor(set.max / step) + 1 }, (_, i) => i * step).map((p) => (
            <text key={p} x={x(p)} y={100} textAnchor={p ? "middle" : "start"}>
              {p}
              {p === 0 ? set.unit : ""}
            </text>
          ))}
        </svg>
        {set.kind === "z" && (
          <TriedPlot
            title={`${set.who}（横）と、その人のz（縦）`}
            min={set.min}
            max={set.max}
            unit={set.unit}
            top={3.4}
            goal={3}
            goalText="3"
            say={(q) => q.toFixed(3)}
            seen={tried.map((a) => [Number(a.v), topZ(moved(set, Number(a.v))).z])}
            now={[v, t.z]}
          />
        )}
      </>
    );
  },
};
