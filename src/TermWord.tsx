// 本文の語（stats2-course の issue 723。渡辺さん 2026-12-06：「長押しでちょっと見せる。なんだっけこれ？みたいな時に気がきくやつ」）。
// 教材の build が本文の語を [[概念の id|語]] にして書き出す。ここではそれを薄い波線の語にする。
// - 長押し＝ちょっと見る：語のそばに小さいカード（概要の図・名前・定義1文）を浮かべる。本文はそのまま。カードの外を押す・本文を送る・Esc で消える。
//   カードを押すとひと目へ
// - 押す＝ひと目（ほかの画面の語の札と同じ。画面の原則 4・10）
// - 結んだ語だけ、文字の選択と写すメニューを止める（長押しとぶつかるため。ほかの本文はこれまでどおり選べる）
// - 見えない操作なので、初めての1回だけ案内を出す（原則 13。BookPage の PeekHint）
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Network } from "./data";
import { useGlance } from "./Glance";
import { chartSvg } from "./conceptChart";
import st from "./TermWord.module.css";

/** 本文の語を引くための知識ネットワーク（BookPage が渡す）。ないときは語を普通の文字で出す */
export const TermNet = createContext<Network | null>(null);

const HOLD_MS = 450; // 長押しとみなす長さ（iOS の文字の長押しより少し短く）
const MOVE_PX = 8; // これより指が動いたら、送る操作とみなして長押しにしない
const HINT = "kn:peek-hint";

export const peekHintSeen = () => {
  try {
    return localStorage.getItem(HINT) === "1";
  } catch {
    return true; // 保存できない端末では案内を毎回出さない
  }
};
const markHintSeen = () => {
  try {
    localStorage.setItem(HINT, "1");
  } catch {
    /* 保存できなくても使える */
  }
  dispatchEvent(new Event("kn:peek-hint"));
};

export default function TermWord({ id, text }: { id: string; text: string }) {
  const net = useContext(TermNet);
  const glance = useGlance();
  const c = net?.concepts.get(id);
  const [peek, setPeek] = useState<DOMRect | null>(null);
  const el = useRef<HTMLSpanElement>(null);
  const hold = useRef<{ t: number; x: number; y: number; done: boolean } | null>(null);
  if (!c) return <>{text}</>; // 知識ネットワークにない語（未接続）は普通の文字
  const start = (x: number, y: number) => {
    const h = { t: 0, x, y, done: false };
    h.t = window.setTimeout(() => {
      h.done = true;
      setPeek(el.current!.getBoundingClientRect());
      markHintSeen();
    }, HOLD_MS);
    hold.current = h;
  };
  const cancel = () => {
    if (hold.current && !hold.current.done) clearTimeout(hold.current.t);
  };
  return (
    <>
      <span
        ref={el}
        className={st.word}
        role="button"
        tabIndex={0}
        data-testid={`term-${id}`}
        aria-label={`${text}（押すとひと目、長押しでちょっと見る）`}
        onPointerDown={(e) => start(e.clientX, e.clientY)}
        onPointerMove={(e) => {
          const h = hold.current;
          if (h && !h.done && Math.hypot(e.clientX - h.x, e.clientY - h.y) > MOVE_PX) cancel();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()} // 長押しのメニュー（Android・パソコンの右押し）を出さない
        onClick={(e) => {
          if (hold.current?.done) {
            // 長押しのあとの押し上げは、ひと目を開かない
            hold.current = null;
            e.preventDefault();
            return;
          }
          hold.current = null;
          glance?.(id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") glance?.(id);
          if (e.key === " ") {
            e.preventDefault();
            setPeek(el.current!.getBoundingClientRect());
          }
        }}
      >
        {text}
      </span>
      {peek && (
        <Peek
          id={id}
          name={c.name}
          short={c.short}
          chart={c.chart}
          at={peek}
          onClose={() => setPeek(null)}
          onOpen={() => {
            setPeek(null);
            glance?.(id);
          }}
        />
      )}
    </>
  );
}

function Peek({
  id,
  name,
  short,
  chart,
  at,
  onClose,
  onOpen,
}: {
  id: string;
  name: string;
  short?: string;
  chart?: Parameters<typeof chartSvg>[0];
  at: DOMRect;
  onClose: () => void;
  onOpen: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => (chart ? chartSvg(chart)?.svg : null), [chart]);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // 語の下に出す。下に入らなければ上。横は画面の中に収める（16px の余白）
  useLayoutEffect(() => {
    const r = card.current!.getBoundingClientRect();
    const below = at.bottom + 8;
    const top = below + r.height <= innerHeight - 8 ? below : Math.max(8, at.top - 8 - r.height);
    const left = Math.min(Math.max(16, at.left + at.width / 2 - r.width / 2), innerWidth - 16 - r.width);
    setPos({ top, left });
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
    const t = setTimeout(() => {
      addEventListener("pointerdown", down, true);
      addEventListener("scroll", onClose, true);
    }); // 長押しを放した指で、すぐに消さない
    addEventListener("keydown", key, true);
    return () => {
      clearTimeout(t);
      removeEventListener("pointerdown", down, true);
      removeEventListener("scroll", onClose, true);
      removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  return createPortal(
    <div
      ref={card}
      className={st.peek}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden", top: 0, left: 0 }}
      role="dialog"
      aria-label={`${name}をちょっと見る`}
      data-testid={`peek-${id}`}
    >
      <button type="button" className={st.peekBody} onClick={onOpen}>
        {svg && <span className={st.fig} dangerouslySetInnerHTML={{ __html: svg }} />}
        <span className={st.name}>{name}</span>
        {short && <span className={st.short}>{short}</span>}
        <span className={st.more}>押すとくわしく</span>
      </button>
    </div>,
    document.body,
  );
}

/** 初めての1回だけの案内（原則 13）。長押しを一度使うと消える */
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
      <span className={st.hintWord}>波線の語</span>は、長押しでちょっと見られる（押すとくわしく）。
      <button type="button" className={st.hintX} aria-label="案内を閉じる" onClick={markHintSeen}>
        ×
      </button>
    </p>
  );
}
