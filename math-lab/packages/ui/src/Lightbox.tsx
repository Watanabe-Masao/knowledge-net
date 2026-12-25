// 図を大きく見る（拡大）：押した小さな図の位置から、画面いっぱいへ広がる。どこを押しても元の位置へ縮んで閉じる。
// 動きを減らす設定では、広がらずにその場で出る・消える。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEscapeLayer, useLayerHistory } from "./layers";
import { createPortal } from "react-dom";
import { reduced, tokenMs } from "./motion";
import { FigImage } from "./FigImage";
import s from "./Lightbox.module.css";

type Props = {
  src: string;
  /** 端末がダークのときの図（FigImage） */ srcDark?: string;
  alt: string;
  /** 拡大の面の名前（短い説明）。省くと alt。alt と同じ長い文を面の名前にすると、読み上げで2度読まれる */
  label?: string;
  /** 開いたボタン。閉じたら焦点を戻す */
  opener?: HTMLElement | null;
  caption?: string;
  href?: string;
  from?: DOMRect | null;
  onClose: () => void;
  /** URL がこの面を持つ。省くと、開いている間は履歴を1つ積み、ブラウザの戻るでもこの面だけを閉じる（issue 868 の S2-05） */
  routed?: boolean;
};

export function Lightbox({ src, srcDark, alt, label, opener, caption, href, from, onClose, routed }: Props) {
  const layer = useLayerHistory(!routed, onClose);
  const done = routed ? onClose : layer;
  const img = useRef<HTMLImageElement>(null);
  const x = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  // 開く：最後の位置（中央）から、押した図の位置へ戻した形を最初の枠にして広げる（FLIP）
  const flip = (el: HTMLElement, reverse: boolean) => {
    if (!from || reduced() || !el.animate) return null;
    const to = el.getBoundingClientRect();
    const k = from.width / Math.max(1, to.width);
    const start = `translate(${from.left - to.left + (from.width - to.width) / 2}px, ${from.top - to.top + (from.height - to.height) / 2}px) scale(${k})`;
    const frames = [{ transform: start }, { transform: "none" }];
    return el.animate(reverse ? frames.reverse() : frames, {
      duration: tokenMs("--dur-sheet", 320),
      easing: "cubic-bezier(.32,.72,0,1)",
      fill: "forwards",
    });
  };
  useLayoutEffect(() => {
    if (img.current) flip(img.current, false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 開いたら焦点を面の中（閉じる）へ、閉じたら開いたボタンへ。ページは送らない（preventScroll。読んでいた所を動かさない）
  useEffect(() => {
    x.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    if (closing) return;
    setClosing(true);
    const a = img.current && flip(img.current, true);
    if (a) a.finished.then(done, done);
    else done();
  };
  useEscapeLayer(() => close()); // Esc はいちばん上の面だけ（layers.ts。下の面まで閉じない）
  return createPortal(
    // シートの中（transform のある面）からでも画面全体に出す
    <div
      className={`${s.root}${closing ? ` ${s.closing}` : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={label ?? alt}
      onClick={close}
      data-testid="lightbox"
    >
      <figure className={s.fig}>
        <FigImage ref={img} src={src} srcDark={srcDark} alt={alt} className={s.img} />
        {(caption || href) && (
          <figcaption className={s.cap} onClick={(e) => e.stopPropagation()}>
            {caption}
            {href && (
              <a href={href} target="_blank" rel="noreferrer" className={s.link}>
                別の画面で開く ↗
              </a>
            )}
          </figcaption>
        )}
      </figure>
      <button
        ref={x}
        type="button"
        className={s.close}
        onClick={(e) => {
          e.stopPropagation();
          close();
        }}
        aria-label="閉じる"
      >
        ✕
      </button>
    </div>,
    document.body,
  );
}
