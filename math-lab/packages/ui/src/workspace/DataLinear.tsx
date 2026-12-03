// 8 変換（パターン4：データで決まる。stats2-course の issue 673）：全部の値を a 倍して b 足す（y＝ax＋b）。
// 平均・中央値は a 倍して b 足した位置へ、分散は a² 倍、標準偏差・範囲・四分位範囲は |a| 倍になることを、元のデータの値と並べて見る。
import { dataMean, dataMedian, dataQuartiles, dataVar } from "@math-lab/engine";
import { haptic } from "../motion";
import { fmt, minus, paren, signed } from "./shared";
import type { WsCtx } from "./ctx";
import s from "../Workspace.module.css";

export function DataLinear({ w }: { w: WsCtx }) {
  const d = w.data!;
  const {
    st: { a, b },
    patch,
  } = w;
  const xs = d.xs,
    m = d.summary;
  const mx = dataMean(xs),
    medx = dataMedian(xs),
    vx = dataVar(xs);
  const qx = xs.length >= 2 ? dataQuartiles(xs) : undefined;
  return (
    <fieldset className={s.linear} data-testid="ws-linear">
      <legend>全部の値を a 倍して b 足す（y＝ax＋b）</legend>
      {(
        [
          ["a", a, (v: number) => patch({ a: v }), -3, 3, 0.5, "掛ける定数"],
          ["b", b, (v: number) => patch({ b: v }), -10, 10, 1, "足す定数"],
        ] as const
      ).map(([k, v, setV, mn, mxv, st, name]) => (
        <label key={k} className={s.slider}>
          <span className={s.sliderSym}>{k}</span>
          <span className={s.sliderName}>{name}</span>
          <b className={s.sliderVal}>{v}</b>
          <input
            type="range"
            min={mn}
            max={mxv}
            step={st}
            value={v}
            onChange={(e) => {
              haptic();
              setV(Number(e.target.value));
            }}
            style={{ "--fill": `${((v - mn) / (mxv - mn)) * 100}%` } as React.CSSProperties}
            aria-label={`${k}（${name}）`}
            data-testid={`ws-${k}`}
          />
        </label>
      ))}
      <dl className={s.dataLinear} data-testid="ws-data-linear">
        <dt>平均</dt>
        <dd>
          {signed(a, false)}×{paren(mx)}
          {signed(b, true)}＝<b data-testid="ws-linear-mean">{minus(fmt(m.mean, 4))}</b>
        </dd>
        <dt>中央値</dt>
        <dd>
          {signed(a, false)}×{paren(medx)}
          {signed(b, true)}＝<b>{minus(fmt(m.median, 4))}</b>
        </dd>
        <dt>データの分散</dt>
        <dd>
          {signed(a, false)}²×{fmt(vx, 4)}＝<b data-testid="ws-linear-var">{fmt(m.v, 4)}</b>（b は効かない）
        </dd>
        {qx && m.q1 !== undefined && m.q3 !== undefined && (
          <>
            <dt>四分位範囲</dt>
            <dd>
              |a|×{fmt(qx.q3 - qx.q1, 4)}＝<b>{fmt(m.q3 - m.q1, 4)}</b>
              {a < 0 ? "（a が負なので、Q₁ と Q₃ が入れ替わる）" : ""}
            </dd>
          </>
        )}
      </dl>
    </fieldset>
  );
}
