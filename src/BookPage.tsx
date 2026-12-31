// 教科書（読む入口。stats2-course の issue 717。渡辺さん 2026-12-05「教科書は読んで筋道をつかむ入口」）：
// 知識ネットワークと同じ階層の、読むための全画面のページ（画面の原則 20）。本文と静止図だけで読めるようにし、
// ラボは「値を動かして確かめる」ときだけ、押したときに読み込む（本文の読み込みを待たせない。ラボが読めなくても本文は読める）。
// 本文は教材の原稿（単元の初学の節）をそのまま出す（同じ説明を2か所に持たない）。型は schema/kn-book-v1.json。
import BookToc from "./BookToc";
import FormulaPress, { FormulaName, SectionFormulas, inlineTexOf } from "./FormulaPress";
import TermWord, { BookNav, BookSec, ChapterRef, PeekHint, TermNet } from "./TermWord";
import {
  Fragment,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import katex from "katex";
import {
  FullView,
  handsSupported,
  Muted,
  sceneSupported,
  subText,
  ZoomImage,
  type HandsData,
  type ScenePlay,
} from "@math-lab/ui";
import { HANDS_LEAD, HandsPage } from "./HandsPage";
import { ScenePage } from "./ScenePage";
import { gistKey, type Book, type BookBlock, type BookChapter, type Network } from "./data";
import { Icon } from "./Shell";
import st from "./BookPage.module.css";

type Props = {
  book: Book;
  net: Network | null;
  /** 章（toc＝目次） */
  chapter: string;
  /** 節（s-2）。開いたときにその節から読む */
  section: string | null;
  /** 章・節を開いた回数（同じ節をもう一度開いたことが分かる） */
  hop: number;
  /** 章を開く。節（s-2）があれば、その節から */
  onChapter: (id: string, section?: string) => void;
  onSection: (id: string | null) => void;
  onConcept: (id: string) => void;
  onUnit: (id: string) => void;
  onClose: () => void;
};

export default function BookPage(p: Props) {
  const ch = p.book.chapters.find((c) => c.id === p.chapter && c.status !== "planned");
  // 今読んでいる節（スクロールから受け身で決める表示だけの状態。URL・履歴には書かない。stats2-course の issue 721 の QD-02）
  const [active, setActive] = useState<string | null>(null);
  // 練習・概念へ寄り道して戻ったとき（読んでいた所を残してある）は、開く動きを出さない（録画 2026-12-06 で、戻るたびに後ろの路線図が透けた）
  const [returning] = useState(() => !!loadPos(p.chapter));
  const sec = ch?.sections?.find((s) => s.id === active);
  // 節の目次（横から開く試作。QD-04）
  const [tocOpen, setTocOpen] = useState(false);
  const tocBtn = useRef<HTMLButtonElement>(null);
  // 定義の語を隠す（下の帯。章の全部の定義の囲みに効く。stats2-course の issue 763。渡辺さん 2026-12-09）
  const [recall, setRecall] = useRecall();
  const hasDef = !!ch && hasDefWords(ch);
  // 章の ← は、アプリの中で来た所（目次・単元のページ）へ履歴を戻る。面は閉じずに中身だけ替わる。共有の URL で直接開いた章は閉じる
  const inApp = !!(history.state as { app?: boolean } | null)?.app;
  const title = ch ? (
    <span className={st.head} data-testid="book-head">
      <span className={st.headCh}>
        {chapterNo(ch.id)} {ch.title}
        {ch.status === "draft" && <span className={st.draft}>見本</span>}
      </span>
      {sec && (
        <span className={st.headSec} data-testid="book-head-sec">
          {sec.no ?? ""} {sec.title}
        </span>
      )}
    </span>
  ) : (
    p.book.title
  );
  return (
    <FullView
      routed
      still={returning}
      label="教科書"
      title={title}
      onClose={p.onClose}
      onBack={ch && inApp ? () => history.back() : undefined}
      aside={
        ch?.sections?.length ? (
          <button
            ref={tocBtn}
            type="button"
            className={st.tocBtn}
            aria-label="この章の節の目次"
            aria-expanded={tocOpen}
            onClick={() => setTocOpen(true)}
            data-testid="book-toc-open"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                d="M5 7h14M5 12h14M5 17h14"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </button>
        ) : undefined
      }
      footer={
        hasDef ? (
          <button
            type="button"
            className={st.recallBtn}
            aria-pressed={recall}
            onClick={() => setRecall(!recall)}
            data-testid="book-recall"
          >
            {recall ? "語を出す" : "語を隠す"}
          </button>
        ) : undefined
      }
    >
      <RecallCtx.Provider value={recall}>
        <TermNet.Provider value={p.net}>
          {ch ? (
            <Chapter
              // 章が替わったら作り直す（前の章の開いた答えを、次の章の同じ順番の答えに持ち越さない。stats2-course の issue 817 の G7-01）
              key={ch.id}
              {...p}
              ch={ch}
              onActive={setActive}
              active={active}
              tocOpen={tocOpen}
              onTocClose={(to) => {
                setTocOpen(false);
                if (!to) tocBtn.current?.focus({ preventScroll: true });
              }}
              // 「章の一覧へ」は前の画面へ戻るのではなく、章の一覧を開く（単元 U06 から入ると U06 へ戻った。レビュー v0.5 の V05-07）
              onChapters={() => p.onChapter("toc")}
            />
          ) : (
            <Toc {...p} />
          )}
        </TermNet.Provider>
      </RecallCtx.Provider>
    </FullView>
  );
}

/** 本文の位置（概念・単元へ寄り道して戻ったとき、同じ所から読む。端末のこの画面の間だけ。保存できなくても読める。QD-03） */
const POS = "kn:book-pos";
/** open：開いていた折りたたみ（答え・コードの塊）の、章の中での順番。戻ったら位置より先に開き直す。閉じたままだと上の高さが変わり、
 *  残した位置がずれる（画面の原則 3。前は開閉を残さず、答えを開いて寄り道すると閉じて戻った。stats2-course の issue 839） */
type Pos = { ch: string; sec: string; off: number; k?: string; open?: string[]; live?: boolean };
/** 今の履歴の項目の印（App が積むときに付ける。共有の URL で直接開いた項目には、章を開いたときに付ける） */
const entryKey = (): string | undefined => (history.state as { k?: string } | null)?.k;
/** 今の履歴の項目が、この章のものか。本文の参照や目次から章を開いた直後は、App がまだ履歴に積んでいないので、押した元の項目
 *  （別の章・目次）のまま。その印で位置を残す・読むと、同じ元からもう一度この章の別の節を開いたとき、押した節でなく前に読んだ所へ
 *  送った（第11章で 7.2 を押して戻り、7.7 を押すと 7.2 に着いた。渡辺さん 2026-12-29 の録画） */
const onOwnEntry = (ch: string) => new URLSearchParams(location.search).get("b") === ch;
/** 残した位置は履歴の項目ごとに1つ（章と、項目の印 k の組）。前は1つの欄だけで、別の章を開いた時点で消し、別の章から
 *  寄り道すると上書きして、戻ると開いていた答えと読む位置が消えた（stats2-course の issue 817 の G7-01）。章ごとの欄にすると、
 *  同じ章を目次から開き直したときに前の項目の位置を消してしまうので、項目ごとにする（G7 の審査の提案） */
const readAll = (): Record<string, Pos> => {
  try {
    const v = JSON.parse(sessionStorage.getItem(POS) ?? "null");
    return v && typeof v === "object" && !("ch" in v) ? v : {}; // 前の形（1つの欄）は読まない
  } catch {
    return {};
  }
};
const writeAll = (all: Record<string, Pos>) => {
  try {
    sessionStorage.setItem(POS, JSON.stringify(all));
  } catch {
    /* 残せない端末では節の頭から */
  }
};
const posKey = (ch: string, k: string | undefined) => `${ch}|${k ?? ""}`;
const KEEP = 30; // 残す項目の数の上限（古いものから捨てる。この画面の間だけの記録）
const savePos = (v: Pos) => {
  const all = readAll();
  const key = posKey(v.ch, v.k);
  delete all[key]; // 入れ直して新しい順の最後へ
  all[key] = v;
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - KEEP))) delete all[old];
  writeAll(all);
};
/** 今の履歴の項目で、この章に残した位置 */
const loadPos = (ch: string): Pos | null => {
  if (!onOwnEntry(ch)) return null; // これから積む新しい項目：戻ってきたのではないので、押した節へ
  const all = readAll();
  // 印を覚える前に離れたとき（開いた直後）は印なしで残っている。そのときは URL の節で照らす（下の back）
  return all[posKey(ch, entryKey())] ?? all[posKey(ch, undefined)] ?? null;
};
/** 使った位置は、その項目に戻って使ったときだけ消す（後で目次から同じ節へ移ったときに、昔の位置へ送らない） */
const dropPos = (v: Pos) => {
  const all = readAll();
  const key = posKey(v.ch, v.k);
  if (!(key in all)) return;
  delete all[key];
  writeAll(all);
};

