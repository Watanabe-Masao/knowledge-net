// 本文の語（stats2-course の issue 723。渡辺さん 2026-12-06：「長押しでちょっと見せる。なんだっけこれ？みたいな時に気がきくやつ」）。
// 教材の build が本文の語を [[概念の id|語]] にして書き出す。ここではそれを薄い波線の語にする。
// - 長押し＝ちょっと見る：語のそばに小さいカード（概要の図・名前・定義1文）を浮かべる。本文はそのまま。カードの外を押す・本文を送る・Esc で消える。
//   カードを押すとひと目へ
// - 押す＝ひと目（ほかの画面の語の札と同じ。画面の原則 4・10）
// - 結んだ語だけ、文字の選択と写すメニューを止める（長押しとぶつかるため。ほかの本文はこれまでどおり選べる）
// - 見えない操作なので、初めての1回だけ案内を出す（原則 13。BookPage の PeekHint）
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { lead, type BookChapter, type Network } from "./data";
import { useGlance } from "./Glance";
import { chartSvg } from "./conceptChart";
import st from "./TermWord.module.css";

/** 本文の語を引くための知識ネットワーク（BookPage が渡す）。ないときは語を普通の文字で出す */
export const TermNet = createContext<Network | null>(null);

export const HOLD_MS = 450; // 長押しとみなす長さ（iOS の文字の長押しより少し短く）
export const MOVE_PX = 8; // これより指が動いたら、送る操作とみなして長押しにしない
const HINT = "kn:peek-hint";

export const peekHintSeen = () => {
  try {
    return localStorage.getItem(HINT) === "1";
  } catch {
    return true; // 保存できない端末では案内を毎回出さない
  }
};
// 長押しを使ったら、次に章を開いたときから案内を出さない。今の案内はその場では消さない
// （消すと本文が上にずれ、浮かべたカードと語が離れる。送りの位置の補正は、Safari では 27.0 から）
const markHintSeen = (now = false) => {
  try {
    localStorage.setItem(HINT, "1");
  } catch {
    /* 保存できなくても使える */
  }
  if (now) dispatchEvent(new Event("kn:peek-hint"));
};

/** 長押し（HOLD_MS・指が MOVE_PX 動いたらやめる）。式の長押し（FormulaPress）と語で同じ（画面の原則 10） */
export function useHold(onLong: () => void) {
  const h = useRef<{ t: number; x: number; y: number; done: boolean } | null>(null);
  const cancel = () => {
    if (h.current && !h.current.done) clearTimeout(h.current.t);
  };
  return {
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        const v = { t: 0, x: e.clientX, y: e.clientY, done: false };
        v.t = window.setTimeout(() => {
          v.done = true;
          onLong();
        }, HOLD_MS);
        h.current = v;
      },
      onPointerMove: (e: React.PointerEvent) => {
        const v = h.current;
        if (v && !v.done && Math.hypot(e.clientX - v.x, e.clientY - v.y) > MOVE_PX) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(), // 長押しのメニュー（Android・パソコンの右押し）を出さない
    },
    /** 直前の押し上げが長押しのあとか（1回だけ答える） */
    wasLong: () => {
      const long = !!h.current?.done;
      h.current = null;
      return long;
    },
  };
}

/** 波線の語の部品：長押しでちょっと見る（peek）、押すと tap。本文の語（概念）と章の参照で同じ働き（画面の原則 10） */
function Wavy({
  text,
  testid,
  label,
  peek,
  onTap,
}: {
  text: string;
  testid: string;
  label: string;
  peek: (close: () => void) => ReactNode;
  onTap: () => void;
}) {
  const [at, setAt] = useState<DOMRect | null>(null);
  const el = useRef<HTMLSpanElement>(null);
  const hold = useHold(() => {
    setAt(el.current!.getBoundingClientRect());
    markHintSeen();
  });
  const close = () => setAt(null);
  return (
    <>
      <span
        ref={el}
        className={st.word}
        role="button"
        tabIndex={0}
        data-testid={testid}
        aria-label={`${text}（${label}）`}
        {...hold.handlers}
        onClick={(e) => {
          if (hold.wasLong()) {
            e.preventDefault(); // 長押しのあとの押し上げは、押したことにしない
            return;
          }
          onTap();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") onTap();
          if (e.key === " ") {
            e.preventDefault();
            setAt(el.current!.getBoundingClientRect());
          }
        }}
      >
        {text}
      </span>
      {at && (
        <Peek
          testid={`peek-${testid.replace(/^(term|ref)-/, "")}`}
          label={text}
          at={at}
          anchor={el.current!}
          onClose={close}
        >
          {peek(close)}
        </Peek>
      )}
    </>
  );
}

