// 質的データの図（場面のモード qual。教材の統計図ラボの qual と同じ約束。stats2-course の issue 696）。
// 確かめる対象：同じ度数から、棒・円・帯・パレート図を描き、いちばん多い分類・食品の割合と中心角・上位2つの割合を出すこと。
// 想定する故障：割合を合計で割らない・中心角を 360 で掛けない・パレート図を多い順に並べない・度数を動かしても図が変わらない
//   （状態の n.0 の項目を読み損ねる）・教材の版の項目（kind・n）を受け取らない。
// 見つけ方：手で求めた値（45・25・15・10・5：食品 45%・中心角 162°・上位2つ 70%）と比べる。パレート図の棒の高さが多い順か、
//   累積の % が 100% で終わるかを図の文字で見る。食品を 0 にしたとき、いちばん多いが日用品に変わるかを見る。
// 既存との違い：中心角・帯の幅の正しさは draw.test で見る。ここは場面が状態を図と数にする所。
import { describe, expect, it } from "vitest";
import { drawScene, sceneKeys } from "../src";

const stat = (d: ReturnType<typeof drawScene>, k: string) => d!.stats.find((s) => s.key === k)!.value;
const svgOf = (d: ReturnType<typeof drawScene>) => (d!.view as { svg: string }).svg;

describe("質的データの図（qual）", () => {
  it("45・25・15・10・5：いちばん多いのは食品 45%、中心角 162°、上位2つ 70%", () => {
    const d = drawScene("qual", { kind: "bar", n: [45, 25, 15, 10, 5] })!;
    expect([stat(d, "topName"), stat(d, "share:0"), stat(d, "angle:0"), stat(d, "top2")]).toEqual([
      "食品（45%）",
      "45%",
      "162°",
      "70%",
    ]);
  });
  it("円・帯・パレート図に切り替わる。パレート図は多い順で、累積は 100% で終わる", () => {
    const n = [10, 40, 5, 30, 15];
    expect(svgOf(drawScene("qual", { kind: "pie", n }))).toContain("日用品 40件（40%）");
    expect(svgOf(drawScene("qual", { kind: "band", n }))).toMatch(/>40%</);
    const par = svgOf(drawScene("qual", { kind: "pareto", n }));
    const names = [...par.matchAll(/>(食品|日用品|衣料|家電|その他)</g)].map((m) => m[1]);
    expect(names).toEqual(["日用品", "家電", "その他", "食品", "衣料"]);
    expect([...par.matchAll(/>(\d+)%</g)].map((m) => Number(m[1])).at(-1)).toBe(100);
  });
  it("食品を 0 にすると、いちばん多いは日用品。教材の版の項目 kind・n を受け取る", () => {
    expect(stat(drawScene("qual", { kind: "bar", n: [0, 25, 15, 10, 5] }), "topName")).toBe("日用品（45.5%）");
    expect(sceneKeys("qual")).toEqual(expect.arrayContaining(["kind", "n"]));
    // 度数を渡さない版（解説の set が空）は初めの度数（45・25・15・10・5）で描く
    expect(stat(drawScene("qual", { kind: "pie" }), "angle:0")).toBe("162°");
  });
  it("度数が全部 0 なら図を描かず、数は「—」（円は合計 0 で描けない。つまみを全部 0 にしても止まらない）", () => {
    for (const kind of ["bar", "pie", "band", "pareto"]) {
      const d = drawScene("qual", { kind, n: [0, 0, 0, 0, 0] })!;
      expect(stat(d, "share:0")).toBe("—");
    }
  });
});
