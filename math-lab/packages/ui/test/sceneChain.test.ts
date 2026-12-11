// 確かめる対象：教科書の動く図のモード chain（増減を重ねる）が、版の定義の本を Assure の束で計算して数を出す（stats2-course の issue 799 の S4）。
// 想定する故障：率を % のまま渡す（25 倍の増加になる）・率の文字の変換で −0.1 を −0.01 にする・定義の本がないのに別の計算で埋める・
//   1回目と2回目を取り違える。
// 見つけ方：教科書 6.4 の例（80パック・＋25%・−10%）を手で計算した数（途中 100・最後 90・倍率 1.125・全体 12.5%・率の和 15%・戻す率 −20%）と比べる。
//   定義の本は教材の content/definitions.yaml の stats2:scene:chain の写し（独立性：期待値は手の計算で、束とも定義とも別）。
import { describe, expect, it } from "vitest";
import { drawScene, sceneKeys } from "../src";
import { pctToRate } from "../src/SceneModesBook";

const P = (a: object, b: object) => ({ call: "P-ADD", args: [a, b] });
const one = { num: "1" };
const book = {
  definitions: [
    { id: "stats2:scene:chain:start", meaning: "最初の値", expr: { data: "x0" } },
    {
      id: "stats2:scene:chain:mid",
      meaning: "1回目のあとの値",
      expr: { call: "P-MUL", args: [{ data: "x0" }, P(one, { data: "r1" })] },
    },
    {
      id: "stats2:scene:chain:final",
      meaning: "2回目のあとの値",
      expr: { call: "P-MUL", args: [{ def: "stats2:scene:chain:mid" }, P(one, { data: "r2" })] },
    },
    {
      id: "stats2:scene:chain:factor",
      meaning: "倍率の積",
      expr: { call: "P-MUL", args: [P(one, { data: "r1" }), P(one, { data: "r2" })] },
    },
    {
      id: "stats2:scene:chain:total",
      meaning: "全体の増減率",
      expr: { call: "C-CHAIN-RATE-2", args: [{ data: "r1" }, { data: "r2" }] },
    },
    { id: "stats2:scene:chain:sum", meaning: "率の和", expr: P({ data: "r1" }, { data: "r2" }) },
    { id: "stats2:scene:chain:back", meaning: "元に戻す率", expr: { call: "C-BACK-RATE", args: [{ data: "r1" }] } },
  ],
};

describe("増減を重ねる（chain）", () => {
  it("教科書 6.4 の例を手の計算と照らす", () => {
    const d = drawScene("chain", { x0: 80, r1: 25, r2: -10 }, undefined, 3, book)!;
    const v = d.view as { rows: { text: string }[] };
    expect(v.rows.map((r) => r.text)).toEqual(["80", "100", "90"]);
    expect(Object.fromEntries(d.stats.map((s) => [s.key, s.value]))).toEqual({
      factor: "1.125",
      total: "12.5%",
      sum: "15.0%", // 全体の増減率（12.5%）と並べて比べるので同じ桁（showAligned）
      back: "−20%",
    });
  });
  it("定義の本がなければ数を出さず、理由を言う", () => {
    const d = drawScene("chain", { x0: 80, r1: 25, r2: -10 })!;
    expect(d.stats.every((s) => s.value === "—")).toBe(true);
    expect(d.label).toMatch(/求められない/);
  });
  it("% の整数を割合の文字に（浮動小数を経ない）", () => {
    expect([25, -10, 7, -50, 0, 100, -5].map(pctToRate)).toEqual(["0.25", "-0.1", "0.07", "-0.5", "0", "1", "-0.05"]);
  });
  it("版の set の項目を受け取る", () => {
    expect(sceneKeys("chain")).toEqual(expect.arrayContaining(["x0", "r1", "r2"]));
  });
});
