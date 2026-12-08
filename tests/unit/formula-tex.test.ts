// 式の長押しが写す TeX（src/formulaTex.ts の stripMarks。stats2-course の issue 751）。
import { describe, expect, it } from "vitest";
import katex from "katex";
import { toTex, type FormulaNode, type FormulaSymbol } from "../../math-lab/packages/engine/src";
import { stripMarks } from "../../src/formulaTex";
import formulas from "../../math-lab/packages/engine/test/fixtures/stats2-formulas.json";

// 式の意味（MathML）。元の TeX を写した annotation は比べない（印の有無で違うのは当然）
const mathml = (t: string) =>
  katex
    .renderToString(t, {
      output: "mathml",
      throwOnError: true,
      strict: false,
      trust: (c) => c.command === "\\htmlData",
    })
    .replace(/<annotation[^>]*>[\s\S]*?<\/annotation>/, "");

// 確かめる対象：印（\htmlData{…}{X}）を外した TeX が、画面に見えていた式と同じ意味を保つ。
// 想定する故障：中身を囲む括弧まで外して命令の区切りが壊れる（\htmlData{sym=a}{\alpha}x → \alphax）・\{ \} を括弧として数えて対応がずれる。
// 見つけ方：決まった例と、教材の全部の式（式の見本）。全部の式では、木のない式のための「印を外す」道（フォールバック）を確かめる。
//   期待値は印の所を波括弧で囲んだ TeX（ふだん写す印のない TeX は data-tex で、ここの対象ではない）。印を付けて描いた MathML と、外したあとの MathML が同じか
//   （KaTeX の MathML は \htmlData を出さないので、意味が同じなら同じ）。期待値は式の木から作り、外す関数の結果とは別に求める。
// 既存との違い：formula-hold.spec は画面の式が TeX を持つか・写せるかを見る。ここは写した TeX の中身
// 検出の確かめ（2026-12-08）：括弧ごと外す前の形に戻すと、例の \alphax と、全部の式の MathML の比べで落ちた
describe("stripMarks：印を外しても、見えている式と同じ意味", () => {
  it("中身の括弧を残す（命令の区切りを壊さない）", () => {
    expect(stripMarks("\\htmlData{sym=a}{\\alpha}x")).toBe("{\\alpha}x");
    expect(stripMarks("\\htmlData{part=1}{\\htmlData{sym=n}{n}p}")).toBe("{{n}p}");
  });
  it("\\{ \\} は括弧として数えない", () => {
    expect(stripMarks("\\left\\{\\htmlData{sym=x}{x\\}}\\right\\}")).toBe("\\left\\{{x\\}}\\right\\}");
  });
  it("形の崩れた印は触らない", () => {
    expect(stripMarks("\\htmlData{sym=a}")).toBe("\\htmlData{sym=a}");
  });
  it("教材の全部の式で、印を付けた式と外した式の MathML が同じ", () => {
    let n = 0;
    for (const f of formulas as { id: string; tree?: FormulaNode; symbols?: FormulaSymbol[] }[]) {
      if (!f.tree) continue;
      const symbols = f.symbols ?? [];
      const marked = toTex(f.tree, { symbols, wrap: (k, t) => `\\htmlData{sym=${k}}{${t}}` });
      const plain = toTex(f.tree, { symbols, wrap: (_k, t) => `{${t}}` });
      expect(stripMarks(marked), f.id).toBe(plain);
      expect(mathml(stripMarks(marked)), f.id).toBe(mathml(marked));
      n++;
    }
    expect(n).toBeGreaterThanOrEqual(60); // 木のある式（2026-12-08 は 70）
  });
});
