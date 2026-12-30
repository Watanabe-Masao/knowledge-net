// 場面 order：袋から戻さずに順に引き、先の人とあとの人の当たる確率を面積で比べる（乗法定理。教科書 第16章 16.6。stats2-course の issue 1085）
import { urnKthRed, urnSecondRedGiven } from "@math-lab/engine";
import s from "./Hands.module.css";
import { pct } from "./plot";
import type { Scene, State } from "./types";

type Set = { red: number; blue: number; max: number };
const calc = (st: State) => {
  const r = Number(st.r),
    b = Number(st.b);
  const first = r / (r + b);
  return {
    first,
    second: urnKthRed(r, b, 2),
    afterWin: urnSecondRedGiven(r, b, true),
    afterLose: urnSecondRedGiven(r, b, false),
  };
};
const W = 360,
  L = 60;

export const order: Scene<Set> = {
  veils: true,
  init: (set) => ({ r: set.red, b: set.blue }),
  knobs: (set) => [
    { key: "r", label: "赤（当たり）", kind: "range", min: 1, max: set.max, step: 1, show: (v) => `${v}個` },
    { key: "b", label: "青（外れ）", kind: "range", min: 1, max: set.max, step: 1, show: (v) => `${v}個` },
  ],
  values(set, state) {
    const c = calc(state),
      r = Number(state.r),
      b = Number(state.b);
    return {
      r: { v: r, s: String(r) },
      b: { v: b, s: String(b) },
      gap: { v: r - b, s: String(r - b) },
      moved: { v: r === set.red && b === set.blue ? "はじめ" : "別の袋", s: "" },
      first: { v: c.first, s: pct(c.first, 1), open: true },
      second: { v: c.second, s: pct(c.second, 1) },
    };
  },
  View({ state, veil }) {
    const c = calc(state);
    const w = W - L,
      a = c.first * w,
      a2 = c.first * c.afterWin * w,
      b2 = (1 - c.first) * c.afterLose * w;
    const row = (y: number, name: string) => (
      <text x={0} y={y + 17}>
        {name}
      </text>
    );
    return (
      <>
        <svg
          viewBox={`0 0 ${W} 92`}
          className={s.svg}
          role="img"
          aria-label={
            veil
              ? `先の人が当たる確率は${pct(c.first, 1)}。あとの人は、予想してから出る`
              : `先の人が当たる確率は${pct(c.first, 1)}。あとの人が当たる確率は${pct(c.second, 1)}で、先の人が当たったあとの分と、外れたあとの分を足した長さ`
          }
        >
          {row(0, "先の人")}
          <rect x={L} y={2} width={w} height={24} className={s.mainSoft} />
          <rect x={L} y={2} width={a} height={24} className={s.main} />
          {row(34, "あとの人")}
          <rect x={L} y={36} width={w} height={24} className={s.mainSoft} />
          {veil ? (
            <text x={L + w / 2} y={52} textAnchor="middle">
              ？
            </text>
          ) : (
            <>
              <rect x={L} y={36} width={a2} height={24} className={s.hi} />
              <rect x={L + a2} y={36} width={b2} height={24} className={s.second} />
              <line x1={L + a} x2={L + a} y1={0} y2={64} className={s.ghost} />
            </>
          )}
          <text x={L} y={80}>
            0%
          </text>
          <text x={W} y={80} textAnchor="end">
            100%
          </text>
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyMain} />
            先の人が当たる
          </span>
          <span>
            <i className={s.keyHi} />
            先が当たり、あとも当たる
          </span>
          <span>
            <i className={s.keySecond} />
            先が外れ、あとが当たる
          </span>
        </p>
      </>
    );
  },
};
