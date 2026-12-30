// 体験ノートを開く全画面のページ（stats2-course の issue 1085）。教科書の欄からも概念のページからも、同じ部品・同じ見た目で開く
// （画面の原則 4・20）。← で閉じて元の所へ戻る（原則 3・11）。つまりのあとに、次に読む所（数学的な意味・使い方）への道を置く
import { createPortal } from "react-dom";
import type { HandsData } from "@math-lab/ui";
import { Button } from "@math-lab/ui";
import { Hands } from "./lazyParts";
import s from "./Relation.module.css";
import { useLayerHistory } from "./useLayerHistory";

/** 体験ノートの入口の1文。どの体験でも同じ（渡辺さん 2026-12-30「この一文から入るとよりいいかもしれません」） */
export const HANDS_LEAD = "こういう例から考えてみる。";

export type HandsLink = { label: string; go: () => void };

export function HandsPage({ data, links, onClose }: { data: HandsData; links: HandsLink[]; onClose: () => void }) {
  const close = useLayerHistory(true, onClose);
  // ほかのページへ：このページが積んだ履歴を1つ戻し終えてから移る（先に移ると、戻す分が移った先を消す）
  const leave = (go: () => void) => {
    window.addEventListener("popstate", () => setTimeout(go), { once: true });
    close();
  };
  return createPortal(
    <section className={`${s.page} ${s.mediaPage}`} data-testid="hands-page" role="region" aria-label="体験ノート">
      <div className={s.pageHead} data-bar>
        <button type="button" className={s.back} onClick={close} aria-label="戻る" data-testid="hands-back">
          ←
        </button>
        <div className={s.pageTitle}>
          <b>{data.title}</b>
          <span>体験ノート：{data.form}</span>
        </div>
      </div>
      <div className={s.handsBody} data-hands-scroll>
        <Hands data={data}>
          {links.map((l) => (
            <Button key={l.label} variant="link" onClick={() => leave(l.go)}>
              {l.label}
            </Button>
          ))}
        </Hands>
      </div>
    </section>,
    document.body,
  );
}
