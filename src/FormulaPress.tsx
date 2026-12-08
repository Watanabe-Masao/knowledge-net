// 式の「TeX をコピー」「画像で保存」の小さいカード（stats2-course の issue 724）。長押しは画面の一番外側の見張り（FormulaHold。issue 751）が
// どの画面の式でも受け、ここは本の式のキーボードの入口（Enter・Space）・節の文中の式の入口・カードの中身（FormulaMenu）を持つ。
// 押しても何も起きない（式は押す物ではない。原則 12）。画像は、カードを開いたときに作り始める（iPhone の共有は押した直後でないと開けないので、押す前に用意する）。
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Peek } from "./TermWord";
import { ImportFailed, saveImage, texToPng } from "./formulaImage";
import st from "./TermWord.module.css";

/** 保存する画像の名前の手掛かり（章名_節番号。式の番号は節の中で出てきた順）。ないときは「式.png」 */
export const FormulaName = createContext<{ base: string; n: { count: number } } | null>(null);
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 40);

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
  const ctx = useContext(FormulaName);
  const [file] = useState(() => (ctx ? `${safeName(ctx.base)}_式${++ctx.n.count}.png` : "式.png"));
  // キーボードで開いたときは、閉じたら式へ焦点を戻す（レビュー v0.5 の V05-09）
  const byKey = useRef(false);
  const close = () => {
    setAt(null);
    if (byKey.current) el.current?.focus({ preventScroll: true });
    byKey.current = false;
  };
  return (
    <>
      <Tag
        ref={el as never}
        className={inline ? st.pressInline : st.press}
        data-testid={inline ? "formula-inline" : "formula"}
        // 別行の式はキーボードからも同じ操作へ（Enter・Space で開く）。文の中の式は1つずつ Tab の止まり所にせず、
        // 節の終わりの入口（SectionFormulas）から同じ操作へ（決定は docs/decisions.md）
        {...(inline
          ? {}
          : {
              tabIndex: 0,
              "aria-haspopup": "dialog" as const,
              "aria-label": "式（Enter で TeX のコピー・画像の保存）",
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                byKey.current = true;
                setAt(el.current!.getBoundingClientRect());
              },
            })}
        // 長押しは画面の一番外側の見張り（FormulaHold）が受ける。ここはキーボードの入口と、保存する名前（data-formula-file）だけ
        data-formula-file={file}
      >
        {children}
      </Tag>
      {at && (
        <Peek testid="peek-formula" label="式" at={at} anchor={el.current!} onClose={close}>
          <FormulaMenu tex={tex} file={file} focus={byKey.current} onDone={close} />
        </Peek>
      )}
    </>
  );
}

