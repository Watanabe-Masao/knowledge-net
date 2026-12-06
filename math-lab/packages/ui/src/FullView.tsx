// 全面で開く（ラボを広く使う・別の画面に出さない）。押した所から少し拡大して現れ、← か Esc で元の画面に戻る。
// 左上は ←（ページを積む形で、どの全画面のページも戻るは ← 1つ。stats2-course の issue 599。前は ✕）。
// 新しいタブに出すと iPhone では戻り方が分からなくなるので、同じ画面の上に重ねる。動きを減らす設定では、その場で出る。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { reduced, tokenMs } from "./motion";
import s from "./FullView.module.css";

type Props = {
  title: ReactNode;
  label: string;
  onClose: () => void;
  children: ReactNode;
  aside?: ReactNode;
  /** ← で同じ面の前の段へ戻る（教科書の章 → 目次）。あれば閉じる動きを出さずにこれを呼ぶ。閉じる動きで後ろの画面が一瞬見えてから
   *  前の段が出ると、来た道が追えない（画面の原則 11。stats2-course の issue 721） */
  onBack?: () => void;
  /** 開く動きを出さない（寄り道から戻って同じ面を出し直すとき。開き直したように見せない。原則 11） */
  still?: boolean;
};

/** 重ねて開いた全面のページ（上が最後）。Esc で閉じるのはいちばん上の1枚だけ（教科書の上にラボを開いて Esc で、教科書まで閉じた。
 *  stats2-course の issue 717。2026-12-05） */
const open: object[] = [];

export function FullView({ title, label, onClose, children, aside, onBack, still }: Props) {
  const [closing, setClosing] = useState(false);
  const me = useRef({});
  useEffect(() => {
    open.push(me.current);
    return () => {
      open.splice(open.indexOf(me.current), 1);
    };
  }, []);
  const close = () => {
    if (closing) return;
    if (onBack) {
      onBack();
      return;
    }
    if (reduced()) {
      onClose();
      return;
    }
    setClosing(true);
    // 閉じたあとも同じ面が残る（教科書の章の ← は、履歴を戻って目次に替わる）ときは、消えかけの形を戻す。
    // 戻さないと、透明の面が画面を覆って何も押せなくなった（stats2-course の issue 721。渡辺さん 2026-12-05「戻ると画面が固まります」）
    setTimeout(
      () => {
        onClose();
        setClosing(false);
      },
      tokenMs("--dur", 200),
    );
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open[open.length - 1] === me.current) close();
    };
    addEventListener("keydown", k);
    const html = document.documentElement,
      before = html.style.overflow;
    html.style.overflow = "hidden"; // 後ろの画面は動かさない
    return () => {
      removeEventListener("keydown", k);
      html.style.overflow = before;
    };
  });
  return createPortal(
    <div
      className={`${s.root}${still ? ` ${s.still}` : ""}${closing ? ` ${s.closing}` : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="fullview"
    >
      <header className={s.bar}>
        <button type="button" className={s.close} onClick={close} aria-label="戻る">
          ←
        </button>
        <div className={s.title}>{title}</div>
        <div className={s.aside}>{aside}</div>
      </header>
      <div className={s.body}>{children}</div>
    </div>,
    document.body,
  );
}
