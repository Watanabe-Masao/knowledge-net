// 7 図（パターン4：データで決まる。stats2-course の issue 673）：点の図（同じ値は上に積む）と、その下に同じデータの箱ひげ図。
// 平均は▲と点線、中央値は箱の中の線。点を横に引くとその値が変わり、式・計算の段・箱ひげ図が一緒に動く（指で動かす面はこの図1つ。画面の原則 2）。
// 縦の指の動きはページの送りに渡す（touch-action: pan-y）。変換（aX＋b）しているときは、変換したデータを描き、引いた位置は元の値に戻して入れる。
import { useRef } from "react";
import { haptic } from "../motion";
import { fmt, num6 } from "./shared";
import type { WsCtx } from "./ctx";
import s from "../Workspace.module.css";

export function DataChart({ w }: { w: WsCtx }) {
  const d = w.data!;
  const {
    st: { a, b },
    transformed,
  } = w;
  const { ys, summary: m, set } = d;
  const W = 320,
    L = 12,
    R = 12,
    DOT_BASE = 92,
    BOX_Y = 122,
    H = 158;
  // 横の窓：場面の範囲（変換しているときは、変換した範囲）と、今の値の両方が入る所
  const ends = [a * set.lo + b, a * set.hi + b, m.min, m.max];
  const lo = Math.min(...ends),
    hi = Math.max(...ends);
  const span = hi - lo || 1;
  const X = (v: number) => L + ((v - lo) / span) * (W - L - R);
  // 同じ値は上に積む（何番目に積むか）
  const stackOf = new Map<number, number>();
  const level = ys.map((y) => {
    const k = Number(y.toPrecision(12));
    const n = stackOf.get(k) ?? 0;
    stackOf.set(k, n + 1);
    return n;
  });
  // 同じ値がたくさん積まれても、点が図の上へはみ出さないように、積む間隔（と点の大きさ）を詰める（図の高さは変えない：
  // 引いている最中に下の内容が動かないように。渡辺さん 2026-12-08 の実機確認：0 を15個積んで、上の札とボタンに重なった）
  // 点が重なるほど詰めるとき（間隔が点の直径 7 より狭い）は、積み上げの上に個数（×15）を出すので、その字の分（14）だけ上を空ける
  // （空けないと、個数の字が図の上の端からはみ出した。自己レビュー 2026-12-08）
  const top = Math.max(0, ...level),
    room = top > 0 && (DOT_BASE - 10) / top < 7 ? DOT_BASE - 24 : DOT_BASE - 10,
    GAP = top > 0 ? Math.min(14, room / top) : 14,
    R0 = Math.min(6, Math.max(3.5, GAP / 2));
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const valueAt = (clientX: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = lo + (((clientX - r.left) / r.width) * W - L) * (span / (W - L - R));
    return transformed ? (v - b) / a : v;
  };
  const canDrag = a !== 0;
  const HIT = 21; // 押せる範囲（図の座標。実寸で約 44px。画面の原則 6）
  const posOf = (i: number) => ({ x: X(ys[i]!), y: DOT_BASE - level[i]! * GAP });
  /** 押した位置にいちばん近い点（HIT の中だけ）。同じ値の点は 14 ずつ積むので、点ごとの押せる範囲は重なる。
   *  重なった所で後に描いた点が受けると、押した点と違う点が動くので、近さで1つに決める（渡辺さんの確かめ 2026-12-04） */
  const nearest = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W,
      vy = ((clientY - r.top) / r.height) * H;
    let best = -1,
      bd = HIT * HIT;
    ys.forEach((_, i) => {
      const p = posOf(i);
      const d = (p.x - vx) ** 2 + (p.y - vy) ** 2;
      if (d <= bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  const ticks = niceTicks(lo, hi);
  const unit = set.unit ? `（${set.unit}）` : "";
  return (
    <figure className={s.chart} aria-label="データの点と箱ひげ図">
      <figcaption className={s.chartHead}>
        <b>
          {transformed ? "変換したデータ y＝ax＋b" : "データ"}
          {unit}
        </b>
        <span className={s.legend}>
          <span>
            <i className={s.keyDot} />
            値（{m.n} 個）
          </span>
          <span>
            <i className={s.keyMean} />
            平均 {fmt(m.mean, 2)}
          </span>
          <span>箱の中の線：中央値 {fmt(m.median, 2)}</span>
        </span>
      </figcaption>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className={s.svg}
        style={{ touchAction: "pan-y" }}
        role="img"
        aria-label={`データ ${ys.map((y) => num6(y)).join("、")}。平均 ${fmt(m.mean, 2)}、中央値 ${fmt(m.median, 2)}`}
        data-testid="ws-data-chart"
        onPointerDown={(e) => {
          if (!canDrag) return;
          const i = nearest(e.clientX, e.clientY);
          if (i < 0) return;
          haptic();
          drag.current = i;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          d.setDatum(drag.current, valueAt(e.clientX));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <line x1={L} x2={W - R} y1={DOT_BASE + 8} y2={DOT_BASE + 8} className={s.base} />
        {ticks.map((t) => (
          <text key={t} x={X(t)} y={H - 4} className={s.yTick} textAnchor="middle">
            {num6(t)}
          </text>
        ))}
        {/* 平均：点線と▲ */}
        <line
          x1={X(m.mean)}
          x2={X(m.mean)}
          y1={8}
          y2={DOT_BASE + 8}
          className={s.mean}
          data-testid="ws-data-mean"
          data-value={m.mean}
        />
        <path d={`M${X(m.mean)},${DOT_BASE + 10}l-5,8h10z`} className={s.dataMeanMark} aria-hidden="true" />
        {/* 箱ひげ図（四分位数は教材の決め方。2個以上のとき） */}
        {m.q1 !== undefined && m.q3 !== undefined && (
          <g data-testid="ws-data-box" data-q1={m.q1} data-q3={m.q3}>
            <line x1={X(m.min)} x2={X(m.q1)} y1={BOX_Y} y2={BOX_Y} className={s.base} />
            <line x1={X(m.q3)} x2={X(m.max)} y1={BOX_Y} y2={BOX_Y} className={s.base} />
            <rect x={X(m.q1)} y={BOX_Y - 8} width={Math.max(1, X(m.q3) - X(m.q1))} height={16} className={s.dataBox} />
            <line
              x1={X(m.median)}
              x2={X(m.median)}
              y1={BOX_Y - 8}
              y2={BOX_Y + 8}
              className={s.dataMedian}
              data-testid="ws-data-median"
              data-value={m.median}
            />
          </g>
        )}
        {/* 点が重なるほど詰めたときは、積み上げの上に個数を添える（重なった点の数を目で数えられないので。独立レビュー 2026-12-08 の A-02） */}
        {GAP < 2 * R0 &&
          [...stackOf].map(([v, n]) =>
            n > 1 ? (
              <text
                key={`n${v}`}
                x={X(v)}
                y={DOT_BASE - (n - 1) * GAP - R0 - 3}
                className={s.yTick}
                textAnchor="middle"
                data-testid="ws-data-stack-count"
              >
                ×{n}
              </text>
            ) : null,
          )}
        {ys.map((y, i) => {
          const cx = X(y),
            cy = DOT_BASE - level[i]! * GAP;
          return (
            <g
              key={i}
              data-testid={`ws-data-pt-${i}`}
              data-value={y}
              style={{ cursor: canDrag ? "ew-resize" : undefined }}
            >
              {/* 押せる範囲（見た目より広い。実寸で 44px ほど）は図の側で、押した位置にいちばん近い点に決める */}
              <circle cx={cx} cy={cy} r={HIT} fill="transparent" />
              <circle cx={cx} cy={cy} r={R0} className={s.dataDot} />
            </g>
          );
        })}
      </svg>
      <p className={s.chartNote} data-testid="ws-data-summary">
        平均 {fmt(m.mean, 3)}・中央値 {fmt(m.median, 3)}・データの分散 {fmt(m.v, 3)}
        {m.s2 !== undefined ? `・不偏分散 ${fmt(m.s2, 3)}` : ""}・範囲 {fmt(m.max - m.min, 3)}
        {m.q1 !== undefined && m.q3 !== undefined ? `・四分位範囲 ${fmt(m.q3 - m.q1, 3)}` : ""}
      </p>
      {canDrag ? (
        <p className={s.hint}>点を横に引くと、その値が変わる。値の札を押しても変えられる</p>
      ) : (
        <p className={s.hint}>a＝0 なので、すべての値が {fmt(b)} にそろう（点は引けない）</p>
      )}
    </figure>
  );
}

/** 目盛り：切りのよい刻みで4〜6本 */
function niceTicks(lo: number, hi: number): number[] {
  const span = hi - lo || 1;
  const raw = span / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((x) => span / x <= 6) ?? 10 * p;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Number(t.toPrecision(12)));
  return out;
}
