// 体験ノート（ハンズオン）の枠（stats2-course の issue 1085。渡辺さん 2026-12-30）：（予想する →）動かす → つまり。予想は、気づきを助ける場面だけに置く。
// どの場面でも同じ並び・同じ手触り。場面の部品（図・つまみ・数）だけが替わる。教科書と概念のページの両方から、この部品1つを開く（画面の原則 4）
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "../Button";
import { haptic, reduced } from "../motion";
import { subText } from "../subText";
import s from "./Hands.module.css";
import { choose, fill, nowAt, pass, settle, start, veiled, type Progress } from "./logic";
import { SCENES } from "./scenes";
import type { HandsData, Knob, State } from "./types";

/** 離れて戻ったとき、離れたときのまま（画面の原則 3）。開いているページの間だけ覚え、どこにも送らない・残さない */
const kept = new Map<string, { state: State; p: Progress }>();

const bold = (t: string): ReactNode[] =>
  t.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : <span key={i}>{x}</span>));

export function Hands({ data, children }: { data: HandsData; children?: ReactNode }) {
  const scene = SCENES[data.scene]!;
  const set = data.set as never;
  const first = useMemo(() => scene.init(set), [scene, set]);
  const [{ state, p }, setAll] = useState(() => kept.get(data.id) ?? { state: first, p: start(data, first) });
  const put = (next: { state: State; p: Progress }) => {
    kept.set(data.id, next);
    setAll(next);
  };
  const vals = scene.values(set, state, first, p.tried);
  const now = nowAt(p);
  const veil = !!data.wait && p.pick === null;
  const n = data.steps.length;
  const done = now === n + 1;
  const end = useRef<HTMLElement>(null);
  const live = useRef(state);
  live.current = state;
  /** 最後に判定した所（離す・フォーカスが外れるが続けて来ても、1回だけ判定する） */
  const judged = useRef(state);

  const turn = (k: string, v: number | string): State => scene.fix?.(set, state, k, v) ?? { ...state, [k]: v };
  const move = (k: string, v: number | string) => {
    const next = turn(k, v);
    live.current = next;
    put({ state: next, p: { ...p, tried: pass(p.tried, next) } });
  };
  /** 指を離した所で見る（引いている途中に通った値では、手順を済みにしない） */
  const judge = (st: State = live.current) => {
    if (st === judged.current) return;
    judged.current = st;
    const q = settle(data, p, st, scene.values(set, st, first, pass(p.tried, st)));
    if (nowAt(q) !== now) haptic();
    put({ state: st, p: q });
  };
  const press = (k: string, v: number | string) => {
    haptic();
    judge(turn(k, v));
  };

  const decide = () => {
    haptic();
    put({ state, p: settle(data, p, state, vals, true) });
  };

  const text = (i: number) => (i === 0 ? (data.ask ?? "") : data.steps[i - 1]!.do);
  /** 予想を置かない体験では、手順を1番から数える */
  const from = data.ask ? 0 : 1;
  const no = (i: number) => i + 1 - from;
  return (
    <div className={s.hands} data-testid="hands" data-now={now}>
      <p className={s.task}>{subText(data.task)}</p>
      <figure className={s.fig}>
        <scene.View set={set} state={state} first={first} tried={p.tried} veil={veil} />
      </figure>
      <p className={s.read} data-testid="hands-read">
        {fill(data.read, veil ? veiled(vals) : vals)
          .split("\n")
          .map((l, i) => (
            <span key={i}>{bold(l)}</span>
          ))}
      </p>
      {/* 今の手順。全部を同じ所に重ねて置き、いちばん高い手順の分の場所をとる（替わっても、下のつまみが動かない） */}
      <div className={s.now} aria-live="polite" data-testid="hands-now">
        {Array.from({ length: n + 2 - from }, (_, j) => j + from).map((i) => (
          <div key={i} className={s.nowItem} data-on={i === now || undefined} aria-hidden={i !== now}>
            {i <= n ? (
              <>
                <span className={s.no}>{no(i)}</span>
                <div>
                  {i === 0 && <span className={s.kind}>予想する</span>}
                  <span>{subText(text(i))}</span>
                  {i === 0 && (
                    <div className={s.options}>
                      {data.options?.map((o) => (
                        <button
                          key={o}
                          type="button"
                          tabIndex={now === 0 ? 0 : -1}
                          onClick={() => {
                            haptic();
                            put({ state, p: choose(data, p, o) });
                          }}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  )}
                  {i > 0 && data.steps[i - 1]!.decide && (
                    <div className={s.options}>
                      <button type="button" tabIndex={i === now ? 0 : -1} onClick={decide}>
                        {data.steps[i - 1]!.decide}
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Button
                variant="primary"
                tabIndex={done ? 0 : -1}
                onClick={() => end.current?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" })}
              >
                つまりを読む
              </Button>
            )}
          </div>
        ))}
      </div>
      <div className={s.knobs} data-testid="hands-knobs">
        {scene.knobs(set).map((k) => (
          <KnobRow key={k.key} k={k} v={state[k.key]!} onMove={move} onJudge={() => judge()} onPress={press} />
        ))}
      </div>
      <ol className={s.list} data-testid="hands-list">
        {Array.from({ length: n + 1 - from }, (_, j) => j + from).map((i) => {
          const rec = i === 0 ? p.pick : p.recs[i - 1];
          return (
            <li key={i} aria-current={i === now ? "step" : undefined} data-done={rec ? "" : undefined}>
              <span className={s.no}>{rec ? "✓" : no(i)}</span>
              <span>{subText(text(i))}</span>
              {rec && <b>{i === 0 ? `${p.late ? "動かしてから選んだ" : "予想"}：${rec}` : rec}</b>}
              {i === 0 && rec === "" && <span className={s.skip}>予想せずに動かした</span>}
            </li>
          );
        })}
      </ol>
      <section ref={end} className={s.gist} data-on={done || undefined} data-testid="hands-gist">
        <b className={s.gistHead}>つまり</b>
        {done ? (
          <>
            {data.answer && (
              <p className={s.answer}>
                {p.pick && !p.late ? `予想は「${p.pick}」。` : ""}
                {subText(data.answer)}
              </p>
            )}
            <p>{subText(data.gist)}</p>
          </>
        ) : (
          <p className={s.skip}>手順が済むと、ここに分かったことが出る。</p>
        )}
      </section>
      {/* 手順が済んだこと（操作）と、説明できること（理解）は別。別のデータで自分の言葉にしてから、答えの例と比べる。判定も記録もしない */}
      {done && (
        <section className={s.check} data-testid="hands-check">
          <b>説明できるか、別のデータで確かめる</b>
          <p>{subText(data.check.ask)}</p>
          <details>
            <summary>自分の言葉で答えてから、答えの例を開く</summary>
            <p>{subText(data.check.answer)}</p>
          </details>
        </section>
      )}
      {children}
      {(!!p.pick || p.tried.length > 1) && (
        <Button
          variant="quiet"
          onClick={() => {
            put({ state: first, p: start(data, first) });
            end.current?.closest("[data-testid=hands]")?.scrollIntoView({ block: "start" });
          }}
        >
          はじめからやり直す
        </Button>
      )}
    </div>
  );
}

function KnobRow({
  k,
  v,
  onMove,
  onJudge,
  onPress,
}: {
  k: Knob;
  v: number | string;
  onMove: (key: string, v: number | string) => void;
  onJudge: () => void;
  onPress: (key: string, v: number | string) => void;
}) {
  if (k.kind === "choice")
    return (
      <div className={s.knob} role="group" aria-label={k.label}>
        <span className={s.knobName}>{k.label}</span>
        <div className={s.options}>
          {k.options.map((o) => (
            <button key={o} type="button" aria-pressed={o === v} onClick={() => o !== v && onPress(k.key, o)}>
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  const x = Number(v);
  const snap = (a: number) => Number(Math.min(k.max, Math.max(k.min, a)).toFixed(6));
  return (
    <div className={s.knob}>
      <span className={s.knobName}>
        {k.label} <b>{k.show(x)}</b>
      </span>
      <div className={s.slide}>
        <button
          type="button"
          aria-label={`${k.label}を下げる`}
          disabled={x <= k.min}
          onClick={() => onPress(k.key, snap(x - k.step))}
        >
          −
        </button>
        <input
          type="range"
          min={k.min}
          max={k.max}
          step={k.step}
          value={x}
          aria-label={k.label}
          onChange={(e) => onMove(k.key, Number(e.target.value))}
          onPointerUp={onJudge}
          onPointerCancel={onJudge}
          onKeyUp={onJudge}
          onBlur={onJudge}
        />
        <button
          type="button"
          aria-label={`${k.label}を上げる`}
          disabled={x >= k.max}
          onClick={() => onPress(k.key, snap(x + k.step))}
        >
          ＋
        </button>
      </div>
    </div>
  );
}