export default function TermWord({ id, text }: { id: string; text: string }) {
  const net = useContext(TermNet);
  const glance = useGlance();
  const c = net?.concepts.get(id);
  const svg = useMemo(() => (c?.chart ? chartSvg(c.chart)?.svg : null), [c?.chart]);
  // 定義1文（short）のない語は定義の文で（説明を書いた語の一部は short を持たない。読書の観察 2026-12-07：空のカードが出た）
  const line = c ? lead(c) : undefined;
  if (!c) return <>{text}</>; // 知識ネットワークにない語（未接続）は普通の文字
  return (
    <Wavy
      text={text}
      testid={`term-${id}`}
      label="押すとひと目、長押しでちょっと見る"
      onTap={() => glance?.(id)}
      peek={(close) => (
        <button
          type="button"
          className={st.peekBody}
          onClick={() => {
            close();
            glance?.(id);
          }}
        >
          {svg && <span className={st.fig} dangerouslySetInnerHTML={{ __html: svg }} />}
          <span className={st.name}>{c.name}</span>
          {line && <span className={st.short}>{line}</span>}
          <span className={st.more}>押すとくわしく</span>
        </button>
      )}
    />
  );
}

/** 章の参照（「第7章」。stats2-course の issue 723）。押すとその章へ（まだ書いていない章は目次へ）。
 *  節の番号まで書いた参照（「第5章5.5」）は、その節へ（issue 507）。同じ章の中の節の番号だけの参照（「7.2」。教材の build が印を付ける）も同じ（issue 1042）。番号の節が章になければ、番号は字のまま、章だけをつなぐ。
 *  長押しは章の名前と、準備中なら今どの単元で学べるか */
export function ChapterRef({ id, text }: { id: string; text: string }) {
  const nav = useContext(BookNav);
  const from = useContext(BookSec);
  const net = useContext(TermNet);
  const ch = nav?.chapters.find((c) => c.id === id);
  if (!nav || !ch) return <>{text}</>;
  const planned = ch.status === "planned";
  const [, chText, no] = /^(.*?)(\s?\d+\.\d+)$/.exec(text) ?? [text, text, ""];
  const sec = no ? ch.sections?.find((s) => s.no === no.trim()) : undefined;
  if (no && !sec)
    return (
      <>
        <ChapterRef id={id} text={chText!} />
        {no}
      </>
    );
  const go = () => (planned ? nav.onChapter("toc") : nav.onChapter(id, sec?.id, from));
  // 準備中の章：教える概念の最初の単元（同じ内容を今学べる所）
  const units = planned
    ? [...new Set((ch.teaches ?? []).flatMap((t) => net?.concepts.get(t)?.units?.slice(0, 1) ?? []))]
    : [];
  return (
    <Wavy
      text={text}
      testid={`ref-${id}`}
      label={
        planned ? "準備中。押すと目次、長押しでちょっと見る" : `押すとその${sec ? "節" : "章"}、長押しでちょっと見る`
      }
      onTap={go}
      peek={(close) => (
        <div className={st.peekBody}>
          <span className={st.name}>
            {chText || `第${Number(id.replace(/^CH-/, ""))}章`} {ch.title}
          </span>
          {sec && (
            <span className={st.short}>
              {sec.no} {sec.title}
            </span>
          )}
          {planned ? (
            <>
              <span className={st.short}>準備中。{units.length ? "いまは単元のページで同じ内容を学べる。" : ""}</span>
              {units.map((u) => (
                <button
                  key={u}
                  type="button"
                  className={st.unit}
                  onClick={() => {
                    close();
                    nav.onUnit(u);
                  }}
                >
                  {net?.units.get(u)?.title ? `${u.replace(/^[^:]+:/, "")} ${net.units.get(u)!.title}` : u}
                </button>
              ))}
            </>
          ) : (
            <button
              type="button"
              className={st.unit}
              onClick={() => {
                close();
                go();
              }}
            >
              {sec ? "この節を開く" : "この章を開く"}
            </button>
          )}
        </div>
      )}
    />
  );
}

