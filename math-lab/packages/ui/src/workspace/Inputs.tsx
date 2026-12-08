// 6 入力：パターン1＝実験室と同じ帯（値の出た札を押すと、その1本のつまみが札の上に出る。#188 07b）／パターン2＝値の表の行（重みの −／＋）。
// Workspace.tsx から分けた（stats2-course #212）
import { haptic } from "../motion";
import { Field } from "../QuestionParts";
import { Segmented } from "../Segmented";
import { fmt, num6 } from "./shared";
import type { WsCtx } from "./ctx";
import s from "../Workspace.module.css";

/** 帯のつまみ：開いたら、別の札を押すか、同じ札をもう一度押すか、Esc で閉じるまで残す（触らないまま時間でたたまない。
 *  画面の原則 1。渡辺さんの確かめ 2026-12-04：札を押して、どの値を動かすか読んでいる間に消える）。
 *  実験室の下の帯（QuestionParts の Dock）と同じ手触り。作業台は画面の中の欄なので、固定の帯にはしない */
function escClose(close: () => void) {
  return {
    onKeyDown: (e: { key: string }) => {
      if (e.key === "Escape") close();
    },
  };
}

export function Inputs({ w }: { w: WsCtx }) {
  const {
    st: { values, weights, notice, band, bandOpen, a, b },
    patch,
    model,
    vary,
    over,
    symOf,
    set,
    table,
    transformed,
    totalW,
    setWeight,
    curve,
  } = w;
  // パターン3：境目の記号は、今の向きで動かせる端だけを札にする（以下は右端だけ、以上は左端だけ）
  const boundKeys = curve && model.kind === "curve" ? curve.active.map((k) => (k === "lo" ? model.lo : model.hi)) : [];
  // 札を押すとその記号のつまみを出す。同じ札をもう一度押すと閉じ、別の札なら切り替える（時間ではたたまない）
  const setBand = (k: string) => patch(bandOpen && band === k ? { bandOpen: false } : { band: k, bandOpen: true });
  const keys0 = [...vary, ...(curve ? boundKeys : [over])].filter((k) => symOf(k));
  const cur0 = keys0.includes(band) ? band : (keys0[keys0.length - 1] ?? over);
  const hold = escClose(() => patch({ bandOpen: false }));
  return (
    <>
      {curve && (
        <Segmented
          label="区間の向き"
          value={curve.dir}
          onChange={(v) => v && curve.setDir(v as typeof curve.dir)}
          items={[
            { value: "le", label: "以下" },
            { value: "ge", label: "以上" },
            { value: "between", label: "間" },
            { value: "out", label: "外側" },
          ]}
        />
      )}
      {(model.kind === "formula" || model.kind === "curve") &&
        (() => {
          const keys = keys0;
          const cur = cur0;
          const sym = symOf(cur)!,
            r = w.rangeOf(cur, values);
          // 値はふだん札だけに出す（意味の行・つまみ・札の3か所に同じ値を出さない。UI レビュー「操作と入力」）
          return (
            <div className={s.band} data-testid="ws-band" data-open={bandOpen || undefined} {...hold}>
              {bandOpen && (
                <Field
                  id={`ws-slider-${cur}`}
                  label={`${sym.symbol}　${sym.meaning.split("（")[0]}`}
                  value={values[cur]!}
                  min={w.lowestOf(cur, values)}
                  max={r.max}
                  step={r.step}
                  show={(v) => fmt(v, 2)}
                  onChange={(v) => set(cur, v)}
                />
              )}
              <div className={s.bandChips} role="group" aria-label="動かす記号">
                {keys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={s.bandChip}
                    aria-pressed={bandOpen && k === cur}
                    onClick={() => {
                      haptic();
                      setBand(k);
                    }}
                    data-testid={`ws-chip-${k}`}
                  >
                    <i>{symOf(k)!.symbol}</i> {fmt(values[k], 2)}
                  </button>
                ))}
              </div>
              {notice && (
                <p className={s.notice} role="status" data-testid="ws-notice">
                  {notice}
                </p>
              )}
            </div>
          );
        })()}
      {model.kind === "data" && w.data && <DataBand w={w} />}
      {model.kind === "table" && table && (
        <div className={s.rows} role="group" aria-label="値ごとの重み" data-testid="ws-rows">
          <div className={s.rowHead}>
            <span>{transformed ? "y＝ax＋b" : "値 x"}</span>
            <span>重み</span>
            <span>確率</span>
          </div>
          {table.values.map((x, i) => {
            const y = a * x + b,
              p = totalW > 0 ? weights[i]! / totalW : 0;
            return (
              <div key={i} className={s.row}>
                <span className={s.rowVal}>
                  {transformed ? num6(y) : (table.labels?.[i] ?? num6(x))}
                  {table.unit && !(table.labels && !transformed) ? <small>{table.unit}</small> : null}
                </span>
                <span className={s.stepper}>
                  <button
                    type="button"
                    className={s.step}
                    onClick={() => {
                      haptic();
                      setWeight(i, weights[i]! - 1);
                    }}
                    aria-label={`${table.labels?.[i] ?? num6(x)} の重みを減らす`}
                    data-testid={`ws-minus-${i}`}
                  >
                    −
                  </button>
                  <b data-testid={`ws-weight-${i}`}>{weights[i]}</b>
                  <button
                    type="button"
                    className={s.step}
                    onClick={() => {
                      haptic();
                      setWeight(i, weights[i]! + 1);
                    }}
                    aria-label={`${table.labels?.[i] ?? num6(x)} の重みを増やす`}
                    data-testid={`ws-plus-${i}`}
                  >
                    ＋
                  </button>
                </span>
                <span className={s.rowProb} data-testid={`ws-prob-${i}`} data-value={p}>
                  {num6(p)}
                </span>
              </div>
            );
          })}
          <p className={s.hint} role="status">
            {notice || `重みの合計 ${num6(totalW)}・確率は重み÷合計（合計1）。棒を上下に引いても変えられる`}
          </p>
        </div>
      )}
    </>
  );
}

