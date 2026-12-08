// 式の長押しの見張り（stats2-course の issue 751。渡辺さん 2026-12-08：全部の式に書かなくていいように、構造で）。
// 画面の一番外側に1つだけ置き、どの画面のどの式でも、長押しで「TeX をコピー」「画像で保存」のカードを出す。
// 式を出す側は何もしない。TeX は式の木から作った data-tex（math-lab の式）、なければ KaTeX が式の中に埋め込む元の TeX（MathML の annotation）から読む。
// 押して使う式（作業台のかたまり・式の記号・解き方の穴）では、長押しを放した押しを「選んだ」ことにしない（押す＝意味・選ぶ、長押し＝コピー・保存）。
import { useEffect, useRef, useState } from "react";
import { FormulaMenu } from "./FormulaPress";
import { HOLD_MS, MOVE_PX, Peek } from "./TermWord";
import st from "./FormulaHold.module.css";
import { readTex } from "./formulaTex";

void st; // 式の文字を選ぶ・iPhone の長押しのメニューを出さない（.katex 全体。FormulaHold.module.css の :global）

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
  const press = useRef<{ t: number; x: number; y: number; id: number } | null>(null);
  const swallow = useRef(false);
  // 今触れている指（式の外の指も）と、その入力の種類。2本以上なら長押しにしない（独立レビュー 2026-12-08 の A-01：1本目が式の外・2本目が式の上でも始まった）
  const touching = useRef(new Map<number, string>());
  useEffect(() => {
    const cancel = () => {
      if (press.current) clearTimeout(press.current.t);
      press.current = null;
    };
    // 触れている記録と、始めかけた長押しを、まとめて捨てる（画面が隠れたときなど、離れの知らせが来ないことがある）
    const reset = () => {
      touching.current.clear();
      cancel();
    };
    const down = (e: PointerEvent) => {
      // 主の指（isPrimary）は入力の種類（指・ペン・マウス）ごとに決まる（Pointer Events）。新しい主の指が触れたら、
      // 同じ種類の前の記録を消し、始めかけた長押しもやめる（離れの知らせが来なかった指が残ると、長押しが二度と始まらない・
      // 前の式のカードがあとから開く。独立レビュー 2026-12-08 の A-01a）
      if (e.isPrimary) {
        for (const [id, type] of touching.current) if (type === e.pointerType) touching.current.delete(id);
        cancel();
      }
      touching.current.set(e.pointerId, e.pointerType);
      // 2本目からの指（関係図のつまむ操作など）：始めかけた長押しをやめ、新しくも始めない。
      // 長押しのあとの押しを止める印（swallow）は消さない（1本目を放した押しは、まだ選んだことにしない）
      if (touching.current.size > 1) {
        cancel();
        return;
      }
      // 主でない指だけが残った所から、新しい長押しは始めない
      if (!e.isPrimary) return;
      swallow.current = false; // 1本だけで触れ始めたときだけ、前の長押しの印を消す
      const el = formulaAt(e.target);
      if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
      const v = { t: 0, x: e.clientX, y: e.clientY, id: e.pointerId };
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
      if (v && e.pointerId === v.id && Math.hypot(e.clientX - v.x, e.clientY - v.y) > MOVE_PX) cancel();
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
    // 長押しを始めた指が離れたときだけやめる（ほかの指の離れで、始めた指の長押しを消さない）
    const up = (e: PointerEvent) => {
      touching.current.delete(e.pointerId);
      if (press.current?.id === e.pointerId) cancel();
    };
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", up, true);
    addEventListener("click", click, true);
    addEventListener("contextmenu", menu, true);
    const hidden = () => {
      if (document.visibilityState === "hidden") reset();
    };
    document.addEventListener("visibilitychange", hidden);
    addEventListener("blur", reset);
    return () => {
      reset();
      document.removeEventListener("visibilitychange", hidden);
      removeEventListener("blur", reset);
      removeEventListener("pointerdown", down, true);
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("pointercancel", up, true);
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