/** 本文の折りたたみ（答え・コードの塊）の印：節の id・すぐ前の問いの id と題・自分の題・同じ組の中の順。前は本文全体の並びの番号で覚えたので、
 *  章が更新されて前に答えやコードの塊が増えると、戻ったとき・読み込み直したときに別の答えが開いた（stats2-course の issue 850）。
 *  題だけで覚えると、問いを前に足して番号を振り直したとき、新しい問いが前の題を受け継いで、読者が開いていない答えが開いた
 *  （stats2-course の issue 868 の S2-01）。問いに変わらない id があればそれも印に入れる（題を変えたときは閉じる。閉じるのは安全な側） */
const detailKeys = (a: HTMLElement): string[] => {
  const seen = new Map<string, number>();
  return [...a.querySelectorAll("details")].map((d) => {
    const sec = d.closest("section[id^='book-']")?.id ?? "";
    const prev = d.previousElementSibling;
    const isAsk = prev?.getAttribute("data-testid") === "book-box-check";
    const ask = isAsk ? (prev.firstElementChild?.textContent ?? "") : "";
    const qid = isAsk ? prev.getAttribute("data-qid") : null;
    const own = d.querySelector(":scope > summary")?.textContent ?? "";
    const base = `${sec}|${qid ? `q:${qid}|` : ""}${ask}|${own}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}|${n}`;
  });
};
/** 本文の中の開いている折りたたみの印 */
const openOf = (a: HTMLElement): string[] => {
  const ks = detailKeys(a);
  return [...a.querySelectorAll("details")].flatMap((d, i) => ((d as HTMLDetailsElement).open ? [ks[i]] : []));
};

const chapterNo = (id: string) => `第${Number(id.replace(/^CH-0?/, "").replace(/[a-z]$/, ""))}章`;