export function FormulaMenu({
  tex,
  file,
  focus,
  onDone,
}: {
  tex: string;
  file: string;
  focus: boolean;
  onDone: () => void;
}) {
  const [png, setPng] = useState<Blob | null>(null);
  const [noPng, setNoPng] = useState(false); // 画像にできなかった（「用意しています」を出したままにしない）
  const [msg, setMsg] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  // カードの寿命。閉じたあとに届いたコピー・保存の結果や、コピーのあとに閉じる待ちで、あとから開いた次のカードを閉じない
  // （独立レビュー 2026-12-08 の A-01a と同じ「古い待ちが残る」形。A-03：コピーの完了より先にカードが閉じた・続けて何度も押した・画像の保存）
  const alive = useRef(true);
  const later = useRef<number>(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(later.current);
    };
  }, []);
  const closeSoon = () => {
    clearTimeout(later.current); // 前の押しの待ちは1つにまとめる
    later.current = window.setTimeout(() => alive.current && onDone(), 900);
  };
  useEffect(() => {
    if (focus) first.current?.focus({ preventScroll: true });
  }, [focus]);
  useEffect(() => {
    let live = true;
    texToPng(tex).then(
      (b) => live && setPng(b),
      (e) => {
        if (!live) return;
        setNoPng(true);
        setMsg(
          e instanceof ImportFailed
            ? "画像の部品を読み込めなかった。画面を読み込み直して、もう一度試す。TeX はコピーできる"
            : "画像にできなかった。TeX をコピーして使える",
        );
      },
    );
    return () => {
      live = false;
    };
  }, [tex]);
  return (
    <div className={st.peekBody}>
      <button
        ref={first}
        type="button"
        className={st.unit}
        data-testid="formula-copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(tex);
            if (!alive.current) return;
            setMsg("TeX をコピーした");
            closeSoon();
          } catch {
            if (!alive.current) return;
            // 写せなかったときだけ、選んで写せる TeX を出す（レビュー v0.5 の小さな気配り 2）
            setManual(true);
            setMsg("コピーできなかった。下の TeX を選んでコピーできる");
          }
        }}
      >
        TeX をコピー
      </button>
      {!noPng && (
        <button
          type="button"
          className={st.unit}
          data-testid="formula-save"
          disabled={!png}
          onClick={async () => {
            if (!png) return;
            try {
              await saveImage(png, file);
              if (alive.current) onDone();
            } catch (e) {
              if (!alive.current) return;
              // 共有の画面を閉じただけ（AbortError）なら何も言わない。ほかの失敗は、次の手を出す（レビュー v0.5 の V05-14）
              if ((e as Error)?.name !== "AbortError")
                setMsg("保存できなかった。もう一度押すか、TeX をコピーして使える");
            }
          }}
        >
          {png ? "画像で保存" : "画像を用意しています…"}
        </button>
      )}
      {msg && (
        <span className={st.short} role="status">
          {msg}
        </span>
      )}
      {manual && (
        <textarea
          className={st.texBox}
          readOnly
          value={tex}
          rows={3}
          data-testid="formula-tex"
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </div>
  );
}

/** 文の中の式（$…$）だけを集める（$$…$$ の別行の式は除く）。節の「文中の式」の入口が使う */
export function inlineTexOf(mds: string[]): string[] {
  const seen = new Set<string>();
  for (const md of mds) {
    const body = md.replace(/\$\$[\s\S]*?\$\$/g, "");
    for (const m of body.matchAll(/\$([^$]+)\$/g)) seen.add(m[1]!);
  }
  return [...seen];
}

/** 節の中の文中の式へ、キーボードから入る入口（レビュー v0.6：8.7 の一般化平均の式は文の中にだけあり、Enter で開ける別行の式がない）。
 *  文中の式ごとに Tab の止まり所を増やさず、節の終わりに1つだけ置く。ふだんは見えず、Tab で焦点が来たときだけ出る（本文をにぎやかにしない）。
 *  開くと文中の式の一覧、選ぶと長押しと同じ「TeX をコピー・画像で保存」 */
export function SectionFormulas({
  items,
  base,
  render,
}: {
  items: string[];
  base: string;
  render: (tex: string) => ReactNode;
}) {
  const el = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<DOMRect | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (at && pick === null) first.current?.focus({ preventScroll: true });
  }, [at, pick]);
  if (!items.length) return null;
  const close = () => {
    setAt(null);
    setPick(null);
    el.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={el}
        type="button"
        className={st.formulaEntry}
        data-testid="section-formulas"
        aria-haspopup="dialog"
        onClick={() => setAt(el.current!.getBoundingClientRect())}
      >
        この節の文中の式（{items.length}）：TeX のコピー・画像の保存
      </button>
      {at && (
        <Peek testid="peek-section-formulas" label="この節の文中の式" at={at} anchor={el.current!} onClose={close}>
          {pick === null ? (
            <div className={st.peekBody}>
              {items.map((t, i) => (
                <button
                  key={t}
                  ref={i === 0 ? first : undefined}
                  type="button"
                  className={st.unit}
                  data-testid="section-formula-item"
                  aria-label={`式 ${t}`}
                  onClick={() => setPick(i)}
                >
                  {render(t)}
                </button>
              ))}
            </div>
          ) : (
            <FormulaMenu tex={items[pick]!} file={`${safeName(base)}_文中の式${pick + 1}.png`} focus onDone={close} />
          )}
        </Peek>
      )}
    </>
  );
}
