// データの記号を添え字で呼ぶ式（x̄＝(1/n)Σxᵢ など。stats2-course の issue 673：作業台のパターン4 の主役の式）。
// 確かめる対象：kind: data の記号を fn として x(i) と書くと、TeX は xᵢ（下付き）になり、値は env.fns の x から Σ で求まり、
//   記述統計（describe.ts）と同じ値になること。記号に印を付けても KaTeX で読めること。
// 想定する故障：x(i) と丸かっこで書く・印を付けると下付きが崩れる・Σ の i が外の値に取り込まれる・n で割るか n−1 で割るかの取り違え。
// 見つけ方：toTex の文字と KaTeX の読み、evaluate と dataMean・dataVar・unbVar の照合（fast-check）。
// 既存との違い：formula.test.ts は教材の式の見本（まだデータの式がない）。ここは新しい書き方そのもの。
import fc from "fast-check";
import katex from "katex";
import { describe, expect, it } from "vitest";
import { dataMean, dataVar, evaluate, expand, rhsOf, toTex, unbVar, validateFormula, type Formula } from "../src";

const syms: Formula["symbols"] = [
  { key: "xbar", symbol: "x̄", meaning: "平均", kind: "value" },
  { key: "x", symbol: "x", meaning: "データの値（i 番目）", kind: "data" },
  { key: "i", symbol: "i", meaning: "何番目か", kind: "index" },
  { key: "n", symbol: "n", meaning: "データの個数", kind: "value", domain: { min: 1, integer: true } },
];
const xi = { op: "fn" as const, name: "x", args: [{ sym: "i" }] };
const sumTo = (body: Formula["tree"]) => ({
  op: "sum" as const,
  var: "i",
  lower: { num: 1 },
  upper: { sym: "n" },
  args: [body],
});
// x̄＝(1/n)Σxᵢ・S²＝(1/n)Σ(xᵢ−x̄)²・s²＝(1/(n−1))Σ(xᵢ−x̄)²
const meanF: Formula = {
  symbols: syms,
  tree: { op: "eq", args: [{ sym: "xbar" }, { op: "div", args: [sumTo(xi), { sym: "n" }] }] },
};
const sq = { op: "pow" as const, args: [{ op: "sub" as const, args: [xi, { sym: "xbar" }] }, { num: 2 }] };
const varN = { op: "div" as const, args: [sumTo(sq), { sym: "n" }] };
const varN1 = { op: "div" as const, args: [sumTo(sq), { op: "sub" as const, args: [{ sym: "n" }, { num: 1 }] }] };

const env = (xs: number[]) => ({ values: { n: xs.length, xbar: dataMean(xs) }, fns: { x: (i: number) => xs[i - 1]! } });

describe("データの記号を添え字で呼ぶ式", () => {
  it("TeX は下付きの xᵢ（丸かっこにしない）。印を付けても KaTeX で読める", () => {
    expect(validateFormula(meanF)).toEqual([]);
    const t = toTex(meanF.tree, { symbols: syms });
    expect(t).toContain("x_{i}");
    expect(t).not.toContain("x(i)");
    expect(t).not.toMatch(/x\\left\(/);
    katex.renderToString(t, { throwOnError: true });
    katex.renderToString(toTex(meanF.tree, { symbols: syms, wrap: (k, s) => `\\htmlData{sym=${k}}{${s}}` }), {
      throwOnError: true,
      trust: true,
      strict: false,
    });
  });

  it("値は Σ で求まり、記述統計の平均・分散（n と n−1）と同じ", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -40, max: 40 }), { minLength: 2, maxLength: 12 }), (xs) => {
        const e = env(xs);
        expect(evaluate(rhsOf(meanF.tree), e)).toBeCloseTo(dataMean(xs), 9);
        expect(evaluate(varN, e)).toBeCloseTo(dataVar(xs), 9);
        expect(evaluate(varN1, e)).toBeCloseTo(unbVar(xs), 9);
      }),
    );
  });

  it("1段ずつの展開（計算の段）の最後は値と同じ", () => {
    const xs = [3, 5, 10];
    const steps = expand(varN1, env(xs));
    const last = steps.at(-1)!;
    expect("num" in last ? last.num : NaN).toBeCloseTo(unbVar(xs), 12);
  });

  it("Σ の i は外の i の値に取り込まれない", () => {
    const xs = [2, 4, 9];
    expect(evaluate(rhsOf(meanF.tree), { ...env(xs), values: { ...env(xs).values, i: 99 } })).toBeCloseTo(5, 12);
  });
});
