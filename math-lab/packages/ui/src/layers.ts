// 重ねて開いた面（全面のページ・下から開く面・図を大きく見る面）の並び。上が最後。
// Esc で閉じるのはいちばん上の1枚だけ（教科書の上にラボを開いて Esc で教科書まで閉じた：stats2-course の issue 717。
// 教科書の上のひと目を Esc で閉じると教科書まで閉じた：レビュー v0.5 の V05-04）。部品ごとに別の並びを持たない。
import { useEffect, useRef } from "react";

const stack: object[] = [];

/** 開いている間、重なりの並びに入る。Esc はいちばん上のときだけ onEscape を呼ぶ */
export function useEscapeLayer(onEscape: () => void) {
  const me = useRef({});
  const esc = useRef(onEscape);
  esc.current = onEscape;
  useEffect(() => {
    const token = me.current;
    stack.push(token);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === token) esc.current();
    };
    addEventListener("keydown", k);
    return () => {
      removeEventListener("keydown", k);
      stack.splice(stack.indexOf(token), 1);
    };
  }, []);
}
