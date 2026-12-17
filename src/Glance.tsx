// 語のひと目（stats2-course #592 の段 1・#593）：どの画面でも、文の下の語の札を押すと、その語の定義1文と式を下から出す。
// 閉じると読んでいた所のまま（画面の原則 3）。ひと目の中の語を押すと次のひと目に替わり、来た道を上に出す（原則 11。式の「開く・戻る」と同じ見せ方）。
// ページへ行くのは「ページを開く」を押したときだけ（読む所を勝手に替えない。原則 1）。
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import katex from "katex";
import FormulaPress, { FormulaName } from "./FormulaPress";
import { Button, Muted, Sheet, subText } from "@math-lab/ui";
import { lead, wordsFor, type Concept, type Network } from "./data";
import { layerDepth, useLayerHistory } from "./useLayerHistory";
import { Terms } from "./Conditions";
import st from "./Glance.module.css";

type Api = { open: (id: string) => void; show: (id: string | null) => void };
const Ctx = createContext<Api | null>(null);
/** ひと目を開く関数。ひと目の外（GlanceRoot の外）では null（札は前のとおりページへ行く） */
export const useGlance = () => useContext(Ctx)?.open ?? null;

export function GlanceRoot({
  net,
  current,
  onOpen,
  children,
}: {
  net: Network;
  /** いま開いている概念のページ（同じ語なら「ページを開く」を出さない） */
  current?: string;
  /** replace：ひと目の履歴の項目を、そのページで置き換える */
  onOpen: (id: string, replace?: boolean) => void;
  children: ReactNode;
}) {
  const [trail, setTrail] = useState<string[]>([]);
  // 押して開いたひと目だけ履歴の層にする（関係図の選びに合わせて出す・替える show は、地図の操作の一部なので層にしない）
  const [layered, setLayered] = useState(false);
  const open = (id: string) => {
    setLayered(true);
    setTrail((t) => (t.length && t.at(-1) === id ? t : [...t, id]));
  };
  // 来た道を作らずに出す・閉じる（関係図のページで語を押し直したとき。issue 599）
  const show = (id: string | null) => {
    setLayered(false);
    setTrail(id ? [id] : []);
  };
  // ページが替わったら閉じる（戻る・進むでほかのページへ移ったのに、前のひと目が残っていた。issue 599）
  useEffect(() => {
    // 重ねた層（ひと目の上の目次）を戻るで閉じただけなら、ページは替わっていない（戻った先の項目にまだ層の印がある。レビュー v0.6）
    const close = (e: PopStateEvent) => {
      if ((e.state as { layers?: string[] } | null)?.layers?.length) return;
      setTrail([]);
    };
    addEventListener("popstate", close);
    return () => removeEventListener("popstate", close);
  }, []);
  // ひと目も「いま開いた物」：開いている間は履歴を1つ積み、ブラウザの戻る・Esc・閉じるはひと目だけを閉じる
  // （教科書の上で戻ると章まで戻った・Esc で教科書まで閉じた。レビュー v0.5 の V05-04）
  const dismiss = useLayerHistory(trail.length > 0 && layered, () => setTrail([]));
  const id = trail.at(-1);
  const c = id ? net.concepts.get(id) : undefined;
  const f = c ? (c.workspace ? c.formulas?.[c.workspace.formula] : c.formulas?.[0]) : undefined;
  const text = c ? lead(c) : undefined;
  return (
    <Ctx.Provider value={{ open, show }}>
      {children}
      {/* ひと目は body の最後に出す（iPhone の実機で、概念のページの送る面がひと目の上に描かれ、ひと目が見えないまま押せていた。
          2026-11-25 の実機の録画。WebKit の見立てでは起きないので、重なりの土台を画面いっぱいの固定の層にして、ページの外に置く） */}
      {c &&
        createPortal(
          <div className={st.layer}>
            {/* 履歴の層はひと目が自分で持つ（「開く」で積んだ項目をページで置き換える release のため、Sheet には持たせない） */}
            <Sheet routed label={`${c.name} のひと目`} title={c.name} onClose={dismiss} data-testid="glance">
              {trail.length > 1 && (
                <nav className={st.trail} aria-label="たどった語" data-testid="glance-trail">
                  <button
                    type="button"
                    className={st.back}
                    aria-label={`${net.concepts.get(trail.at(-2)!)?.name} に戻る`}
                    onClick={() => setTrail((t) => t.slice(0, -1))}
                    data-testid="glance-back"
                  >
                    ‹
                  </button>
                  <span className={st.crumbs}>
                    {trail.map((t, i) => (
                      <span key={`${t}-${i}`} className={i === trail.length - 1 ? st.here : undefined}>
                        {net.concepts.get(t)?.name}
                      </span>
                    ))}
                  </span>
                </nav>
              )}
              {c.category && <Muted as="p">{c.category}</Muted>}
              {text ? (
                <p className={st.text} data-testid="glance-text">
                  {subText(text)}
                </p>
              ) : (
                <Muted as="p">まだ定義の1文がない。ページで関係と学ぶ順を見られる。</Muted>
              )}
              {f?.tex && (
                // 式の長押しで「TeX をコピー」「画像で保存」（本の式と同じ部品。画面の原則 4。iPhone の実機で、ひと目の式が
                // 文字の選択にしかならなかった。渡辺さん 2026-12-08）。保存の名前は語の名前
                <FormulaName.Provider value={{ base: c.name, n: { count: 0 } }}>
                  <FormulaPress tex={f.tex}>
                    <div
                      className={st.tex}
                      data-testid="glance-tex"
                      dangerouslySetInnerHTML={{
                        __html: katex.renderToString(f.tex, { throwOnError: false, displayMode: true }),
                      }}
                    />
                  </FormulaPress>
                </FormulaName.Provider>
              )}
              <Terms net={net} ids={wordsFor(net, leadWords(c), text, c.id)} onTerm={open} testPrefix="glance-term" />
              {c.id !== current && (
                <Button
                  className={st.go}
                  onClick={() => {
                    const depth = layerDepth();
                    const replace = dismiss.release(); // ひと目の項目を、開くページで置き換える（戻るとひと目の前の所）
                    setTrail([]);
                    if (replace && depth > 1) {
                      // 別の層（実験室の「基本と用語」など）の上で開いたひと目：下の層の項目も残さない。層が積んだ数だけ戻り、
                      // 戻りきってからページを積む（戻るとひと目を開く前のページ。stats2-course の issue 868 の S2C-01）
                      const go = () => {
                        removeEventListener("popstate", go);
                        onOpen(c.id, false);
                      };
                      addEventListener("popstate", go);
                      history.go(-depth);
                    } else onOpen(c.id, replace);
                  }}
                  data-testid="glance-open"
                >
                  「{c.name}」のページを開く
                </Button>
              )}
            </Sheet>
          </div>,
          document.body,
        )}
    </Ctx.Provider>
  );
}

/** 文の下に、その文に出る語の札を並べる（押すとひと目）。ひと目の外では何も出さない */
export function Words({
  net,
  text,
  self,
  set,
}: {
  net: Network;
  text?: string | null;
  self?: string;
  /** 教材が決めた札（概念の words の欄。issue 934）。undefined なら文の字の一致で拾う */
  set?: (string[] | undefined)[];
}) {
  const open = useGlance();
  if (!open) return null;
  return <Terms net={net} ids={wordsFor(net, set, text, self)} onTerm={open} testPrefix="word" />;
}

/** ひと目の文（lead：定義1文 → 定義 → 見出しの対応）に合わせた札の欄 */
function leadWords(c: Concept): (string[] | undefined)[] | undefined {
  const w = c.words;
  if (!w) return undefined;
  return [c.short ? w.short : c.definition ? w.definition : w.correspondence];
}

/** ひと目を開く関数を、子に渡す（部品の props で用語を受け取る所。実験室の onConcept など） */
export function WithGlance({
  children,
}: {
  children: (open: (id: string) => void, show: (id: string | null) => void) => ReactNode;
}) {
  const api = useContext(Ctx);
  return <>{children(api?.open ?? (() => {}), api?.show ?? (() => {}))}</>;
}
