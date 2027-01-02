// 場面 party：1人1人の確率は変えずに、そろって決める組の人数を変えて、買う人数の分布を見比べる（二項分布を使ってよいか。教科書 第19章 19.4。stats2-course の issue 1108）
import { groupPmf } from "@math-lab/engine";
import s from "./Hands.module.css";
import type { Scene } from "./types";

type Set = { n: number; p: number; sizes: number[]; unit: string };
const label = (g: number) => `${g}人ずつ`;
const size = (v: number | string) => Number.parseInt(String(v), 10);
const near = (v: number) => `約${v.toFixed(3)}`;
const W = 360,
  L = 6,
  T = 20,
  H = 130;

export const party: Scene<Set> = {
  init: (set) => ({ g: label(set.sizes[0]!) }),
  knobs: (set) => [{ key: "g", label: "一緒に決める人数", kind: "choice", options: set.sizes.map(label) }],
  values(set, state) {
    const g = size(state.g!),
      pmf = groupPmf(set.n, set.p, g);
    const e = pmf.reduce((a, q, k) => a + q * k, 0);
    return {
      g: { v: g, s: String(g) },
      zero: { v: pmf[0]!, s: near(pmf[0]!) },
      e: { v: e, s: String(Number(e.toFixed(6))) },
    };
  },
  View({ set, state }) {
    const g = size(state.g!),
      pmf = groupPmf(set.n, set.p, g),
      alone = groupPmf(set.n, set.p, set.sizes[0]!);
    // 縦の目盛りは、どの組の人数でも同じ（棒どうしを高さで比べるため）
    const top = Math.max(...set.sizes.flatMap((v) => groupPmf(set.n, set.p, v)));
    const step = (W - 2 * L) / (set.n + 1),
      w = step * 0.66;
    const x = (k: number) => L + (k + 0.5) * step,
      y = (q: number) => T + H - (q / top) * H;
    const mean = pmf.reduce((a, q, k) => a + q * k, 0);
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${T + H + 46}`}
          className={s.svg}
          role="img"
          aria-label={`${label(g)}決めるときの、買う人数の確率。${pmf.flatMap((q, k) => (q >= 0.001 ? [`${k}${set.unit}が${near(q)}`] : [])).join("、")}。期待値は${Number(mean.toFixed(6))}${set.unit}`}
        >
          <text x={0} y={10}>
            買う人数（横）と、その確率（縦）
          </text>
          {pmf.map((q, k) => (
            <g key={k}>
              <rect x={x(k) - w / 2} y={y(q)} width={w} height={T + H - y(q)} className={k === 0 ? s.hi : s.main} />
              {g !== set.sizes[0] && alone[k]! >= 0.001 && (
                <rect x={x(k) - w / 2} y={y(alone[k]!)} width={w} height={T + H - y(alone[k]!)} className={s.ghost2} />
              )}
              {k % 2 === 0 && (
                <text x={x(k)} y={T + H + 13} textAnchor="middle">
                  {k}
                </text>
              )}
            </g>
          ))}
          <line x1={0} x2={W} y1={T + H} y2={T + H} className={s.grid} />
          <path d={`M${x(mean)},${T + H + 18} l-6,10 h12 z`} className={s.ink} />
          <text x={x(mean)} y={T + H + 41} textAnchor="middle" className={s.name}>
            {`期待値 ${Number(mean.toFixed(6))}${set.unit}`}
          </text>
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyHi} />
            だれも買わない
          </span>
          <span>
            <i className={s.keyMain} />1{set.unit}以上が買う
          </span>
          <span>点線の枠は、{label(set.sizes[0]!)}のとき</span>
        </p>
      </>
    );
  },
};
