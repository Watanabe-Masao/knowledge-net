// 教科書（読む入口。stats2-course の issue 717。渡辺さん 2026-12-05「教科書は読んで筋道をつかむ入口」）：
// 知識ネットワークと同じ階層の、読むための全画面のページ（画面の原則 20）。本文と静止図だけで読めるようにし、
// ラボは「値を動かして確かめる」ときだけ、押したときに読み込む（本文の読み込みを待たせない。ラボが読めなくても本文は読める）。
// 本文は教材の原稿（単元の初学の節）をそのまま出す（同じ説明を2か所に持たない）。型は schema/kn-book-v1.json。
import { Fragment, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import katex from "katex";
import { FigImage, FullView, Lightbox, Muted } from "@math-lab/ui";
import type { Book, BookBlock, BookChapter, Network } from "./data";
import { Icon } from "./Shell";
import st from "./BookPage.module.css";

type Props = {
  book: Book;
  net: Network | null;
  /** 章（toc＝目次） */
  chapter: string;
  /** 節（s-2）。開いたときにその節から読む */
  section: string | null;
  onChapter: (id: string) => void;
  onSection: (id: string | null) => void;
  onConcept: (id: string) => void;
  onUnit: (id: string) => void;
  onClose: () => void;
};

export default function BookPage(p: Props) {
  const ch = p.book.chapters.find((c) => c.id === p.chapter && c.status !== "planned");
  return (
    <FullView label="教科書" title={ch ? `${chapterNo(ch.id)} ${ch.title}` : p.book.title} onClose={p.onClose}>
      {ch ? <Chapter {...p} ch={ch} /> : <Toc {...p} />}
    </FullView>
  );
}

const chapterNo = (id: string) => `第${Number(id.replace(/^CH-0?/, "").replace(/[a-z]$/, ""))}章`;

function Toc({ book, onChapter }: Props) {
  return (
    <div className={st.page} data-testid="book-toc">
      <Muted as="p">
        読んで筋道をつかむ入口。本文と図だけで読める。値を動かして確かめたいときは、章の中のラボを開く。
      </Muted>
      <ol className={st.toc}>
        {book.chapters.map((c) =>
          c.status === "planned" ? (
            <li key={c.id} className={st.planned} data-testid={`book-ch-${c.id}`}>
              <span className={st.no}>{chapterNo(c.id)}</span>
              <span>{c.title}</span>
              <small>準備中</small>
            </li>
          ) : (
            <li key={c.id}>
              <button type="button" className={st.row} onClick={() => onChapter(c.id)} data-testid={`book-ch-${c.id}`}>
                <span className={st.no}>{chapterNo(c.id)}</span>
                <span className={st.rowName}>{c.title}</span>
                <span className={st.chev} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ),
        )}
      </ol>
      <Muted as="p">準備中の章は、書き終えたものから並ぶ。今は単元のページと関係図から同じ内容を学べる。</Muted>
    </div>
  );
}

function Chapter({ ch, net, section, onSection, onConcept, onUnit }: Props & { ch: BookChapter }) {
  // 節の印から開いたら、その節を上に出す（画面の原則 3：共有・戻るで同じ所）。描く前に送る
  useLayoutEffect(() => {
    // 前に公開した節の印は、章の moved で今の節へ送る（stats2-course の issue 719 の R-01）
    const to = section ? (ch.moved?.[section] ?? section) : null;
    if (to) document.getElementById(`book-${to}`)?.scrollIntoView({ block: "start" });
  }, [ch.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const concepts = (ch.teaches ?? []).flatMap((id) => {
    const c = net?.concepts.get(id);
    return c ? [c] : [];
  });
  return (
    <article className={st.page} data-testid={`book-chapter-${ch.id}`}>
      {ch.goal && (
        <section className={st.goal} data-testid="book-goal">
          <span className={st.lab}>読み終えたら言えること</span>
          <p>
            <Inline text={ch.goal} />
          </p>
        </section>
      )}
      <nav className={st.nav} aria-label="この章の節">
        <ol>
          {ch.sections?.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#book-${s.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSection(s.id);
                  document.getElementById(`book-${s.id}`)?.scrollIntoView({ block: "start" });
                }}
              >
                {s.no ?? i + 1} {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {ch.sections?.map((s, i) => (
        <section key={s.id} id={`book-${s.id}`} className={st.section} data-testid={`book-${s.id}`}>
          <h2 className={st.h2}>
            <span className={st.secNo}>{s.no ?? i + 1}</span>
            {s.title}
          </h2>
          {s.lead && <p className={st.lead}>{s.lead}</p>}
          <Blocks blocks={s.blocks} practice={ch.practice} onUnit={onUnit} />
          {ch.sections![i + 1] && (
            <button
              type="button"
              className={st.next}
              onClick={() => {
                const n = ch.sections![i + 1]!;
                onSection(n.id);
                document.getElementById(`book-${n.id}`)?.scrollIntoView({ block: "start" });
              }}
              data-testid={`book-next-${s.id}`}
            >
              次：{ch.sections![i + 1]!.no ?? i + 2} {ch.sections![i + 1]!.title} ›
            </button>
          )}
        </section>
      ))}
      {concepts.length > 0 && (
        <section className={st.section} data-testid="book-concepts">
          <span className={st.lab}>この章の概念（関係図で、つながりと条件を見る）</span>
          <ul className={st.chips}>
            {concepts.map((c) => (
              <li key={c.id}>
                <button type="button" className={st.chip} onClick={() => onConcept(c.id)}>
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ch.practice && (
        <button type="button" className={st.row} onClick={() => onUnit(ch.practice!)} data-testid="book-practice">
          <span className={st.rowName}>練習する（単元 {ch.practice.replace(/^U/, "U")}）</span>
          <span className={st.rowLead}>計算練習・応用・発展・創造の問題とラボ</span>
          <span className={st.chev} aria-hidden="true">
            ›
          </span>
        </button>
      )}
    </article>
  );
}

function Blocks({
  blocks,
  practice,
  onUnit,
}: {
  blocks: BookBlock[];
  practice?: string;
  onUnit: (id: string) => void;
}) {
  // 続く練習問題はまとめて1行にする（問題は単元で解く。本文の流れを切らない）
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.t === "problem") {
      const ids = [b.id];
      while (blocks[i + 1]?.t === "problem") ids.push((blocks[++i] as { id: string }).id);
      out.push(
        <p key={i} className={st.problems} data-testid="book-problems">
          <span>練習問題 {ids.join("・")}</span>
          {practice && (
            <button type="button" className={st.quiet} onClick={() => onUnit(practice)}>
              単元で解く
            </button>
          )}
        </p>,
      );
    } else out.push(<Block key={i} b={b} practice={practice} onUnit={onUnit} />);
  }
  return <>{out}</>;
}

// 箱の種類の呼び名（教科書の表現の型。stats2-course の issue 719）。ask は題そのものを見出しにする
const BOX: Record<string, string> = {
  task: "問い",
  key: "要点",
  summary: "まとめ",
  ask: "目的",
  def: "定義",
  read: "式を読む",
  words: "統計の言葉",
  deep: "考え方を深める",
  compare: "比べて理解する",
  caution: "適用上の注意",
  example: "例題",
  check: "理解の確認",
};

function Block({ b, practice, onUnit }: { b: BookBlock; practice?: string; onUnit: (id: string) => void }) {
  if (b.t === "md") return <Md text={b.md} />;
  if (b.t === "note")
    return (
      <p className={st.note}>
        <Inline text={b.md} />
      </p>
    );
  if (b.t === "fig") return <Figure src={b.src} dark={b.dark} caption={b.caption} id={b.id} />;
  if (b.t === "lab") return <Lab name={b.name} url={b.url} task={b.task} />;
  if (b.t === "problem") return null;
  if (b.kind === "toggle")
    return (
      <details className={st.toggle} data-testid="book-toggle">
        <summary>{b.title || "開いて読む"}</summary>
        <Blocks blocks={b.blocks} practice={practice} onUnit={onUnit} />
      </details>
    );
  return (
    <div className={`${st.box} ${st[`box_${b.kind}`] ?? ""}`} data-testid={`book-box-${b.kind}`}>
      {(BOX[b.kind] || b.title) && (
        <p className={st.boxHead}>
          {b.kind === "ask" ? (
            <Inline text={b.title ?? ""} />
          ) : (
            <>
              {BOX[b.kind] ?? b.title}
              {BOX[b.kind] && b.title && <span className={st.boxTitle}>{b.title}</span>}
            </>
          )}
        </p>
      )}
      <Blocks blocks={b.blocks} practice={practice} onUnit={onUnit} />
    </div>
  );
}

function Figure({ src, dark, caption, id }: { src: string; dark?: string; caption?: string; id: string }) {
  const [zoom, setZoom] = useState<DOMRect | null>(null);
  return (
    <figure className={st.figure} data-testid={`book-fig-${id}`}>
      <button
        type="button"
        className={st.zoom}
        aria-label={`図を大きく見る：${caption ?? id}`}
        onClick={(e) => setZoom(e.currentTarget.querySelector("img")!.getBoundingClientRect())}
      >
        <FigImage src={src} srcDark={dark} alt={caption ?? id} loading="lazy" />
      </button>
      {caption && (
        <figcaption>
          <Inline text={caption} />
        </figcaption>
      )}
      {zoom && (
        <Lightbox
          src={src}
          srcDark={dark}
          alt={caption ?? id}
          caption={caption}
          href={src}
          from={zoom}
          onClose={() => setZoom(null)}
        />
      )}
    </figure>
  );
}

/** ラボは押したときに開く（全画面。閉じると同じ所に戻る）。開かなくても本文は読める */
function Lab({ name, url, task }: { name?: string; url: string; task?: string }) {
  return (
    <div className={st.labCard} data-testid="book-lab">
      <p className={st.labHead}>
        <Icon name="lab" size={16} />
        値を動かして確かめる（なくても読める）
      </p>
      {task && (
        <p className={st.labTask}>
          <Inline text={task} />
        </p>
      )}
      <button
        type="button"
        className={st.quiet}
        onClick={() => dispatchEvent(new CustomEvent("kn:open-lab", { detail: { url, title: name ?? "ラボ" } }))}
      >
        {name ?? "ラボ"}を開く
      </button>
    </div>
  );
}

// ---- 小さな markdown（段落・**太字**・箇条書き・表・$…$・$$…$$）。HTML として差し込まず、部品で描く（数式だけ KaTeX） ----
function Md({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (!l.trim()) {
      i++;
      continue;
    }
    if (l.trim() === "$$") {
      const j = lines.indexOf("$$", i + 1);
      const tex = lines.slice(i + 1, j < 0 ? lines.length : j).join("\n");
      out.push(<Tex key={i} tex={tex} display />);
      i = j < 0 ? lines.length : j + 1;
      continue;
    }
    if (l.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) {
        const cells = lines[i]!.trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(
        <div key={i} className={st.tableWrap}>
          <table className={st.table}>
            <thead>
              <tr>
                {rows[0]!.map((c, k) => (
                  <th key={k}>
                    <Inline text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((r, k) => (
                <tr key={k}>
                  {r.map((c, m) => (
                    <td key={m}>
                      <Inline text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const ol = /^\d+\.\s/.test(l),
      ul = /^[-・]\s/.test(l);
    if (ol || ul) {
      const items: string[] = [];
      while (i < lines.length && (ol ? /^\d+\.\s/ : /^[-・]\s/).test(lines[i]!)) {
        items.push(lines[i]!.replace(/^(\d+\.|[-・])\s+/, ""));
        i++;
      }
      const List = ol ? "ol" : "ul";
      out.push(
        <List key={i} className={st.list}>
          {items.map((x, k) => (
            <li key={k}>
              <Inline text={x} />
            </li>
          ))}
        </List>,
      );
      continue;
    }
    out.push(
      <p key={i} className={st.p}>
        <Inline text={l} />
      </p>,
    );
    i++;
  }
  return <>{out}</>;
}

function Inline({ text }: { text: string }) {
  // $…$ を先に分け、残りの **…** を太字にする
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((x, i) =>
        x.startsWith("$") && x.endsWith("$") && x.length > 2 ? (
          <Tex key={i} tex={x.slice(1, -1)} />
        ) : (
          <Fragment key={i}>{x.split(/\*\*(.+?)\*\*/g).map((y, k) => (k % 2 ? <b key={k}>{y}</b> : y))}</Fragment>
        ),
      )}
    </>
  );
}

function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: display }), [tex, display]);
  return display ? (
    <div className={st.tex} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}
