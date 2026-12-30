// 場面 flag：もとの割合だけを動かし、引っかかった物の中身が変わるのを見る（ベイズの定理。教科書 第17章 17.4。stats2-course の issue 1085）
import { posterior } from "@math-lab/engine";
import s from "./Hands.module.css";
import { pct, TriedPlot } from "./plot";
import type { Scene, State } from "./types";

type Set = {
  /** もとの割合（％）：はじめ・つまみの端 */
  prior: number;
  min: number;
  max: number;
  /** 引っかかる割合（％）：求める物の側・そうでない側 */
  sens: number;
  fpr: number;
  /** 数えるときの全体の個数 */
  n: number;
  goal: number;
  bad: string;
  good: string;
  knob: string;
  post: string;
};
const f = (v: number) => String(Number(v.toFixed(1)));
const calc = (set: Set, st: State) => {
  const p = Number(st.p) / 100,
    a = set.sens / 100,
    b = set.fpr / 100;
  return { p, hit: set.n * p * a, miss: set.n * (1 - p) * b, post: posterior(p, a, b) };
};
const W = 360;

export const flag: Scene<Set> = {
  init: (set) => ({ p: set.prior }),
  knobs: (set) => [
    { key: "p", label: set.knob, kind: "range", min: set.min, max: set.max, step: 1, show: (v) => `${v}%` },
  ],
  values(set, state) {
    const c = calc(set, state);
    return {
      p: { v: Number(state.p), s: `${state.p}%` },
      hit: { v: c.hit, s: f(c.hit) },
      miss: { v: c.miss, s: f(c.miss) },
      post: { v: 100 * c.post, s: pct(c.post, 1) },
    };
  },
  View({ set, state, tried }) {
    const c = calc(set, state);
    // 上：全体を横に分け（求める物・ほか）、引っかかる分を下から塗る。面積が個数。下：引っかかった分だけを集めて、端から端までに広げた帯
    const H = 104,
      top = 14,
      h = 40,
      cut = c.p * W,
      y1 = 78,
      k = c.post * W;
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${set.n}個あたりの見込みで、${set.bad}は${f(set.n * c.p)}個。引っかかるのは${set.bad}${f(c.hit)}個と${set.good}${f(c.miss)}個`}
        >
          <text x={0} y={10}>
            {set.n}個あたりの見込み（色の濃い所＝引っかかった分）
          </text>
          <rect x={0} y={top} width={cut} height={h} className={s.hiSoft} />
          <rect x={cut} y={top} width={W - cut} height={h} className={s.mainSoft} />
          <rect x={0} y={top + h * (1 - set.sens / 100)} width={cut} height={(h * set.sens) / 100} className={s.hi} />
          <rect
            x={cut}
            y={top + h * (1 - set.fpr / 100)}
            width={W - cut}
            height={(h * set.fpr) / 100}
            className={s.main}
          />
          <text x={0} y={72}>
            引っかかった分だけを集めると
          </text>
          <rect x={0} y={y1} width={k} height={24} className={s.hi} />
          <rect x={k} y={y1} width={W - k} height={24} className={s.main} />
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyHi} />
            {set.bad}
          </span>
          <span>
            <i className={s.keyMain} />
            {set.good}
          </span>
        </p>
        <TriedPlot
          title={`試した${set.knob}（横）と、${set.post}（縦）`}
          min={set.min}
          max={set.max}
          unit="%"
          goal={set.goal / 100}
          seen={tried.map((t) => [Number(t.p), calc(set, t).post])}
          now={[Number(state.p), c.post]}
          h={76}
        />
      </>
    );
  },
};
