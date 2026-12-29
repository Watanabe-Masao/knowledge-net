// 動く図（解説・触る）を開く全画面のページ（stats2-course の issue 792：教科書の欄も知識ネットワークの関係のカードも、
// 同じ部品・同じ見た目で開く。画面の原則 4・20）。面（シート）の中は位置の基準が変わるので、body に出す。← で閉じて元の所へ戻る（原則 3・11）
import { createPortal } from "react-dom";
import { Explore, Tour, type ScenePlay } from "@math-lab/ui";
import type { ReactNode } from "react";
import s from "./Relation.module.css";
import { useLayerHistory } from "./useLayerHistory";

export function ScenePage({
  play,
  kind,
  title,
  purpose,
  testid,
  label,
  onClose,
  children,
}: {
  play: ScenePlay;
  kind: "tour" | "check";
  title?: string;
  purpose?: string;
  testid: string;
  /** 題の下の呼び名。省くと 解説／触る（知識ネットワークの切り替えと教科書の欄の呼び名） */
  label?: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const name = label ?? (kind === "tour" ? "解説" : "触る");
  // 開いている間、履歴を1つ積み、← でもブラウザの戻るでも、このページだけを閉じる（画面の原則 3・11）。開く側ごとに書くと書き忘れる
  // （教科書の触るは履歴を積まず、ブラウザの戻るで教科書ごと閉じた。関係のカードの解説・触るも同じだった。stats2-course の issue 850）ので、
  // ページの部品が持つ。開く側の状態で閉じたとき（解説の「やめる」など）は、外れるときに積んだ1つを戻す（useLayerHistory）
  const close = useLayerHistory(true, onClose);
  const lead = purpose && (
    <p className={s.purpose} data-testid="media-purpose">
      {purpose}
    </p>
  );
  return createPortal(
    <section className={`${s.page} ${s.mediaPage}`} data-testid={testid} data-native="" role="region" aria-label={name}>
      <div className={s.pageHead} data-bar>
        <button type="button" className={s.back} onClick={close} aria-label="戻る" data-testid="media-back">
          ←
        </button>
        {/* 題はラボの名前（短く）。何をするか（目的の文）は本文の最初に置く（前は目的の文がそのまま3行の題になった。2026-11-25） */}
        <div className={s.pageTitle}>
          <b>{title ?? name}</b>
          <span>{name}</span>
        </div>
      </div>
      <div className={s.sceneBody}>
        {kind === "tour" ? (
          <Tour play={play} onDone={onClose} lead={lead}>
            {children}
          </Tour>
        ) : (
          <Explore play={play} lead={lead}>
            {children}
          </Explore>
        )}
      </div>
    </section>,
    document.body,
  );
}
