// 押すと大きく見られる図（教科書の図・関係と概念の図で同じ部品）。
// 図はボタンの中に入れず、透明なボタンを図の上に重ねる：ボタンの中身は読み上げに独立して渡らないので、中に入れると、図の中の数まで
// 言う代わりの文（alt）が、拡大するまで読まれなかった（stats2-course の issue 507 のコメント 8053760019 の 4。2026-12-25）。
import { useRef, useState } from "react";
import { FigImage } from "./FigImage";
import { Lightbox } from "./Lightbox";
import s from "./ZoomImage.module.css";

type Props = {
  src: string;
  /** 端末がダークのときの図（FigImage） */ srcDark?: string;
  /** 読み上げの代わりの文（図の中の数まで） */ alt: string;
  /** 図の短い説明。拡大の面の名前にもする */ caption?: string;
  /** 大きさが分かる図は、届く前から場所をとる（遅れて届く図で本文をずらさない。stats2-course の issue 723・724） */
  w?: number;
  h?: number;
};

export function ZoomImage({ src, srcDark, alt, caption, w, h }: Props) {
  const [zoom, setZoom] = useState<DOMRect | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className={s.frame}>
      <FigImage
        ref={img}
        src={src}
        srcDark={srcDark}
        alt={alt}
        width={w}
        height={h}
        style={w && h ? { aspectRatio: `${w} / ${h}` } : undefined}
      />
      <button
        ref={btn}
        type="button"
        className={s.zoom}
        aria-label="図を大きく見る"
        onClick={() => setZoom(img.current!.getBoundingClientRect())}
      />
      {zoom && (
        <Lightbox
          src={src}
          srcDark={srcDark}
          alt={alt}
          label={caption}
          caption={caption}
          href={src}
          from={zoom}
          opener={btn.current}
          onClose={() => setZoom(null)}
        />
      )}
    </div>
  );
}
