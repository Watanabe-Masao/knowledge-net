// URL に持つ状態（stats2-course #142：保存と復元を同じ状態の定義から作る）。
// 書き込み（toUrl）と、最初の読み込み・ブラウザの「戻る」（fromUrl）は、どちらもこの1つの定義を使う。項目を足すときはここだけを直す。
// ?b=教科書の章（toc＝目次） &bs=章の節 ?c=選んだ概念 &view=around|path|all &x=実験室 &q=実験室の問い（テーマ体系の id。概念から問いを直接開く） &cards=記録カード &g=分類 &lv=分類のページの並べ方（list|map。正方形は付けない） &t=タブ（探索は付けない） &u=単元のページ（issue 596） &m=関係図で選んだ語（issue 599）
export type View = "around" | "path" | "all"; // フォーカス（まわり）・経路（前提をさかのぼる）・俯瞰（全体）
export type Tab = "explore" | "learn" | "lab" | "problems";
/** 分類のページの並べ方（stats2-course #228）：正方形（ふだん）・一覧・地図 */
export type Layout = "grid" | "list" | "map";
export const TAB_IDS: Tab[] = ["explore", "learn", "lab", "problems"];

export type UrlState = {
  sel: string | null;
  view: View;
  exp: string | null;
  q: string | null;
  cards: string | null;
  group: string | null;
  layout: Layout;
  tab: Tab;
  /** 単元のページ（路線図の単元の見出しから。stats2-course の issue 596） */
  unit: string | null;
  /** 関係図のページで選んでいる語（?m=。押すとひと目。概念のページは開かない。issue 599） */
  pick: string | null;
  /** 教科書の章（?b=CH-08。toc＝目次）と節（?bs=s-2）。読む入口（stats2-course の issue 717） */
  book: string | null;
  bsec: string | null;
};

export const readView = (p: URLSearchParams): View =>
  p.get("view") === "all"
    ? "all"
    : p.get("view") === "path" || (p.get("trace") === "1" && p.get("c"))
      ? "path"
      : p.get("view") === "around" || p.get("c")
        ? "around"
        : "all";
export const readTab = (p: URLSearchParams): Tab =>
  p.get("x") ? "lab" : (TAB_IDS.find((t) => t === p.get("t")) ?? "explore");

/** URL から状態を作る（最初の読み込みと「戻る」） */
export function fromUrl(p: URLSearchParams): UrlState {
  return {
    sel: p.get("c"),
    view: readView(p),
    exp: p.get("x"),
    q: p.get("q"),
    cards: p.get("cards"),
    group: p.get("g"),
    layout: p.get("lv") === "list" ? "list" : p.get("lv") === "map" ? "map" : "grid",
    tab: readTab(p),
    unit: p.get("u"),
    pick: p.get("m"),
    book: p.get("b"),
    bsec: p.get("b") ? p.get("bs") : null,
  };
}

/** 状態を URL に書く（ほかの項目 src・embed などは残す）。意味のない組み合わせは書かない：見方は概念を選んでいるとき、カードは実験室のとき、タブは探索でも実験室でもないとき */
export function toUrl(s: UrlState, base: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base);
  const set = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
  set("c", s.sel);
  set("view", s.sel ? s.view : null);
  set("cmp", null); // 比較は2つの概念のページに入った（前の URL の cmp は消す）
  set("trace", null);
  set("x", s.exp);
  set("q", s.exp ? s.q : null);
  set("cards", s.exp ? s.cards : null);
  set("g", s.group);
  set("lv", s.group && s.layout !== "grid" ? s.layout : null); // 選んでいても残す（戻る・進むで関係図のまま。画面の原則 3）
  set("t", s.tab === "explore" || s.exp ? null : s.tab);
  set("u", s.unit);
  set("m", s.pick);
  set("b", s.book);
  set("bs", s.book ? s.bsec : null);
  return p;
}
