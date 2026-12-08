// 式の長押しの見張り（stats2-course の issue 751。渡辺さん 2026-12-08：全部の式に書かなくていいように、構造で）。
// 画面の一番外側に1つだけ置き、どの画面のどの式でも、長押しで「TeX をコピー」「画像で保存」のカードを出す。
// 式を出す側は何もしない。TeX は KaTeX が式の中に埋め込む元の TeX（MathML の annotation）から読む。
// 押して使う式（作業台のかたまり・式の記号・解き方の穴）では、長押しを放した押しを「選んだ」ことにしない（押す＝意味・選ぶ、長押し＝コピー・保存）。
import { useEffect, useRef, useState } from "react";
import { FormulaMenu } from "./FormulaPress";
import { HOLD_MS, MOVE_PX, Peek } from "./TermWord";
import st from "./FormulaHold.module.css";

void st; // 式の文字を選ぶ・iPhone の長押しのメニューを出さない（.katex 全体。FormulaHold.module.css の :global）

/** \htmlData{…}{X}・\htmlClass{…}{X} などの印を外して X にする（作業台・式の木が記号やかたまりに付ける印） */
export function stripMarks(tex: string): string {
  let t = tex;
  const re = /\\html(?:Data|Class|Id|Style)\s*\{/;
  for (let guard = 0; guard < 1000; guard++) {
    const m = re.exec(t);
    if (!m) break;
    // 1つ目の {…} を読み飛ばす
    let i = m.index + m[0].length,
      depth = 1;
    for (; i < t.length && depth; i++) depth += t[i] === "{" ? 1 : t[i] === "}" ? -1 : 0;
    while (t[i] === " ") i++;
    if (t[i] !== "{") break; // 形が崩れている。ほかは触らない
    const start = i + 1;
    depth = 1;
    for (i = start; i < t.length && depth; i++) depth += t[i] === "{" ? 1 : t[i] === "}" ? -1 : 0;
    t = t.slice(0, m.index) + t.slice(start, i - 1) + t.slice(i);
  }
  return t;
}

/** 式の要素（.katex を含む）から、写す TeX を読む。読めなければ null */
export function readTex(el: Element): string | null {
  const ann = el.querySelector('annotation[encoding="application/x-tex"]');
  const raw = ann?.textContent ?? el.closest("[data-tex]")?.getAttribute("data-tex") ?? null;
  return raw ? stripMarks(raw).trim() : null;
}

/** 長押しした所の式（別行の式なら .katex-display、文の中なら .katex）。カードの中の式は除く */
const formulaAt = (t: EventTarget | null): HTMLElement | null => {
  if (!(t instanceof Element)) return null;
  if (t.closest('[role="dialog"][data-testid^="peek"]')) return null;
  const k = t.closest(".katex-display") ?? t.closest(".katex");
  if (k) return k as HTMLElement;
  // 式1つだけを入れた枠（本の別行の式・ひと目の式の余白）を押したときも、その式（押せる所を式の字の上だけにしない）
  const only = t.children.length === 1 ? t.firstElementChild : null;
  return only?.matches(".katex-display, .katex") ? (only as HTMLElement) : null;
};

const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 40);

/** 保存する画像の名前：近くの data-formula-file（本の式）、なければ data-formula-name（章・節・概念の名前）と、その中で何番目の式か */
function fileOf(el: HTMLElement): string {
  const own = el.closest("[data-formula-file]")?.getAttribute("data-formula-file");
  if (own) return own;
  const box = el.closest<HTMLElement>("[data-formula-name]");
  if (!box) return "式.png";
  const all = [...box.querySelectorAll(".katex")].filter((k) => !k.parentElement?.closest(".katex"));
  const me = el.classList.contains("katex") ? el : el.querySelector(".katex");
  const n = me ? all.indexOf(me) + 1 : 0;
  return `${safeName(box.dataset.formulaName!)}_式${n || 1}.png`;
}

export default function FormulaHold() {
  const [open, setOpen] = useState<{ el: HTMLElement; at: DOMRect; tex: string; file: string } | null>(null);
  const press = useRef<{ t: number; x: number; y: number } | null>(null);
  const swallow = useRef(false);
  useEffect(() => {
    const cancel = () => {
      if (press.current) clearTimeout(press.current.t);
      press.current = null;
    };
    const down = (e: PointerEvent) => {
      swallow.current = false;
      const el = formulaAt(e.target);
      if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
      const v = { t: 0, x: e.clientX, y: e.clientY };
      v.t = window.setTimeout(() => {
        press.current = null;
        const tex = readTex(el);
        if (!tex) return;
        swallow.current = true; // このあと指を放した押しは、中の記号・かたまりを選んだことにしない
        setOpen({ el, at: el.getBoundingClientRect(), tex, file: fileOf(el) });
      }, HOLD_MS);
      press.current = v;
    };
    const move = (e: PointerEvent) => {
      const v = press.current;
      if (v && Math.hypot(e.clientX - v.x, e.clientY - v.y) > MOVE_PX) cancel();
    };
    const click = (e: MouseEvent) => {
      if (!swallow.current) return;
      swallow.current = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const menu = (e: MouseEvent) => {
      if (formulaAt(e.target)) e.preventDefault(); // 長押しのメニュー（Android・パソコンの右押し）を出さない
    };
    addEventListener("pointerdown", down, true);
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", cancel, true);
    addEventListener("pointercancel", cancel, true);
    addEventListener("click", click, true);
    addEventListener("contextmenu", menu, true);
    return () => {
      cancel();
      removeEventListener("pointerdown", down, true);
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", cancel, true);
      removeEventListener("pointercancel", cancel, true);
      removeEventListener("click", click, true);
      removeEventListener("contextmenu", menu, true);
    };
  }, []);
  if (!open) return null;
  const close = () => setOpen(null);
  return (
    <Peek testid="peek-formula" label="式" at={open.at} anchor={open.el} onClose={close}>
      <FormulaMenu tex={open.tex} file={open.file} focus={false} onDone={close} />
    </Peek>
  );
}
