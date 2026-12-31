// 場面 shift：記録の線を写し取って横へずらし、もとの線との重なりを見る（自己相関。教科書 第14章 14.5。stats2-course の issue 1085）
import { selfCorr } from "@math-lab/engine";
import s from "./Hands.module.css";
import { TriedPlot } from "./plot";
import type { Scene } from "./types";

type Set = { y: number[]; lag: number; max: number; ylab: string };
const f = (v: number) => v.toFixed(2).replace("-", "−");
const W = 360,
  L = 26,
  R = 8,
  T = 18,
  H = 128,
  B = 18;

export const shift: Scene<Set> = {
  init: (set) => ({ lag: set.lag }),
  knobs: (set) => [
    { key: "lag", label: "右へずらす", kind: "range", min: 1, max: set.max, step: 1, show: (v) => `${v}日` },
  ],
  values(set, state) {
    const lag = Number(state.lag),
      r = selfCorr(set.y, lag);
    // 山＝自己相関が正で、すぐ前とすぐ後より高い所（教科書 14.5 の決め方）
    const top = lag > 1 && r > 0 && r > selfCorr(set.y, lag - 1) && r > selfCorr(set.y, lag + 1);
    return {
      peak: { v: top ? "山" : "山でない", s: top ? "すぐ前とすぐ後より高い" : "" },
      prev: { v: lag > 1 ? selfCorr(set.y, lag - 1) : 1, s: lag > 1 ? f(selfCorr(set.y, lag - 1)) : "1.00" },
      next: { v: selfCorr(set.y, lag + 1), s: f(selfCorr(set.y, lag + 1)) },
      lag: { v: lag, s: String(lag) },
      r: { v: r, s: f(r) },
    };
  },
  View({ set, state, tried }) {
    const lag = Number(state.lag),
      n = set.y.length,
      r = selfCorr(set.y, lag);
    const lo = Math.min(...set.y),
      hi = Math.max(...set.y);
    const x = (i: number) => L + (i / (n - 1)) * (W - L - R),
      y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
    const path = (ys: number[], from: number) => ys.map((v, i) => `${i ? "L" : "M"}${x(from + i)} ${y(v)}`).join("");
    const all = Array.from({ length: set.max }, (_, i) => selfCorr(set.y, i + 1));
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={s.svg}
          role="img"
          aria-label={`${n}日の記録の線と、それを${lag}日右へずらした線。自己相関は${f(r)}`}
        >
          <text x={2} y={10}>
            {set.ylab}
          </text>
          <line x1={L} x2={W - R} y1={y(lo)} y2={y(lo)} className={s.grid} />
          <path d={path(set.y, 0)} className={s.line2} />
          <path d={path(set.y.slice(0, n - lag), lag)} className={s.nowLine} />
          {[1, 8, 15, 22, n].map((d) => (
            <text key={d} x={x(d - 1)} y={H - 4} textAnchor={d === n ? "end" : "middle"}>
              {d}
              {d === n ? "日" : ""}
            </text>
          ))}
        </svg>
        <p className={s.legend}>
          <span>
            <i className={s.keyMain} />
            毎日の記録
          </span>
          <span>
            <i className={s.keyHi} />
            写した線を、ずらした物
          </span>
        </p>
        <TriedPlot
          title="ずらした日数（横）と、重なり方＝自己相関（縦）"
          min={1}
          max={set.max}
          unit="日"
          top={Math.max(...all)}
          bottom={Math.min(...all)}
          say={f}
          seen={tried.map((a) => [Number(a.lag), selfCorr(set.y, Number(a.lag))])}
          now={[lag, r]}
          h={92}
        />
      </>
    );
  },
};