// 章の一覧の送り量は、その履歴の項目（history.state の tocTop）に残す。読む面は一覧と章で同じなので、章から ← で戻ると
// 章の送り量が残り、一覧の一番下で出た（渡辺さんの録画 2026-12-18。第6章 6.5 から ← で第26〜35章の所。画面の原則 3）。
// 一覧を新しく開いた項目（残していない）は頭から
function Toc({ book, onChapter }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = root.current?.parentElement;
    if (!box) return;
    const top = (history.state as { tocTop?: number } | null)?.tocTop;
    box.scrollTop = typeof top === "number" ? top : 0;
  }, []);
  const open = (id: string) => {
    const box = root.current?.parentElement;
    if (box) history.replaceState({ ...(history.state as object | null), tocTop: box.scrollTop }, "");
    onChapter(id);
  };
  return (
    <div className={st.page} data-testid="book-toc" ref={root}>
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
              <button type="button" className={st.row} onClick={() => open(c.id)} data-testid={`book-ch-${c.id}`}>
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

// 節へ送るのは、読む面（FullView の本文）の scrollTop だけ。scrollIntoView は先祖の面とページ全体も送り、
// iOS では、概念のページから戻った直後に後ろのページが送られて、読む面が指で動かなくなった（stats2-course の issue 721 の QD-03。渡辺さん 2026-12-05「戻ると画面が固まります」）
const GAP = 8; // 節の見出しの上に残す余白（.section の scroll-margin-top と同じ）
// この画面が自分で送った時刻（下の「触っていないのに飛んだ」の見張りが、自分の送りを飛びと取り違えない）
let sentAt = 0;
function toSection(box: HTMLElement, el: HTMLElement, off: number) {
  sentAt = performance.now();
  box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top + off;
}

/** 節を開いたあとに送る先（教科書の「つまり」の枠）。概念のページの「使い方」から来たときだけ */
let aim: string | null = null;
export const aimAt = (key: string | null) => {
  aim = key;
};
const byKey = (root: HTMLElement | null, key: string) =>
  [...(root?.querySelectorAll<HTMLElement>("[data-at]") ?? [])].find((e) => e.dataset.at === key);

function Chapter({
  ch,
  net,
  book,
  onChapter: goChapter,
  section,
  hop,
  onSection,
  onConcept: goConcept,
  onUnit: goUnit,
  onActive,
  active,
  tocOpen,
  onTocClose,
  onChapters,
}: Props & {
  ch: BookChapter;
  onActive: (id: string | null) => void;
  active: string | null;
  tocOpen: boolean;
  onTocClose: (to: string | null) => void;
  onChapters: () => void;
}) {
  const art = useRef<HTMLElement>(null);
  const activeRef = useRef<string | null>(null);
  const here = useRef<{ sec: string; off: number } | null>(null);
  const openRef = useRef<string[]>([]);
  const mounted = useRef(false);
  const [turn, setTurn] = useState(0); // 同じ URL の項目へ戻る・進むで移った回数（位置を戻す処理を走らせる）
  const hopping = useRef(false); // 同じ章の中の指し（「7.2」）を押して、これから節を移る所か
  // 読みながら残す：開け閉めとスクロールのたびに、読んでいた所と開いた答えを残す（iPhone の Safari は裏に回したタブを、pagehide を
  // 出さずに捨てて読み込み直すことがある。WebKit の試験で、離れるときだけ残す形では読み込み直しで答えが閉じた。stats2-course の issue 850）
  const saveLiveRef = useRef<() => void>(() => {}); // 開いている折りたたみの順番（開け閉めのたびに覚える。離れるときに残す）
  useEffect(() => {
    const a = art.current;
    if (!a) return;
    const on = () => {
      openRef.current = openOf(a);
      saveLiveRef.current();
    };
    a.addEventListener("toggle", on, true); // details の toggle は伝わらないので、捕まえる側で受ける
    return () => a.removeEventListener("toggle", on, true);
  }, [ch.id]);
  // 明示の節移動（共有の URL・目次・次の節・同じ章の中の戻る／進む）だけ、その節を上に出す（画面の原則 3）。描く前に送る。
  // 受け身のスクロールは section を書き換えないので、ここは動かない（T-02：前は章が替わったときだけで、同じ章の戻る／進むを取りこぼした）
  useLayoutEffect(() => {
    // 前に公開した節の印は、章の moved で今の節へ送る（stats2-course の issue 719 の R-01）
    const first = !mounted.current;
    mounted.current = true;
    // 同じ章の中の指しで移る所：まだ前の履歴の項目にいる（App が積むのはこのあと）ので、いま残した位置は使わない・消さない（戻ったときに使う）。
    // 押して移る所でも開いた最初でもなければ、戻る・進む・目次なので、今の項目の印に合わせる（前の項目の印で位置を残さない）
    const hopped = hopping.current;
    hopping.current = false;
    // 戻る・進むで、同じ章の別の項目へ移ったか（「次：」や目次の節の移りは、項目が替わらない）
    const turned = !first && !hopped && !!myKey.current && !!entryKey() && entryKey() !== myKey.current;
    if (hopped) myKey.current = undefined;
    else if (!first && entryKey()) myKey.current = entryKey();
    const got = hopped ? null : loadPos(ch.id); // 寄り道から戻ったときは、その節の中の読んでいた所まで（QD-03）
    // 読みながら残した位置（live）は、開いたとき（読み込み直し・裏から戻って読み込み直した）だけ使う。同じ章の中で節を移ったときに
    // 使うと、選んだ節でなく読んでいた所へ戻ってしまう。戻る・進むで別の項目へ移ったときは、その項目で読んでいた所なので使う
    const pos = got && got.live && !first && !turned ? null : got;
    // 残した位置は、この項目に戻ったときの1回だけ使う。ほかの章・ほかの項目の位置は消さない（G7-01）
    if (pos) dropPos(pos);
    if (pos && turned) savePos({ ...pos, live: true }); // 送らずに済むと覚え直されないので、読んでいる所として残す（もう一度戻る・進むため）
    // 戻ってきたのが、離れたときと同じ履歴の項目なら、URL の節によらず離れた所へ（本文の語のひと目から離れたときは、
    // 履歴の項目の URL の節が古いことがある。レビュー v0.5 の V05-03）
    const back = !!pos && pos.ch === ch.id && (pos.k ? pos.k === entryKey() : pos.sec === section);
    // 戻ってきた項目（印が合った）なら、今の項目は自分のもの：印をその場で覚える。setTimeout を待つ間に離れると（戻ってすぐ進む）、
    // 印なし（「章|」）で残し、あとまで残った（G7R2 の直しの全体の確かめで、読み込み直した × 戻る・進む・戻る で見つかった）
    if (back && pos!.k && !myKey.current) myKey.current = pos!.k;
    // 覚えた節も moved で今の節へ送る（離れたあとに章が更新され、節の印が移った。独立審査 2026-12-14 の S2-06）
    const at = back ? pos!.sec : section;
    const to = at ? (ch.moved?.[at] ?? at) : null;
    if (back && pos!.open?.length && art.current) {
      const want = new Set(pos!.open.filter((x) => typeof x === "string")); // 前の形（番号）は読まない
      const ks = detailKeys(art.current);
      art.current.querySelectorAll("details").forEach((d, i) => {
        if (want.has(ks[i])) (d as HTMLDetailsElement).open = true;
      });
    }
    // 開き直した答えも、離れるときに残す一覧に入れる。開け閉めのたびにだけ覚えると、読み込み直して開き直したあと触らずに離れたとき、
    // 章が外れてから残す道（ひと目の「開く」・戻る・進む）が空の一覧で上書きし、戻ると答えが全部閉じた（stats2-course の issue 817 の G7R2-01）
    if (art.current) openRef.current = openOf(art.current);
    const el = to ? document.getElementById(`book-${to}`) : null;
    const box = art.current?.parentElement;
    // 節を指さずに別の章を開いた（本文の「第5章」など）：章の頭から。読む面は章が替わっても同じなので、送り量が前の章のまま残り、
    // 移った先の章が途中から開いた（stats2-course の issue 817 の G7R2-03）
    if (!el && box && first && !back) {
      sentAt = performance.now();
      box.scrollTop = 0;
    }
    if (!el || !box) return;
    const to2 = back || !aim ? undefined : byKey(el, aim);
    aim = null;
    toSection(box, to2 ?? el, back ? pos!.off : -GAP);
  }, [ch.id, section, hop, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  // 戻る・進むで移った先の URL が今と同じ（7.4 で「7.3」を押し、「次：7.4」で進んでから戻る）と、章も節も変わらず、上の処理が走らない。
  // 履歴の項目の印が替わったのに走っていなければ、走らせる。App が URL から戻し終えたあとに見る（先に走らせると、あとから節の頭へ送られる）
  useEffect(() => {
    let t = 0;
    const on = () => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        if (onOwnEntry(ch.id) && entryKey() && entryKey() !== myKey.current) setTurn((n) => n + 1);
      });
    };
    window.addEventListener("popstate", on);
    return () => {
      window.removeEventListener("popstate", on);
      clearTimeout(t);
    };
  }, [ch.id]);
  // 今読んでいる節：スクロールの面の上端の少し下の線を最後に越えた節。最後まで送ったら最後の節（QD-02）
  useEffect(() => {
    const box = art.current?.parentElement;
    if (!box) return;
    let frame = 0;
    let first = true;
    // 面の大きさ（読んでいた所を覚えたときの大きさ）。大きさが替わっている間は、送り量が切り詰められても読んでいた所を書き換えず、
    // 替わり終えたら覚えていた所へ戻す（iPhone でスクリーンショットを撮ると、画面の大きさが一時的に替わり、読む面が章の前の方へ飛んだ。
    // 渡辺さんの録画 2026-12-17。回転・ツールバーの出入りも同じ形。画面の原則 1）
    let size = `${box.clientWidth}x${box.clientHeight}`;
    let settle = 0;
    const back = () => {
      const h = here.current;
      const el = h ? document.getElementById(`book-${h.sec}`) : null;
      if (h && el) toSection(box, el, h.off);
    };
    const ro = new ResizeObserver(() => {
      const now = `${box.clientWidth}x${box.clientHeight}`;
      if (now === size) {
        clearTimeout(settle);
        back(); // 元の大きさに戻った：覚えていた所へ
        return;
      }
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        size = `${box.clientWidth}x${box.clientHeight}`; // 新しい大きさで落ち着いた（回転など）：その大きさで読んでいた所へ
        back();
      }, 400);
    });
    ro.observe(box);
    // 触っていないのに大きく飛んだ送りは、読んでいた所へ戻す（画面の原則 1）。iPhone でスクリーンショットを撮ると、大きさの見張りでは
    // 拾えない形で、読む面が章の頭へ飛んだ（渡辺さんの録画 2026-12-18。大きさの見張りを入れたあとも起きた）。触った・押した・
    // キーを打った直後（指を離したあとの慣性の送りを含む）と、この画面が自分で送った直後は、飛びとみなさない。
    // 確かめていないこと：Safari の「ページを検索」のように、ページの外の操作で送る飛びも戻してしまう
    // 送る操作だけを入力に数える：指で動かした（touchmove と、動かしたあとに離した touchend・慣性の送り）・ホイール・キー・
    // つまみを引く（ボタンを押したままの pointermove）。押しただけ（答えを開く・節を選ぶ）は数えない。押した直後に撮った
    // スクリーンショットの飛びを、押した操作の送りと取り違えて戻さなかった（渡辺さんの録画 2026-12-19。答えを開いてすぐ撮った）
    let lastInput = 0;
    let lastTop = box.scrollTop;
    let moved = false;
    const mark = () => {
      lastInput = performance.now();
    };
    const on: [string, (e: Event) => void][] = [
      ["touchstart", () => (moved = false)],
      ["touchmove", () => ((moved = true), mark())],
      ["touchend", () => moved && mark()],
      ["wheel", mark],
      ["keydown", mark],
      ["pointermove", (e) => (e as PointerEvent).buttons && mark()],
    ];
    for (const [k, f] of on) window.addEventListener(k, f, { passive: true, capture: true });
    const measure = () => {
      frame = 0;
      if (`${box.clientWidth}x${box.clientHeight}` !== size) return; // 大きさが替わっている間は覚え直さない
      const top = box.getBoundingClientRect().top + 24; // 節の見出しが帯のすぐ下（scroll-margin 8px）に来たら、その節
      let id: string | null = null;
      for (const s of ch.sections ?? []) {
        const el = document.getElementById(`book-${s.id}`);
        if (el && el.getBoundingClientRect().top <= top) id = s.id;
      }
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2 && ch.sections?.length)
        id = ch.sections[ch.sections.length - 1]!.id;
      // 読んでいる所（今の節の見出しから何 px 下か）を覚えておく。本文を離れるときに残す（下の、離れるときの共通の入口）
      // 章の頭（最初の節の見出しがまだ帯まで来ていない）では、最初の節の見出しから何 px 上か（負の数）で覚える。覚えないと、最初の
      // 画面に見えている参照を押して戻ったとき、章の一番上（前の移りの行き先が残っていればそこ）へ動いた（stats2-course の issue 1042）
      const at = id ?? ch.sections?.[0]?.id;
      const el = at ? document.getElementById(`book-${at}`) : null;
      here.current =
        at && el ? { sec: at, off: box.getBoundingClientRect().top - el.getBoundingClientRect().top } : null;
      saveLiveRef.current();
      // 開いた最初は必ず知らせる（前に読んだ章の節が帯に残らない。録画 2026-12-06：8.11 から目次へ戻り、章を開き直すと頭なのに帯が 8.11 のままだった）
      if (first || id !== activeRef.current) {
        first = false;
        activeRef.current = id;
        onActive(id);
      }
    };
    const onScroll = () => {
      const t = performance.now();
      const jump = Math.abs(box.scrollTop - lastTop) > box.clientHeight / 2;
      if (jump && t - lastInput > 1500 && t - sentAt > 800 && here.current) {
        back(); // 読んでいた所を覚え直さずに戻す
        lastTop = box.scrollTop;
        return;
      }
      lastTop = box.scrollTop;
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      box.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      clearTimeout(settle);
      for (const [k, f] of on) window.removeEventListener(k, f, { capture: true });
    };
  }, [ch.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 概念・単元へ寄り道するときは、今の節と節の中の位置を残してから行く（戻る ← で同じ所に戻る。QD-03）
  // 本文を離れるときの共通の入口（レビュー v0.5 の V05-03）：どの経路で離れても（章末の概念・練習・章の参照・
  // 本文の語のひと目から「ページを開く」・目次へ）、章が外れる前に、読んでいた節と節の中の位置を残す。
  // 今の履歴の項目がまだこの章なら、URL の節（bs）も今の節に書き換える（戻ると同じ所。受け身のスクロールでは書かない：QD-02）
  const keep = () => {
    const h = here.current;
    if (!h) return;
    // 章が外れるときにも呼ばれる（そのときは本文がもうないので、開閉は開け閉めのたびに覚えた所から）
    if (art.current) openRef.current = openOf(art.current);
    savePos({ ch: ch.id, sec: h.sec, off: h.off, k: myKey.current, open: openRef.current });
    const u = new URL(location.href);
    if (u.searchParams.get("b") !== ch.id) return; // もう別の項目へ移ったあと（戻る）は書かない
    u.searchParams.set("bs", h.sec);
    history.replaceState(history.state, "", u);
  };
  // この章の履歴の項目の印。App が履歴に積むのは子の効果のあとなので、少し待ってから覚える
  // （離れたときに今の項目の印を使うと、戻るで先に目次の項目へ移ったあとの印になり、目次から章を開き直すと昔の位置へ送った）
  const myKey = useRef<string | undefined>(undefined);
  const wroteBare = useRef(false); // 印を覚える前に、印なし（「章|」）で残したか
  // 今の項目に印を付けて覚える。印なしで残した分は、印つきに移す（印なしの残りは、あとで同じ章を開いた別の項目が拾う。
  // G7R2 の2件目の候補2。記録に「CH-09|」が残っていた）
  const ownKey = () => {
    if (myKey.current) return;
    if (!entryKey())
      history.replaceState({ ...(history.state as object | null), k: Math.random().toString(36).slice(2, 10) }, "");
    myKey.current = entryKey();
    if (wroteBare.current) {
      wroteBare.current = false;
      dropPos({ ch: ch.id, sec: "", off: 0 });
      saveLiveRef.current();
    }
  };
  useEffect(() => {
    const t = setTimeout(ownKey);
    return () => clearTimeout(t);
  }, [ch.id, hop]); // eslint-disable-line react-hooks/exhaustive-deps
  const keepRef = useRef(keep);
  keepRef.current = keep;
  saveLiveRef.current = () => {
    const h = here.current;
    if (!h || !art.current) return;
    openRef.current = openOf(art.current); // 画面から読んだ一覧を、離れるときに残す一覧にもする（出どころを1つに。G7R2-01）
    const k = myKey.current ?? (onOwnEntry(ch.id) ? entryKey() : undefined);
    if (!k) wroteBare.current = true;
    savePos({ ch: ch.id, sec: h.sec, off: h.off, k, open: openRef.current, live: true });
  };
  useEffect(() => () => keepRef.current(), []); // 章が外れるとき（URL を替える前。App の書き込みは子の外れのあと）
  // 読み込み直し・裏に回る（iPhone の Safari は裏に回したタブを読み込み直すことが多い）でも、読んでいた所と開いた答えを残す
  // （渡辺さん 2026-12-13 の決定。stats2-course の issue 850）。読みながらも残す（上の saveLive）ので、これは念のため。
  // 離れるときの keep と違い、読みながらの印（live）で残す（裏から戻って読み込み直さず、同じ項目のまま節を移ったときに古い位置へ送らない）
  useEffect(() => {
    const hide = () => saveLiveRef.current();
    const vis = () => {
      if (document.visibilityState === "hidden") saveLiveRef.current();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [ch.id]);
  const leave = (go: () => void) => {
    ownKey(); // 印を付ける前（開いた直後）に離れても、この項目の印で残す（G7R2 の2件目の候補1）
    keep();
    go();
  };
  const jump = (id: string) => {
    const box = art.current?.parentElement,
      el = document.getElementById(`book-${id}`);
    if (box && el) toSection(box, el, -GAP);
  };
  const onConcept = (id: string) => leave(() => goConcept(id));
  const onUnit = (id: string) => leave(() => goUnit(id));
  // 本文の章の参照（第7章）から行くときも、読んでいた所を残してから（戻ると同じ所。stats2-course の issue 723）
  const nav = useMemo(
    () => ({
      chapters: book.chapters,
      onChapter: (id: string, sec?: string, from?: string | null) => {
        // 同じ章の中の節（「7.2」。issue 1042）：参照が書いてある節そのものなら、その頭へ送るだけ（履歴に積まない）
        if (id === ch.id && sec && from === sec) return jump(sec);
        leave(() => {
          hopping.current = id === ch.id;
          // 節の境目では、画面の上端の節（keep が URL に書いた節）が行き先と同じことがある。URL が同じだと履歴に積まれず、← で
          // 押した所へ戻れないので、参照が書いてある節に書き直す（戻る位置は項目の印で決まるので、URL の節によらない）
          if (hopping.current && from && here.current?.sec === sec) {
            const u = new URL(location.href);
            u.searchParams.set("bs", from);
            history.replaceState(history.state, "", u);
          }
          goChapter(id, sec);
        });
      },
      onUnit,
      onConcept,
      onAt: (key: string) => {
        const box = art.current?.parentElement;
        const el = byKey(art.current, key);
        if (box && el) toSection(box, el, -GAP);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [book.chapters, ch.id],
  );
  const concepts = (ch.teaches ?? []).flatMap((id) => {
    const c = net?.concepts.get(id);
    return c ? [c] : [];
  });
  return (
    <BookNav.Provider value={nav}>
      <article ref={art} className={st.page} data-testid={`book-chapter-${ch.id}`}>
        {p_net(net) && <PeekHint />}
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
                    jump(s.id);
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
            {/* 保存する式の名前の手掛かり（代表値_8.2_式1.png。レビュー v0.5 の小さな気配り 1） */}
            <FormulaName.Provider value={{ base: `${ch.title}_${s.no ?? i + 1}`, n: { count: 0 } }}>
              <SecWords.Provider value={defWordsOf(s.blocks)}>
                <BookSec.Provider value={s.id}>
                  <Blocks blocks={s.blocks} practice={ch.practice} onUnit={onUnit} />
                </BookSec.Provider>
              </SecWords.Provider>
            </FormulaName.Provider>
            <SectionFormulas
              items={inlineTexOf(mdsOf(s.blocks))}
              base={`${ch.title}_${s.no ?? i + 1}`}
              render={(t) => <InlineTex tex={t} />}
            />
            {ch.sections![i + 1] && (
              <button
                type="button"
                className={st.next}
                onClick={() => {
                  const n = ch.sections![i + 1]!;
                  onSection(n.id);
                  jump(n.id);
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
        <BookToc
          ch={ch}
          name={`${chapterNo(ch.id)} ${ch.title}`}
          active={active}
          open={tocOpen}
          onClose={(to) => {
            onTocClose(to);
            if (to) {
              onSection(to); // 明示の節移動（URL の bs。受け身のスクロールではない）
              jump(to);
              // 読む焦点も移した節の見出しへ（キーボード・読み上げでもその節から読める。レビュー v0.5 の小さな気配り 3）
              const h = document.getElementById(`book-${to}`)?.querySelector<HTMLElement>("h2");
              if (h) {
                h.tabIndex = -1;
                h.focus({ preventScroll: true });
              }
            }
          }}
          onChapters={onChapters}
        />
      </article>
    </BookNav.Provider>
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
  gist: "つまり",
};

function Block({ b, practice, onUnit }: { b: BookBlock; practice?: string; onUnit: (id: string) => void }) {
  if (b.t === "md") return <Md text={b.md} />;
  if (b.t === "note")
    return (
      <p className={st.note}>
        <Inline text={b.md} />
      </p>
    );
  if (b.t === "fig")
    return <Figure src={b.src} dark={b.dark} caption={b.caption} alt={b.alt} id={b.id} w={b.w} h={b.h} />;
  if (b.t === "lab") return <Lab name={b.name} url={b.url} task={b.task} play={b.play} />;
  if (b.t === "hands") return <HandsCard data={b} />;
  if (b.t === "problem") return null;
  if (b.t === "code") return <Code lang={b.lang} code={b.code} />;
  if (b.kind === "toggle")
    return (
      <details className={st.toggle} data-testid="book-toggle">
        <summary>{b.title || "開いて読む"}</summary>
        <div className={st.toggleBody}>
          <Blocks blocks={b.blocks} practice={practice} onUnit={onUnit} />
        </div>
      </details>
    );
  if (b.kind === "def") return <DefBox b={b} practice={practice} onUnit={onUnit} />;
  return (
    <div
      className={`${st.box} ${st[`box_${b.kind}`] ?? ""}`}
      data-testid={`book-box-${b.kind}`}
      data-qid={b.kind === "check" ? b.id : undefined}
      data-at={b.kind === "gist" ? gistKey(b.title ?? "") : undefined}
    >
      {(BOX[b.kind] || b.title) && (
        <p className={`${st.boxHead} ${b.kind === "ask" ? "" : st.boxHeadRow}`}>
          {b.kind === "ask" ? (
            <Inline text={b.title ?? ""} />
          ) : (
            <>
              <span className={st.boxKind}>{BOX[b.kind] ?? b.title}</span>
              {BOX[b.kind] && b.title && b.title !== BOX[b.kind] && <span className={st.boxTitle}>{b.title}</span>}
            </>
          )}
        </p>
      )}
      <Blocks blocks={b.blocks} practice={practice} onUnit={onUnit} />
      {b.kind === "gist" && <GistLinks concept={b.concept} hands={b.hands} />}
    </div>
  );
}

/** 定義の語を隠しているか（下の帯の切り替え。章の全部の定義の囲みに効く） */
const RecallCtx = createContext(false);
/** 節の定義の囲みで定義される語（太字）。隠すときは、同じ節の表で、その語だけのセルも隠す（答えが近くの表に見えたままに
 *  ならないように。渡辺さん 2026-12-09、5.2 の尺度の表で） */
const SecWords = createContext<Set<string>>(new Set());
const plainWord = (s: string) =>
  s
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\*\*/g, "")
    .trim();
function defWordsOf(blocks: BookBlock[], inDef = false, out = new Set<string>()): Set<string> {
  for (const b of blocks) {
    if (b.t === "box") defWordsOf(b.blocks, inDef || b.kind === "def", out);
    else if (b.t === "md" && inDef) for (const m of b.md.matchAll(/\*\*([^*]+)\*\*/g)) out.add(plainWord(m[1]!));
  }
  return out;
}
const RECALL = "book-recall";

/** 隠すかどうか。この端末のこの画面の間だけ覚える（読み込み直しても同じ。画面の原則 3）。覚えられなくても使える */
function useRecall(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return sessionStorage.getItem(RECALL) === "1";
    } catch {
      return false;
    }
  });
  const set = (v: boolean) => {
    setOn(v);
    try {
      if (v) sessionStorage.setItem(RECALL, "1");
      else sessionStorage.removeItem(RECALL);
    } catch {
      /* 覚えられなくても使える */
    }
  };
  return [on, set];
}

/** 章に、隠せる語（定義の囲みの太字）があるか。なければ下の帯を出さない（押せる物だけを置く。原則 12） */
function hasDefWords(ch: BookChapter): boolean {
  const walk = (bs: BookBlock[]): boolean =>
    bs.some((b) =>
      b.t === "box" && b.kind === "def"
        ? b.blocks.some((x) => x.t === "md" && /\*\*[^*]+\*\*/.test(x.md))
        : "blocks" in b && Array.isArray(b.blocks) && walk(b.blocks as BookBlock[]),
    );
  return (ch.sections ?? []).some((s) => walk(s.blocks));
}

/** 隠した語を押して出し、送って縁にかかったら戻す（定義の囲みと、同じ節の表の語で共通。stats2-course の issue 763） */
function usePeek<T extends HTMLElement>(hidden: boolean, sel: string) {
  const box = useRef<T>(null);
  const seen = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    if (!hidden) return;
    // 端は、本文を送る面の縁（上の帯の下・下の帯の上）。語が縁にかかった所で、すっと帯に戻す（渡辺さん 2026-12-09
    // 「語は画面の端でスッと隠れるちょっとした気持ちがいいエフェクト欲しい」。画面の外で戻すと、戻ったところが見えない）。
    // 出したときに縁にかかっていた語は、一度全部が見えてから縁にかかったときに戻す（押した直後に戻さない）
    let root: HTMLElement | null = box.current?.parentElement ?? null;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const whole = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (e.intersectionRatio >= 0.99) whole.add(e.target);
          else if (!e.isIntersecting || whole.has(e.target)) {
            e.target.removeAttribute("data-shown");
            io.unobserve(e.target);
            whole.delete(e.target);
          }
        }
      },
      { root, threshold: [0, 0.99] },
    );
    seen.current = io;
    return () => {
      io.disconnect();
      seen.current = null;
      box.current?.querySelectorAll("[data-shown]").forEach((e) => e.removeAttribute("data-shown"));
    };
  }, [hidden]);
  const peek = (e: React.MouseEvent) => {
    if (!hidden) return;
    const w = (e.target as HTMLElement).closest(sel);
    if (!w || !box.current?.contains(w)) return;
    if (w.hasAttribute("data-shown")) {
      w.removeAttribute("data-shown");
      seen.current?.unobserve(w);
    } else {
      w.setAttribute("data-shown", "");
      seen.current?.observe(w);
    }
  };
  return { box, peek };
}

/** 定義の囲み。隠しているときは、定義される語（囲みの中の太字）を帯にし、押すと出す（思い出す練習。stats2-course の
 *  issue 763。渡辺さん 2026-12-09「暗記すべき所に一方的にマーキング、タップで現れる」）。
 *  出した語は、送って画面の縁にかかったら、すっと隠す（渡辺さん 2026-12-09「時間ではなくて画面外から出たら隠れる」
 *  「画面の端でスッと隠れるちょっとした気持ちがいいエフェクト」。前は押している間だけ出した）。送る指の動きで戻るので、
 *  触っていない間に画面は変わらない（原則 1）。
 *  もう一度押すと、その場で隠す。ふだんは出しておく（初めて読むときに定義が読めないと困る）。隠した語も読み上げでは読める */
function DefBox({
  b,
  practice,
  onUnit,
}: {
  b: Extract<BookBlock, { blocks: BookBlock[] }>;
  practice?: string;
  onUnit: (id: string) => void;
}) {
  const hidden = useContext(RecallCtx);
  const { box, peek } = usePeek<HTMLDivElement>(hidden, "b");
  return (
    <div
      ref={box}
      className={`${st.box} ${st.box_def} ${hidden ? st.recall : ""}`}
      data-testid="book-box-def"
      data-recall={hidden ? "" : undefined}
      onClick={peek}
    >
      <p className={`${st.boxHead} ${st.boxHeadRow}`}>
        <span className={st.boxKind}>{BOX.def}</span>
        {b.title &&
          b.title !== BOX.def &&
          // 題が定義される語そのもの（「尺度」など）なら、隠すときは題も帯にする（題に答えが見えたままにならない）
          (hidden && defWordsOf([b]).has(plainWord(b.title)) ? (
            <b className={st.boxTitle}>{b.title}</b>
          ) : (
            <span className={st.boxTitle}>{b.title}</span>
          ))}
      </p>
      <Blocks blocks={b.blocks} practice={practice} onUnit={onUnit} />
    </div>
  );
}

function Figure({
  src,
  dark,
  caption,
  alt,
  id,
  w,
  h,
}: {
  src: string;
  dark?: string;
  caption?: string;
  alt?: string;
  id: string;
  w?: number;
  h?: number;
}) {
  // 読み上げの代わりの文は、図の中の数まで言う alt を先に（表の図は説明だけでは数が伝わらない。stats2-course の issue 945 の R11）
  // 図は、ページを開いたときに全部読み込む（lazy にしない）。lazy では、送って近づくまで白い枠のまま見え、
  // 届いた所で図が出る（触っていない間に画面が変わる。画面の原則 1）。Safari の「PDF で保存」には図が1枚も写らなかった
  // （stats2-course の issue 901。2026-12-17 の iPhone の録画）。図は SVG で小さく、1章に数枚なので、先に読んでも重くない
  return (
    <figure className={st.figure} data-testid={`book-fig-${id}`}>
      <ZoomImage src={src} srcDark={dark} alt={alt ?? caption ?? id} caption={caption} w={w} h={h} />
      {caption && (
        <figcaption>
          <Inline text={caption} />
        </figcaption>
      )}
    </figure>
  );
}

/** ラボは押したときに開く（全画面。閉じると同じ所に戻る）。開かなくても本文は読める */
// ---- コピーして動く式・コード（stats2-course の issue 760。渡辺さん 2026-12-09「コピペで動く数式やコードが参考にあれば助かる」） ----
const LANG: Record<string, string> = { excel: "Excel", r: "R", python: "Python" };

/** 式・コードの塊。ふだんは閉じておき、要る人だけ開く（渡辺さん 2026-12-09「必要な人だけコードは見れるように隠しておく」。
 *  結果は本文で1回言うので、閉じたままでも読める）。行は画面の幅で折り返す（横に送らない：指で動かす面を増やさない。原則 2・13）。
 *  コピーは押したときだけ。結果の文は押した後もそのまま残す（時間で戻さない：原則 1）。
 *  読み上げの名前は「Excelの式をコピー」のように何を写すかまで言い、写せたかは同じ所で知らせる（外部レビュー 2026-12-09）。
 *  動かした結果は塊ごとに出さない（どれも同じ値になるのが前提なので、本文で1回言う。渡辺さん 2026-12-09） */
function Code({ lang, code }: { lang: string; code: string }) {
  const [msg, setMsg] = useState("");
  const name = LANG[lang] ?? lang;
  const label = lang === "excel" ? `${name}の式` : `${name}のコード`;
  return (
    <details className={st.code} data-testid="book-code">
      <summary className={st.codeHead}>{label}</summary>
      <div className={st.codeBar}>
        <button
          type="button"
          className={st.codeCopy}
          data-testid="book-code-copy"
          aria-label={`${label}をコピー`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setMsg("コピーした");
            } catch {
              setMsg("コピーできなかった。長押しで選んでコピーできる");
            }
          }}
        >
          <span className={st.codeCopyPill} aria-live="polite">
            {msg === "コピーした" ? "コピーした" : "コピー"}
          </span>
        </button>
      </div>
      <pre className={st.codeBody}>
        <code>{code}</code>
      </pre>
      {msg && msg !== "コピーした" && (
        <p className={st.codeMsg} role="status">
          {msg}
        </p>
      )}
    </details>
  );
}

