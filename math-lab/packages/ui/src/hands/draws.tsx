// 場面 draws：標本を何度も取り直したときの、計算した数の集まり方を、2つの決め方で上下に並べる
// （第2章 2.4：選ばれ方／第9章 9.5：割る数）。stats2-course の issue 1085
// 起こした結果は種で決まる（同じ選び方なら、いつ開いても同じ図）。横の目盛りは固定し、柱の高さは回数の割合
import { dataMean, drawnMeans, drawnVars, twoGroups } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene } from "./types";

type Common = {
  min: number;
  max: number;
  bin: number;
  seed: number;
  truth: number;
  name: string;
  unit: string;
  ways: [string, string];
  /** つまみ：調べる数、または取り直す回数 */
  nums: number[];
  knob: string;
};
type Set = Common &
  (
    | { kind: "who"; groups: { n: number; mean: number }[]; spread: number; times: number }
    | { kind: "div"; x: number[]; n: number }
  );

const runs = (set: Set, num: number): [number[], number[]] => {
  if (set.kind === "div")
    return [set.n, set.n - 1].map((by) => drawnVars(set.x, set.n, by, num, set.seed)) as [number[], number[]];
  const g = twoGroups(set.groups, set.spread);
  return [drawnMeans(g.flat(), num, set.times, set.seed), drawnMeans(g[0]!, num, set.times, set.seed)];
};
const share = (set: Set, xs: number[]) => {
  const n = Math.round((set.max - set.min) / set.bin);
  const c = Array.from({ length: n }, () => 0);
  for (const v of xs) c[Math.min(n - 1, Math.max(0, Math.floor((v - set.min) / set.bin + 1e-9)))]! += 1 / xs.length;
  return c;
};
const f = (v: number) => v.toFixed(1);
const W = 360,
  L = 8,
  h = 60,
  T = 20,
  gap = 40;

export const draws: Scene<Set> = {
  init: (set) => ({ num: String(set.nums[0]) }),
  knobs: (set) => [{ key: "num", label: set.knob, kind: "choice", options: set.nums.map(String) }],
  values(set, state) {
    const [a, b] = runs(set, Number(state.num));
    return {
      num: { v: Number(state.num), s: String(state.num) },
      a: { v: dataMean(a), s: f(dataMean(a)) },
      b: { v: dataMean(b), s: f(dataMean(b)) },
      wa: { v: Math.max(...a) - Math.min(...a), s: `${f(Math.min(...a))}〜${f(Math.max(...a))}` },
      wb: { v: Math.max(...b) - Math.min(...b), s: `${f(Math.min(...b))}〜${f(Math.max(...b))}` },
      truth: { v: set.truth, s: f(set.truth) },
    };
  },
  View({ set, state }) {
    const two = runs(set, Number(state.num)),
      c = two.map((r) => share(set, r));
    const top = Math.max(...c.flat());
    const x = (v: number) => L + ((v - set.min) / (set.max - set.min)) * (W - 2 * L);
    const H = T + 2 * h + gap + 34;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={two
            .map(
              (r, i) =>
                `${set.ways[i]}：${r.length}回分の結果は${f(Math.min(...r))}から${f(Math.max(...r))}、その平均は${f(dataMean(r))}`,
            )
            .concat(`${set.name}は${set.truth}${set.unit}`)
            .join("。")}
        >
          {two.map((r, i) => {
            const y0 = T + h + i * (h + gap),
              mid = dataMean(r);
            return (
              <g key={i}>
                <text x={L} y={y0 - h - 7} className={s.name}>
                  {set.ways[i]}
                </text>
                <line x1={L} x2={W - L} y1={y0} y2={y0} className={s.grid} />
                {c[i]!.map((v, k) =>
                  v ? (
                    <rect
                      key={k}
                      x={x(set.min + k * set.bin)}
                      y={y0 - (v / top) * h}
                      width={x(set.min + set.bin) - x(set.min)}
                      height={(v / top) * h}
                      className={`${s.bar} ${s.mainMid}`}
                    />
                  ) : null,
                )}
                <line x1={x(set.truth)} x2={x(set.truth)} y1={y0 - h} y2={y0} className={s.shelf} />
                <path d={`M${x(mid)} ${y0 + 1}l-6 10h12z`} className={s.hi} />
              </g>
            );
          })}
          {[set.min, set.truth, set.max].map((v, i) => (
            <text
              key={i}
              x={i === 1 ? x(v) : i ? W - L : L}
              y={H - 4}
              textAnchor={i === 1 ? "middle" : i ? "end" : "start"}
            >
              {v}
              {i === 1 ? "" : set.unit}
            </text>
          ))}
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyMainSoft} />
            {two[0].length}回分の結果
          </span>
          <span>▲＝その平均</span>
          <span>縦の線＝{set.name}</span>
        </p>
      </>
    );
  },
};
