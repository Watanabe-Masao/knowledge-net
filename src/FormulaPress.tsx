// 式の長押し（stats2-course の issue 724）：「TeX をコピー」「画像で保存」の小さいカード。語の長押しと同じ部品（useHold・Peek。画面の原則 10）。
// 押しても何も起きない（式は押す物ではない。原則 12）。画像は、カードを開いたときに作り始める（iPhone の共有は押した直後でないと開けないので、押す前に用意する）。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Peek, useHold } from "./TermWord";
import { saveImage, texToPng } from "./formulaImage";
import st from "./TermWord.module.css";

export default function FormulaPress({
  tex,
  inline = false,
  children,
}: {
  tex: string;
  /** 文の中の式（$…$）。行を分けずに包む（渡辺さん 2026-12-07：本文の中の式も。知識ネットワークの式は今はしない） */
  inline?: boolean;
  children: ReactNode;
}) {
  const el = useRef<HTMLElement>(null);
  const Tag = inline ? "span" : "div";
  const [at, setAt] = useState<DOMRect | null>(null);
  const hold = useHold(() => setAt(el.current!.getBoundingClientRect()));
  return (
    <>
      <Tag
        ref={el as never}
        className={inline ? st.pressInline : st.press}
        data-testid={inline ? "formula-inline" : "formula"}
        {...hold.handlers}
      >
        {children}
      </Tag>
      {at && (
        <Peek testid="peek-formula" label="式" at={at} anchor={el.current!} onClose={() => setAt(null)}>
          <FormulaMenu tex={tex} onDone={() => setAt(null)} />
        </Peek>
      )}
    </>
  );
}

function FormulaMenu({ tex, onDone }: { tex: string; onDone: () => void }) {
  const [png, setPng] = useState<Blob | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    texToPng(tex).then(
      (b) => live && setPng(b),
      () => live && setMsg("画像にできなかった。TeX をコピーして使える"),
    );
    return () => {
      live = false;
    };
  }, [tex]);
  return (
    <div className={st.peekBody}>
      <button
        type="button"
        className={st.unit}
        data-testid="formula-copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(tex);
            setMsg("TeX をコピーした");
            setTimeout(onDone, 900);
          } catch {
            setMsg("コピーできなかった");
          }
        }}
      >
        TeX をコピー
      </button>
      <button
        type="button"
        className={st.unit}
        data-testid="formula-save"
        disabled={!png}
        onClick={async () => {
          if (!png) return;
          try {
            await saveImage(png, "式.png");
            onDone();
          } catch {
            /* 共有の画面を閉じただけ */
          }
        }}
      >
        {png ? "画像で保存" : "画像を用意しています…"}
      </button>
      {msg && (
        <span className={st.short} role="status">
          {msg}
        </span>
      )}
    </div>
  );
}