/** 動く図の欄（stats2-course の issue 792）。部品で描けるモードなら「触る」で、知識ネットワークと同じページ（ScenePage）を開く。
 *  描けないモードは、移行が済むまで HTML のラボを下の面で開く（9つのモードは計算エンジンの準備待ち。issue 799） */
function Lab({ name, url, task, play }: { name?: string; url: string; task?: string; play?: ScenePlay }) {
  const [open, setOpen] = useState(false);
  // 触るのページは、開いている間の履歴の層を自分で持つ（src/ScenePage.tsx。stats2-course の issue 850）
  const native = sceneSupported(play);
  return (
    <div className={st.labCard} data-testid="book-lab" data-native={native ? "" : undefined}>
      <p className={st.labHead}>
        <Icon name="lab" size={16} />
        {native ? "触って確かめる（なくても読める）" : "値を動かして確かめる（なくても読める）"}
      </p>
      {task && (
        <p className={st.labTask}>
          <Inline text={task} />
        </p>
      )}
      {native ? (
        <button type="button" className={st.quiet} onClick={() => setOpen(true)} data-testid="book-lab-touch">
          触る
        </button>
      ) : (
        <button
          type="button"
          className={st.quiet}
          onClick={() => dispatchEvent(new CustomEvent("kn:open-lab", { detail: { url, title: name ?? "ラボ" } }))}
        >
          {name ?? "ラボ"}を開く
        </button>
      )}
      {native && open && (
        <ScenePage
          play={play!}
          kind="check"
          title={name}
          label="触る"
          testid="book-scene"
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** 教科書の「つまり」から、それを確かめる体験ノートの欄（同じ節の上）と、親の概念のページへ（stats2-course の issue 1085） */
function GistLinks({ concept, hands }: { concept?: string; hands?: string }) {
  const nav = useContext(BookNav);
  const term = useContext(TermNet)?.concepts.get(concept ?? "");
  if (!nav || (!term && !hands)) return null;
  return (
    <div className={st.gistLinks}>
      {hands && (
        <button type="button" className={st.labMeaning} onClick={() => nav.onAt(hands)} data-testid="book-gist-hands">
          体験ノートで確かめる
          <Icon name="chevron" size={14} />
        </button>
      )}
      {term && (
        <button type="button" className={st.labMeaning} onClick={() => nav.onConcept(term.id)}>
          数学的な意味：{term.name}
          <Icon name="chevron" size={14} />
        </button>
      )}
    </div>
  );
}

/** 体験ノートの欄（予想する → 動かす → つまり。stats2-course の issue 1085）。押すと全画面のページで開き、← でこの節へ戻る。
 *  「数学的な意味」は、中心の概念のページへ */
function HandsCard({ data }: { data: HandsData }) {
  const [open, setOpen] = useState(false);
  const nav = useContext(BookNav);
  const term = useContext(TermNet)?.concepts.get(data.concept);
  if (!handsSupported(data)) return null;
  return (
    <div className={st.labCard} data-testid="book-hands" data-at={data.id}>
      <p className={st.labHead}>
        <Icon name="lab" size={16} />
        体験ノート（なくても読める）
      </p>
      <p className={st.labTask}>
        <b>{data.title}</b>
        <br />
        {HANDS_LEAD}
        <br />
        <Inline text={data.task} />
      </p>
      <button type="button" className={st.quiet} onClick={() => setOpen(true)}>
        動かして確かめる
      </button>
      {term && nav && (
        <button
          type="button"
          className={st.labMeaning}
          onClick={() => nav.onConcept(term.id)}
          data-testid="book-hands-concept"
        >
          数学的な意味：{term.name}
          <Icon name="chevron" size={14} />
        </button>
      )}
      {open && (
        <HandsPage
          data={data}
          onClose={() => setOpen(false)}
          links={
            nav
              ? [
                  { label: `使い方：${data.goal}`, go: () => nav.onAt(gistKey(data.goal)) },
                  ...(term ? [{ label: `数学的な意味：${term.name}`, go: () => nav.onConcept(term.id) }] : []),
                ]
              : []
          }
        />
      )}
    </div>
  );
}

// ---- 小さな markdown（段落・**太字**・箇条書き・表・$…$・$$…$$）。HTML として差し込まず、部品で描く（数式だけ KaTeX） ----
/** 表の1行を列に分ける。[[概念の id|語]] と $…$ の中の | は列の区切りにしない
 *  （本文の語をつないだら 8.9 の表が3列から5列に崩れた。渡辺さん 2026-12-06。stats2-course の issue 723） */
export function tableCells(line: string): string[] {
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const out: string[] = [];
  let cur = "",
    link = 0,
    tex = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (body.startsWith("[[", i)) link++;
    else if (body.startsWith("]]", i) && link) link--;
    else if (c === "$") tex = !tex;
    if (c === "|" && !link && !tex) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** 小問の並び（「(1) …。(2) …。」）を、1問ずつの行に分ける。文は変えず、行の頭だけを分ける。分けないときは null。
 *  教材の決まりでは小問の番号は行頭か「。」のあとに置く（stats2-course の docs/production/03 の 4.1）ので、そこだけで分ける。
 *  「(3) (1) と (2) のうち」「(1) の平均は」のように前の問いを指す番号は、続きの番号でないか、後ろが「は・の」なので分けない。
 *  (a)(b)… の並びも同じに分ける。
 *  「(1) …か、(2) …か、を答えよ」のように1つの文に入った番号は、途中で切ると文が崩れるので、段落ごと分けない */
export type AskRow = { no?: string; text: string };
export function askRows(line: string): { lead: string; rows: AskRow[]; from: number; to: number; abc: boolean } | null {
  const cuts: { at: number; n: number; also: boolean }[] = [];
  let abc = false; // (a)(b)… の並びか。数字と文字は混ぜない（「(2) (a) …。(b) …」は (2) の中の小分けなので分けない）
  const mark = (n: number) => (abc ? `(${String.fromCharCode(96 + n)})` : `(${n})`);
  const re = /(^|。」?\s*)(また、)?\((\d{1,2}|[a-h])\)(?:\s+(?![はの])|(?=「))/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const letter = /[a-h]/.test(m[3]!);
    const n = letter ? m[3]!.charCodeAt(0) - 96 : Number(m[3]);
    const last = cuts[cuts.length - 1];
    if (!last) abc = letter;
    if (letter === abc && (!last || n === last.n + 1)) cuts.push({ at: m.index + m[1]!.length, n, also: !!m[2] });
    re.lastIndex = m.index + Math.max(1, m[0].length - 1); // 「(1) (2) …」のように続く番号も見る
  }
  const first = cuts[0];
  if (!first || (first.at > 0 && cuts.length < 2)) return null;
  const lead = line.slice(0, first.at).trim();
  const has = (s: string, n: number) => n > 0 && s.includes(`${mark(n)} `);
  if (has(lead, first.n - 1) || has(lead, first.n)) return null;
  const rows: AskRow[] = [];
  for (let i = 0; i < cuts.length; i++) {
    const c = cuts[i]!;
    const part = line.slice(c.at, cuts[i + 1]?.at).trim();
    const no = mark(c.n);
    const text = c.also ? part : part.slice(no.length).trim();
    if (has(text, c.n + 1)) return null; // 次の番号が文の途中に残る
    if ((text.split("**").length - 1) % 2 || (text.split("$").length - 1) % 2) return null; // 太字・式の途中
    rows.push(c.also ? { text } : { no, text });
  }
  return { lead, rows, from: first.n, to: cuts[cuts.length - 1]!.n, abc };
}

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
        const cells = tableCells(lines[i]!);
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
        i++;
      }
      out.push(<MdTable key={i} rows={rows} />);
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
    const ask = askRows(l);
    if (ask) {
      const at = i++;
      const rows = ask.rows;
      let to = ask.to;
      // 1問ずつ段落に分けて書いた章も、1つの並びにする（同じものは同じ見た目：原則 4）。番号が続くときだけ：例題の問い (1)〜(3) の
      // 次の段落で答えが (1) から始まるとき（5.5）は別の並びにし、段落の間を空ける（つなげると、どこから答えか分からない）
      for (;;) {
        let j = i;
        while (j < lines.length && !lines[j]!.trim()) j++;
        const next = j < lines.length ? askRows(lines[j]!) : null;
        if (!next || next.lead || next.abc !== ask.abc || next.from !== to + 1) break;
        rows.push(...next.rows);
        to = next.to;
        i = j + 1;
      }
      if (ask.lead)
        out.push(
          <p key={`${at}-lead`} className={st.p}>
            <Inline text={ask.lead} />
          </p>,
        );
      out.push(
        <div key={at} className={st.asks} data-testid="book-asks">
          {rows.map((r, k) => (
            <p key={k} className={r.no ? st.ask : st.p}>
              {r.no && <span className={st.askNo}>{r.no} </span>}
              <Inline text={r.text} />
            </p>
          ))}
        </div>,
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

/** 字の幅の見積もり（和字1、数と記号 0.6） */
const em = (t: string) => [...t].reduce((a, c) => a + (c.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0);
/** 列に入る字の数。幅 390px のスマホの1行は約 27 字。列の間のあきを引く */
const roomOf = (pct: number) => (pct / 100) * 27 - 1.6;

/** 表の計算が1行に入らないとき「80/200｜＝0.4」と＝の前で折る（＝のあとで折れると、答えだけが次の行に落ちて読めない）。
 *  ＝と答え（単位まで）が列の幅に入らないときはつながない（つなぐと「＝1000｜0通り」と数の途中で折れる。第15章） */
export function bindEq(raw: string, pct: number | undefined): string {
  return raw.replace(/＝(?=([\d約−][^、。（＝]*))/g, (eq, after: string) =>
    pct !== undefined && em(eq + after) <= roomOf(pct) ? "＝\u2060" : eq,
  );
}

/** 表の列の幅（%）。行の数がいちばん少なく済む分け方を、字の数の見積もりから選ぶ（同じなら、最初の列 42% に近い方）。
 *  合計は 100% のままなので、列が画面の外へ出ることはない（最初の列を 42% に決めておくと、短い語の列が余り、隣の列が「50/200×30/5｜0」のように数の途中で折れた） */
export function tableCols(rows: string[][]): number[] {
  const n = rows[0]!.length;
  if (n < 2 || n > 3) return [];
  const cells = rows.map((r) =>
    r.map((c) => {
      const t = c.replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, "$1").replace(/\*\*|\$|\\[a-z]+/g, "");
      return { all: em(t), run: Math.max(0, ...(t.match(/[!-~×÷−]+/g) ?? []).map(em)) }; // run＝途中で折りたくない、続いた数と記号
    }),
  );
  const cost = (w: number[]) =>
    cells.reduce(
      (sum, r) =>
        sum +
        Math.max(
          ...r.map(({ all, run }, k) => {
            const room = roomOf(w[k]!);
            return Math.ceil(all / room) + (run > room ? 3 : 0);
          }),
        ),
      0,
    );
  const base = n === 2 ? [42, 58] : [42, 29, 29];
  let best = base;
  let least = cost(base);
  let near = 0;
  for (let a = 20; a <= 60; a += 2)
    for (let b = n === 2 ? 100 - a : 20; b <= (n === 2 ? 100 - a : 80 - a); b += 2) {
      const w = n === 2 ? [a, b] : [a, b, 100 - a - b];
      const far = Math.max(...w.map((x, k) => Math.abs(x - base[k]!)));
      const c = cost(w);
      if (c < least || (c === least && far < near)) [best, least, near] = [w, c, far];
    }
  return best;
}

/** 本文の表。隠すときは、同じ節で定義される語だけのセルを帯にする（押すと出る。定義の囲みと同じ働き） */
function MdTable({ rows }: { rows: string[][] }) {
  const hidden = useContext(RecallCtx);
  const words = useContext(SecWords);
  const { box, peek } = usePeek<HTMLDivElement>(hidden, "[data-word]");
  const cols = useMemo(() => tableCols(rows), [rows]);
  const cell = (raw: string, k: number) => {
    const c = bindEq(raw, cols[k]);
    return hidden && words.has(plainWord(raw)) ? (
      <span data-word="">
        <Inline text={c} />
      </span>
    ) : (
      <Inline text={c} />
    );
  };
  return (
    <div
      ref={box}
      className={`${st.tableWrap} ${hidden ? st.recallWords : ""}`}
      // 隠した語のセルを押したときは、語の説明（語のリンク）より先に受けて、出す・隠すだけにする
      onClickCapture={(e) => {
        if (!hidden || !(e.target as HTMLElement).closest("[data-word]")) return;
        e.stopPropagation();
        e.preventDefault();
        peek(e);
      }}
      data-testid="book-table"
    >
      <table className={st.table}>
        <thead>
          <tr>
            {rows[0]!.map((c, k) => (
              <th key={k} style={cols[k] ? { width: `${cols[k]}%` } : undefined}>
                {cell(c, k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(1).map((r, k) => (
            <tr key={k}>
              {r.map((c, m) => (
                <td key={m}>{cell(c, m)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Inline({ text }: { text: string }) {
  // $…$ を先に分け、残りの **…** を太字にし、[[概念の id|語]] を本文の語にする（stats2-course の issue 723）
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((x, i) =>
        x.startsWith("$") && x.endsWith("$") && x.length > 2 ? (
          <Tex key={i} tex={x.slice(1, -1)} />
        ) : (
          <Fragment key={i}>
            {x
              .split(/\*\*(.+?)\*\*/g)
              .map((y, k) => (k % 2 ? <b key={k}>{words(y)}</b> : <Fragment key={k}>{words(y)}</Fragment>))}
          </Fragment>
        ),
      )}
    </>
  );
}

const p_net = (net: Network | null) => !!net; // 語を引ける（知識ネットワークを読めた）ときだけ案内を出す

// 文の字の「_」の下付き（f_j・x_{ij}）は、概念のページと同じ部品（subText）で <sub> にする。j のように Unicode の下付きの字がない
// 添字も、まわりの字（xᵢ）と同じ書体で出す（式の書体 $f_j$ と混ざらない。stats2-course の issue 938）
function words(text: string): ReactNode {
  // 章の参照のすぐ後ろの節の番号（[[book:CH-05|第5章]]5.5）は、参照の字に入れて1つの参照にする（押すとその節。ChapterRef）
  const p = text
    .replace(/(\[\[book:[^|\]]+\|[^\]]+)\]\](\s?\d+\.\d+)(?![\d.])/g, "$1$2]]")
    .split(/\[\[([^|\]]+)\|([^\]]+)\]\]/g);
  if (p.length === 1) return subText(text);
  return p.map((x, i) =>
    i % 3 === 1 ? (
      x.startsWith("book:") ? (
        <ChapterRef key={i} id={x.slice(5)} text={p[i + 1]!} />
      ) : (
        <TermWord key={i} id={x} text={p[i + 1]!} />
      )
    ) : i % 3 === 2 ? null : (
      <Fragment key={i}>{subText(x)}</Fragment>
    ),
  );
}

/** 節の中の文（md・note）を集める（箱の中も） */
function mdsOf(blocks: BookBlock[]): string[] {
  return blocks.flatMap((b) => (b.t === "md" || b.t === "note" ? [b.md] : b.t === "box" ? mdsOf(b.blocks) : []));
}

/** 式を描くだけ（押す・長押しの部品なし。節の文中の式の一覧で使う） */
function InlineTex({ tex }: { tex: string }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false }), [tex]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 別行の式が画面の幅に収まらないとき、右端を薄くして「右に続きがある」を見せる（stats2-course の issue 762。
 *  右が切れていても気づけなかった。画面の原則 13）。端まで送ると消える。触っていない間は変えない（原則 1：測るのは描いたときと幅が変わったときだけ） */
function useOverflowHint() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const more = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
      if (more) el.setAttribute("data-more", "");
      else el.removeAttribute("data-more");
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // 式の字（KaTeX の書体）が読み込まれると中身だけが広がり、枠の幅は変わらない。中身の大きさと書体の読み込みも見る
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    void document.fonts?.ready.then(update);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, []);
  return ref;
}

function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: display }), [tex, display]);
  return display ? (
    <DisplayTex tex={tex} html={html} />
  ) : (
    <FormulaPress tex={tex} inline>
      <span dangerouslySetInnerHTML={{ __html: html }} />
    </FormulaPress>
  );
}

function DisplayTex({ tex, html }: { tex: string; html: string }) {
  const ref = useOverflowHint();
  return (
    <FormulaPress tex={tex}>
      <div ref={ref} className={st.tex} data-testid="book-tex-display" dangerouslySetInnerHTML={{ __html: html }} />
    </FormulaPress>
  );
}
