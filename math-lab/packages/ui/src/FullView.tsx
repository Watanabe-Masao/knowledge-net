// 全面で開く（ラボを広く使う・別の画面に出さない）。押した所から少し拡大して現れ、← か Esc で元の画面に戻る。
// 左上は ←（ページを積む形で、どの全画面のページも戻るは ← 1つ。stats2-course の issue 599。前は ✕）。
// 新しいタブに出すと iPhone では戻り方が分からなくなるので、同じ画面の上に重ねる。動きを減らす設定では、その場で出る。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useEscapeLayer, useLayerHistory } from "./layers";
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
  /** 下の帯（学ぶ操作。画面の原則 17）。本文の下に並べ、本文には重ねない（原則 20） */
  footer?: ReactNode;
  /** URL がこの面を持つ（教科書の章・単元のページなど、開閉を URL の履歴で行う面）。省くと、開いている間は履歴を1つ積み、
   *  ← でもブラウザの戻るでも、この面だけを閉じる（useLayerHistory。開く側ごとに書くと書き忘れた。stats2-course の issue 868 の S2-05） */
  routed?: boolean;
};

export function FullView({ title, label, onClose, children, aside, onBack, still, footer, routed }: Props) {
  const [closing, setClosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const layer = useLayerHistory(!routed, onClose);
  const done = routed ? onClose : layer;
  // 開いている間は、body の中のほかの面（後ろの画面・先に開いた面）を inert にする。キーボードの焦点・読み上げ・押す所から外す。
  // aria-modal だけでは焦点は外れず、教科書の第1章で最初の答えまで Tab が後ろの路線図を 255 回回った（画面の原則 20。
  // stats2-course の issue 839）。閉じると元の状態に戻す（面を重ねたとき、前の面が自分で付けた inert を消さない）。
  // 描く前（useLayoutEffect）に付ける：描いたあとの効果では、面が入ってから inert になるまでに1〜2枚描かれ、その間の Tab が後ろの
  // 検索の欄に入った（独立審査 2026-12-14 の S2-02。chromium で 40 回に1回、試験が落ちた）
  useLayoutEffect(() => {
    const me = root.current;
    if (!me) return;
    const others = [...document.body.children].filter(
      (e): e is HTMLElement => e !== me && e instanceof HTMLElement && !e.inert,
    );
    for (const e of others) e.inert = true;
    return () => {
      for (const e of others) e.inert = false;
    };
  }, []);
  useEscapeLayer(() => close()); // Esc はいちばん上の面だけ（layers.ts）
  const close = () => {
    if (closing) return;
    if (onBack) {
      onBack();
      return;
    }
    if (reduced()) {
      done();
      return;
    }
    setClosing(true);
    // 閉じたあとも同じ面が残る（教科書の章の ← は、履歴を戻って目次に替わる）ときは、消えかけの形を戻す。
    // 戻さないと、透明の面が画面を覆って何も押せなくなった（stats2-course の issue 721。渡辺さん 2026-12-05「戻ると画面が固まります」）
    setTimeout(
      () => {
        done();
        setClosing(false);
      },
      tokenMs("--dur", 200),
    );
  };
  useEffect(() => {
    const html = document.documentElement,
      before = html.style.overflow;
    html.style.overflow = "hidden"; // 後ろの画面は動かさない
    return () => {
      html.style.overflow = before;
    };
  });
  return createPortal(
    <div
      ref={root}
      className={`${s.root}${still ? ` ${s.still}` : ""}${closing ? ` ${s.closing}` : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="fullview"
    >
      <header className={s.bar} data-bar>
        <button type="button" className={s.close} onClick={close} aria-label="戻る">
          ←
        </button>
        <div className={s.title}>{title}</div>
        <div className={s.aside}>{aside}</div>
      </header>
      <div className={s.body}>{children}</div>
      {footer && (
        <footer className={s.foot} data-bar data-testid="fullview-foot">
          {footer}
        </footer>
      )}
    </div>,
    document.body,
  );
}
