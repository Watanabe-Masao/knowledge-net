// 動く図（解説・触る）を開く全画面のページ（stats2-course の issue 792：教科書の欄も知識ネットワークの関係のカードも、
// 同じ部品・同じ見た目で開く。画面の原則 4・20）。面（シート）の中は位置の基準が変わるので、body に出す。← で閉じて元の所へ戻る（原則 3・11）
import { createPortal } from "react-dom";
import { Explore, Tour, type ScenePlay } from "@math-lab/ui";
import type { ReactNode } from "react";
import s from "./Relation.module.css";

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
  /** 題の下の呼び名。省くと 解説／確かめる（知識ネットワークの切り替えの呼び名。src/Relation.tsx の LABEL） */
  label?: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const name = label ?? (kind === "tour" ? "解説" : "確かめる");
  return createPortal(
    <section className={`${s.page} ${s.mediaPage}`} data-testid={testid} data-native="" role="region" aria-label={name}>
      <div className={s.pageHead}>
        <button type="button" className={s.back} onClick={onClose} aria-label="戻る" data-testid="media-back">
          ←
        </button>
        {/* 題はラボの名前（短く）。何をするか（目的の文）は本文の最初に置く（前は目的の文がそのまま3行の題になった。2026-11-25） */}
        <div className={s.pageTitle}>
          <b>{title ?? name}</b>
          <span>{name}</span>
        </div>
      </div>
      <div className={s.pageBody}>
        {purpose && (
          <p className={s.purpose} data-testid="media-purpose">
            {purpose}
          </p>
        )}
        {kind === "tour" ? <Tour play={play} onDone={onClose} /> : <Explore play={play} />}
        {children}
      </div>
    </section>,
    document.body,
  );
}
