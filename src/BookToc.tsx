// 節の目次（横から開く試作。stats2-course の issue 721 の QD-04。外部レビュー v0.4 の UX-02：読書面の一部を残して目次を開く）。
// 今の画面（章の頭の節の一覧まで送る・← で章の一覧へ戻る）と iPhone で比べ、自然でなければ採らない。
// - 今の節が見える所から開く。目次は独立に送り、後ろの本文は動かさない（本文は描き直さない）
// - 選ばずに閉じる（背景を押す・× ・Esc・ブラウザの戻る）と、本文はそのまま。節を選べばその節へ（明示の節移動）
// - 開閉の動きは位置のつながりのためだけ（左の縁から出入りする。動きを減らす設定では止める。画面の原則 10・16）
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { BookChapter } from "./data";
import { useLayerHistory } from "./useLayerHistory";
import st from "./BookToc.module.css";

type Props = {
  ch: BookChapter;
  /** 章の名前（「第8章 代表値」） */
  name: string;
  active: string | null;
  open: boolean;
  /** 閉じる（選んだ節があればその id。選ばずに閉じたら null） */
  onClose: (to: string | null) => void;
  /** 章の一覧へ */
  onChapters: () => void;
};

const CHAPTERS = "\u0000chapters";

export default function BookToc({ ch, name, active, open, onClose, onChapters }: Props) {
  const picked = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // ブラウザの戻るでも目次だけを閉じる（いま開いたものだけを閉じる。issue 721）
  // 目次の層を外してから次へ進む（層の履歴を戻すのと章の一覧へ戻るのを、続けて2回戻さない）
  const dismiss = useLayerHistory(open, () => {
    const to = picked.current;
    picked.current = null;
    if (to === CHAPTERS) {
      onClose(null);
      onChapters();
    } else onClose(to);
  });
  // 今の節が見える所から開き、そこに焦点を置く
  useLayoutEffect(() => {
    if (!open) return;
    const cur = list.current?.querySelector<HTMLElement>("[aria-current=true]") ?? list.current?.querySelector("a");
    const box = list.current;
    if (cur && box)
      // 目次の中だけを送る（scrollIntoView はページ全体も送る。issue 721 の iOS の固まり）
      box.scrollTop +=
        cur.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + cur.clientHeight / 2;
    (cur as HTMLElement | null)?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        dismiss();
      }
    };
    addEventListener("keydown", k, true); // 教科書の面の Esc より先に（目次だけを閉じる）
    return () => removeEventListener("keydown", k, true);
  }, [open, dismiss]);
  // 左へ払うと閉じる（開いた目次の中の操作。縁の横払い＝戻るとはぶつからない）。縦の動きが大きいときは目次を送る操作
  const swipe = useRef<{ x: number; y: number } | null>(null);
  if (!open) return null;
  // 本文の面（FullView の送る面）の外へ出す。中に置くと、目次や背景をなぞった指が後ろの本文を送った（渡辺さん 2026-12-06 の録画）
  return createPortal(
    <div
      className={st.wrap}
      data-testid="book-toc-panel"
      onTouchStart={(e) => (swipe.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY })}
      onTouchEnd={(e) => {
        const s = swipe.current;
        swipe.current = null;
        if (!s) return;
        const dx = e.changedTouches[0]!.clientX - s.x,
          dy = e.changedTouches[0]!.clientY - s.y;
        if (dx < -50 && Math.abs(dx) > Math.abs(dy) * 1.5) dismiss();
      }}
    >
      <button type="button" className={st.scrim} aria-label="目次を閉じる" onClick={dismiss} tabIndex={-1} />
      <nav className={st.panel} aria-label="この章の節">
        <div className={st.head}>
          <span className={st.chTitle}>{name}</span>
          <button type="button" className={st.x} aria-label="目次を閉じる" onClick={dismiss}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
            </svg>
          </button>
        </div>
        <div className={st.list} ref={list}>
          {(ch.sections ?? []).map((s) => (
            <a
              key={s.id}
              href={`#book-${s.id}`}
              className={st.item}
              aria-current={s.id === active ? "true" : undefined}
              data-testid={`book-toc-${s.id}`}
              onClick={(e) => {
                e.preventDefault();
                picked.current = s.id;
                dismiss();
              }}
            >
              <span className={st.no}>{s.no}</span>
              <span>{s.title}</span>
              {s.id === active && <span className={st.here}>いま</span>}
            </a>
          ))}
          <button
            type="button"
            className={st.chapters}
            onClick={() => {
              picked.current = CHAPTERS;
              dismiss();
            }}
            data-testid="book-toc-chapters"
          >
            章の一覧へ
          </button>
        </div>
      </nav>
    </div>,
    document.body,
  );
}
