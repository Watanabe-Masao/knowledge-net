// いま開いたものだけを閉じる（stats2-course の issue 721。渡辺さん 2026-12-05：「画面の『戻る』も Safari の『戻る』も、いま開いたものだけを閉じ、
// 読んでいた位置に戻す」）。ページの上に重ねて開く物（ラボ・図の拡大）は、開いたときに同じ URL の履歴を1つ積み、
// ブラウザの戻るではその1つだけを外して閉じる。画面の ← などで閉じるときは、積んだ1つを戻す（閉じたあとに履歴へ同じページが残らない）。
// URL は変えないので、下のページ（章・節の位置）はそのまま。
import { useEffect, useRef } from "react";

/** open の間、履歴を1つ積む。返す関数で閉じる（積んだ1つを戻すと、close が呼ばれる）。
 *  release：積んだ1つを戻さずに手放す（ひと目から「ページを開く」：積んだ項目をそのページで置き換える。戻すと、置き換える前に
 *  非同期の戻るが走り、開いたページの方を戻してしまう）。手放したら true */
export function useLayerHistory(open: boolean, close: () => void): (() => void) & { release: () => boolean } {
  const pushed = useRef(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    history.pushState({ ...(history.state as object | null), app: true, layer: true }, "");
    pushed.current = true;
    const pop = () => {
      pushed.current = false;
      closeRef.current();
    };
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      // 戻る以外で外れた（ページごと替わった）ときは、積んだ1つを残さない。今の項目がもう積んだ1つでなければ（戻るのあと）戻さない
      // （戻るの知らせを先に受けたほかの部品が閉じ、この知らせより先に外れることがある。ひと目を Esc で閉じると2つ戻って章まで閉じた。
      // レビュー v0.5 の V05-04）
      if (pushed.current && (history.state as { layer?: boolean } | null)?.layer) {
        pushed.current = false;
        history.back();
      }
    };
  }, [open]);
  const dismiss = () => {
    if (pushed.current) history.back();
    else closeRef.current();
  };
  return Object.assign(dismiss, {
    release: () => {
      const was = pushed.current;
      pushed.current = false;
      return was;
    },
  });
}