/** 章の参照のための教科書の並びと行き先（BookPage の章が渡す。寄り道は読んでいた所を残してから） */
export const BookNav = createContext<{
  chapters: BookChapter[];
  /** from：押した参照が書いてある節 */
  onChapter: (id: string, section?: string, from?: string | null) => void;
  onUnit: (id: string) => void;
  /** 概念のページへ（体験ノートの欄の「数学的な意味」から） */
  onConcept: (id: string) => void;
  /** この章の中の、教科書の「つまり」の枠・体験ノートの欄へ送る */
  onAt: (key: string) => void;
} | null>(null);

/** 参照が書いてある節（画面の上端で読んでいる節とは、節の境目で違うことがある） */
export const BookSec = createContext<string | null>(null);

export function Peek({
  testid,
  label,
  at,
  anchor,
  onClose,
  children,
}: {
  testid: string;
  label: string;
  at: DOMRect;
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // 開いた物より上に重ねる。ふつうは下から開く面（55）より下（53）だが、ひと目（60）の中の式から開いたときは
  // ひと目の下に隠れて押せなかった（渡辺さん 2026-12-08 の実機確認から、ひと目の式も長押しにしたときに見つけた）
  const [z] = useState(() => {
    let top = 53;
    for (let p: HTMLElement | null = anchor; p; p = p.parentElement) {
      const zi = parseInt(getComputedStyle(p).zIndex, 10);
      if (!Number.isNaN(zi)) top = Math.max(top, zi + 1);
    }
    return top;
  });
  // 語の下に出す。下に入らなければ上。横は画面の中に収める（16px の余白）。
  // 中身があとで伸びたとき（コピーを断られて TeX の欄が出た）も置き直す（制作システム v1.0 の 09 R-03：伸びた分が画面の下へはみ出した）
  useLayoutEffect(() => {
    const place = () => {
      const r = card.current!.getBoundingClientRect();
      const below = at.bottom + 8;
      const top = below + r.height <= innerHeight - 8 ? below : Math.max(8, at.top - 8 - r.height);
      const left = Math.min(Math.max(16, at.left + at.width / 2 - r.width / 2), innerWidth - 16 - r.width);
      setPos((p) => (p && p.top === top && p.left === left ? p : { top, left }));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(card.current!);
    return () => ro.disconnect();
  }, [at]);
  // 外を押す・本文を送る・Esc で消える（触ったときだけ画面が変わる。原則 1）
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    // 本文を送ったら消す。ただし図の読み込みなどで語が数 px ずれただけでは消さない（語が 12px 以上動いたら送ったとみなす）
    const scroll = () => {
      if (Math.abs(anchor.getBoundingClientRect().top - at.top) > 12) onClose();
    };
    const t = setTimeout(() => {
      addEventListener("pointerdown", down, true);
      addEventListener("scroll", scroll, true);
    }); // 長押しを放した指で、すぐに消さない
    addEventListener("keydown", key, true);
    return () => {
      clearTimeout(t);
      removeEventListener("pointerdown", down, true);
      removeEventListener("scroll", scroll, true);
      removeEventListener("keydown", key, true);
    };
  }, [onClose, anchor, at]);
  return createPortal(
    <div
      ref={card}
      className={st.peek}
      style={pos ? { top: pos.top, left: pos.left, zIndex: z } : { opacity: 0, top: 0, left: 0, zIndex: z }} // 測る前も焦点は置ける（visibility: hidden では置けない）
      role="dialog"
      aria-label={`${label}をちょっと見る`}
      data-testid={testid}
    >
      {children}
    </div>,
    document.body,
  );
}

/** 初めての1回だけの案内（原則 13）。× で消える。長押しを一度使うと、次に開いたときから出さない */
export function PeekHint() {
  const [seen, setSeen] = useState(peekHintSeen);
  useEffect(() => {
    const on = () => setSeen(true);
    addEventListener("kn:peek-hint", on);
    return () => removeEventListener("kn:peek-hint", on);
  }, []);
  if (seen) return null;
  return (
    <p className={st.hint} data-testid="peek-hint">
      <span className={st.hintText}>
        <span className={st.hintWord}>波線の語</span>は、長押しでちょっと見られる（押すとくわしく）。式は長押しで TeX
        のコピーと画像の保存。
      </span>
      <button type="button" className={st.hintX} aria-label="案内を閉じる" onClick={() => markHintSeen(true)}>
        ×
      </button>
    </p>
  );
}
