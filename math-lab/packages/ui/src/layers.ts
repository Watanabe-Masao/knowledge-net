// 重ねて開いた面（全面のページ・下から開く面・図を大きく見る面）の並び。上が最後。
// Esc で閉じるのはいちばん上の1枚だけ（教科書の上にラボを開いて Esc で教科書まで閉じた：stats2-course の issue 717。
// 教科書の上のひと目を Esc で閉じると教科書まで閉じた：レビュー v0.5 の V05-04）。部品ごとに別の並びを持たない。
import { useEffect, useRef } from "react";

const stack: object[] = [];

/** 開いている間、重なりの並びに入る。Esc はいちばん上のときだけ onEscape を呼ぶ */
export function useEscapeLayer(onEscape: () => void) {
  const me = useRef({});
  const esc = useRef(onEscape);
  esc.current = onEscape;
  useEffect(() => {
    const token = me.current;
    stack.push(token);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === token) esc.current();
    };
    addEventListener("keydown", k);
    return () => {
      removeEventListener("keydown", k);
      stack.splice(stack.indexOf(token), 1);
    };
  }, []);
}

// 履歴の層：いま開いたものだけを閉じる（stats2-course の issue 721。渡辺さん 2026-12-05：「画面の『戻る』も Safari の『戻る』も、いま開いたものだけを閉じ、
// 読んでいた位置に戻す」）。ページの上に重ねて開く物（ラボ・図の拡大・ひと目・目次）は、開いたときに同じ URL の履歴を1つ積み、
// ブラウザの戻るではその1つだけを外して閉じる。画面の ← などで閉じるときは、積んだ1つを戻す（閉じたあとに履歴へ同じページが残らない）。
// URL は変えないので、下のページ（章・節の位置）はそのまま。
//
// 重ねて開いたとき（ひと目の上に目次）も、戻るで閉じるのは最後に開いた1つだけ（レビュー v0.6：Esc・戻るで目次とひと目が両方閉じた）。
// 戻るの知らせ（popstate）は開いている全部の層に届くので、層ごとに印（id）を履歴の項目に積み、戻ったあとの項目に自分の印が
// 残っていない層だけが閉じる。
//
// 前は知識ネットワークの src/useLayerHistory.ts にあり、開く側が書いた（書き忘れて、ブラウザの戻るで下のページごと閉じた所が残った。
// stats2-course の issue 850・868 の S2-05）。今は全面（FullView）・下から開く面（Sheet）・図の拡大（Lightbox）が自分で持つ。
type LayerState = { app?: boolean; layer?: boolean; layers?: string[]; depth?: number } | null;
const layersOf = (s: unknown) => (s as LayerState)?.layers ?? [];

/** 今の履歴の項目の下に、層が積んだ項目がいくつあるか（今の項目を含む。replace で受け継いだ層は数えない）。
 *  ひと目を別の層の上で開いて「開く」と、下の層の項目が残って、戻るで何も変わらない1段ができた（stats2-course の issue 868 の S2C-01）。
 *  開く側は、この数だけ戻ってから新しいページを積む */
export function layerDepth(): number {
  return (history.state as LayerState)?.depth ?? 0;
}
let seq = 0;

/** open の間、履歴を1つ積む。返す関数で閉じる（積んだ1つを戻すと、close が呼ばれる）。
 *  release：積んだ1つを戻さずに手放す（ひと目から「ページを開く」：積んだ項目をそのページで置き換える。戻すと、置き換える前に
 *  非同期の戻るが走り、開いたページの方を戻してしまう）。手放したら true。
 *  replace：開くとき、履歴を積まずに今の項目を自分の層にする（前の層が release で手放した項目を受け継ぐ。比べる相手を選ぶ面 → 2つの概念の面。
 *  積むと、戻ったときに何も変わらない1段が残る。stats2-course の issue 868） */
export function useLayerHistory(
  open: boolean,
  close: () => void,
  replace = false,
): (() => void) & { release: () => boolean } {
  const pushed = useRef(false);
  const idRef = useRef("");
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const id = `L${++seq}`;
    idRef.current = id;
    const prev = history.state as LayerState;
    const st = {
      ...prev,
      app: true,
      layer: true,
      layers: [...layersOf(prev), id],
      depth: (prev?.depth ?? 0) + (replace ? 0 : 1),
    };
    if (replace) history.replaceState(st, "");
    else history.pushState(st, "");
    pushed.current = true;
    const pop = (e: PopStateEvent) => {
      if (!pushed.current || layersOf(e.state).includes(id)) return; // 上に重ねた層の戻る：自分はまだ開いたまま
      pushed.current = false;
      closeRef.current();
    };
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      // 戻る以外で外れた（ページごと替わった）ときは、積んだ1つを残さない。今の項目の一番上が自分の印でなければ（戻るのあと・上に別の層）戻さない
      // （戻るの知らせを先に受けたほかの部品が閉じ、この知らせより先に外れることがある。ひと目を Esc で閉じると2つ戻って章まで閉じた。
      // レビュー v0.5 の V05-04）
      if (pushed.current && layersOf(history.state).at(-1) === id) {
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
      // 手放した項目は、開く側のページの項目になる。自分の印と積んだ数（depth）を項目から外す。残すと、そのページから次のひと目を
      // 「開く」とき、層がもう1段あると数えて2段戻り、1つ前のページの項目まで消した（stats2-course の issue 817 の G7R2-02）
      const st = history.state as LayerState;
      if (was && layersOf(st).at(-1) === idRef.current) {
        const rest = layersOf(st).slice(0, -1);
        const depth = Math.max(0, (st?.depth ?? 0) - 1);
        // 項目の印 k も新しくする（下のページの k を写したままだと、2つの項目が同じ印になる。教科書は k で項目を見分ける）
        const next: Record<string, unknown> = {
          ...st,
          layers: rest,
          depth,
          k: Math.random().toString(36).slice(2, 10),
        };
        if (!rest.length) {
          delete next.layer;
          delete next.layers;
          delete next.depth;
        }
        history.replaceState(next, "");
      }
      return was;
    },
  });
}
