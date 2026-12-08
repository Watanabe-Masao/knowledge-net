// 式の長押し（FormulaHold）が写す TeX を、式の要素から読む（画面を持たない関数。stats2-course の issue 751）

/** \htmlData{…}{X}・\htmlClass{…}{X} などの印を外して {X} にする（作業台・式の木が記号やかたまりに付ける印）。
 *  中身を囲む波括弧は残す：\htmlData も中身を1つのまとまりとして描くので、{X} が画面に見えている式と同じ意味。
 *  括弧ごと外すと、\htmlData{sym=a}{\alpha}x が \alphax（別の命令）になった（独立レビュー 2026-12-08 の P1） */
export function stripMarks(tex: string): string {
  let t = tex;
  const re = /\\html(?:Data|Class|Id|Style)\s*\{/g;
  for (let guard = 0; guard < 1000; guard++) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    // 前が \ の \\html…（文字としての \）は印ではない
    do m = re.exec(t);
    while (m && escaped(t, m.index));
    if (!m) break;
    const end1 = closeOf(t, m.index + m[0].length); // 1つ目の {…}（印の中身）を読み飛ばす
    let i = end1;
    while (t[i] === " ") i++;
    if (end1 < 0 || t[i] !== "{") break; // 形が崩れている。ほかは触らない
    const end2 = closeOf(t, i + 1);
    if (end2 < 0) break;
    t = t.slice(0, m.index) + "{" + t.slice(i + 1, end2 - 1) + "}" + t.slice(end2);
  }
  return t;
}

/** t[i] の直前の \ が奇数個なら、t[i] は \ で文字にされている */
const escaped = (t: string, i: number) => {
  let n = 0;
  for (let j = i - 1; j >= 0 && t[j] === "\\"; j--) n++;
  return n % 2 === 1;
};

/** 開き括弧の直後 from から読み、対応する閉じ括弧の次の位置。\{・\} は数えない。閉じなければ -1 */
function closeOf(t: string, from: number): number {
  let depth = 1;
  for (let i = from; i < t.length; i++) {
    if (t[i] === "\\") {
      i++; // 次の1文字（\{・\}・\\ など）は括弧として数えない
      continue;
    }
    if (t[i] === "{") depth++;
    else if (t[i] === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** 式の要素（.katex を含む）から、写す TeX を読む。読めなければ null。
 *  1 式の木から作った印のない TeX（表示の要素の data-tex。math-lab の式・作業台が持たせる）
 *  2 なければ KaTeX が式の中に埋め込む元の TeX（MathML の annotation）。印が付いていれば外す（括弧は残す） */
export function readTex(el: Element): string | null {
  const own = el.closest("[data-tex]")?.getAttribute("data-tex");
  if (own?.trim()) return own.trim();
  const raw = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
  return raw?.trim() ? stripMarks(raw).trim() : null;
}