/** パターン4の入力（stats2-course の issue 673）：値の札 x₁…xₙ。札を押すと、その値のつまみが出て、別の札・同じ札・Esc で閉じるまで残る（パターン1 の帯と同じ手触り）。
 *  値を足す・選んだ値を消す（式の n の下限より少なくはできない） */
function DataBand({ w }: { w: WsCtx }) {
  const d = w.data!;
  const {
    st: { band, bandOpen, notice },
    patch,
  } = w;
  const i = band.startsWith("d") ? Number(band.slice(1)) : -1;
  const cur = i >= 0 && i < d.xs.length ? i : -1;
  const hold = escClose(() => patch({ bandOpen: false }));
  const sub = (k: number) => String(k).replace(/\d/g, (c) => "₀₁₂₃₄₅₆₇₈₉"[Number(c)]!);
  return (
    <div className={s.band} data-testid="ws-band" data-open={bandOpen || undefined} {...hold}>
      {bandOpen && cur >= 0 && (
        <Field
          id={`ws-slider-d${cur}`}
          label={`x${sub(cur + 1)}　${cur + 1} 番目の値`}
          value={d.xs[cur]!}
          min={d.set.lo}
          max={d.set.hi}
          step={d.set.step ?? 1}
          show={(v) => fmt(v, 2)}
          onChange={(v) => d.setDatum(cur, v)}
        />
      )}
      <div className={`${s.bandChips} ${s.bandChipsData}`} role="group" aria-label="データの値">
        {d.xs.map((x, k) => (
          <button
            key={k}
            type="button"
            className={s.bandChip}
            aria-pressed={bandOpen && k === cur}
            onClick={() => {
              haptic();
              patch(bandOpen && k === cur ? { bandOpen: false } : { band: `d${k}`, bandOpen: true });
            }}
            data-testid={`ws-chip-d${k}`}
          >
            <i>x{sub(k + 1)}</i> {fmt(x, 2)}
          </button>
        ))}
      </div>
      <div className={s.dataEdit}>
        <button
          type="button"
          className={s.tool}
          onClick={d.add}
          disabled={d.xs.length >= d.maxN}
          data-testid="ws-data-add"
        >
          値を足す
        </button>
        <button
          type="button"
          className={s.tool}
          onClick={() => d.remove(cur >= 0 ? cur : d.xs.length - 1)}
          disabled={d.xs.length <= d.minN}
          data-testid="ws-data-remove"
        >
          {cur >= 0 ? `x${sub(cur + 1)} を消す` : "最後の値を消す"}
        </button>
      </div>
      {notice && (
        <p className={s.notice} role="status" data-testid="ws-notice">
          {notice}
        </p>
      )}
    </div>
  );
}
