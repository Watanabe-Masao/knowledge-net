// 確かめる対象：文に出る概念の名前を拾う termsIn（ひと目の入口。stats2-course #593）。
// 想定する故障：短い名前が長い名前の中で先に当たる（「分散」と「分散分析」の両方が出る、または短い方だけ）・自分の名前が札に出る・
//   同じ語が何度も出る・文の順でない。
// 見つけ方：教材の見本の名前で、長い名前を含む文・自分を含む文・2回出る文を与え、拾った id と順を見る（期待値は手で書いた id。名前の表から作らない）。
// 既存との違い：ほかのテストは画面の上で札が出るかを見る。ここは拾い方そのもの
// 検出の確かめ（2026-11-24）：名前を長い順に並べる sort を外すと、1つ目で落ちることを見た
import { describe, expect, it } from "vitest";
import { merge, termsIn, wordsFor } from "../../src/data";
import { sampleV2 } from "../support/sample";

const { net } = merge([{ id: "stats2", data: sampleV2() }]);
const name = (id: string) => net.concepts.get(id)!.name;

describe("termsIn", () => {
  it("長い名前を先に当て、短い名前を中で重ねて拾わない", () => {
    expect(name("stats2:TERM-anova")).toBe("分散分析");
    expect(termsIn(net, "分散分析と分散を比べる")).toEqual(["stats2:TERM-anova", "stats2:TERM-var"]);
  });
  it("自分は除き、同じ語は1回、文の順", () => {
    expect(termsIn(net, "分散は期待値から求め、期待値と分散を使う", "stats2:TERM-var")).toEqual(["stats2:TERM-expect"]);
  });
  it("空の文は空", () => {
    expect(termsIn(net, undefined)).toEqual([]);
  });
});

// 確かめる対象：教材が文ごとに決めた札（概念の words。型 v2 の改訂24。stats2-course の issue 934）を使う wordsFor。
// 想定する故障：決めた札があるのに字の一致でも拾う（母集団の定義の「範囲」が統計量の〈範囲〉に結ばれたまま）・自分や画面にない id が
//   押せない札になる・欄が空のとき字の一致に戻る（教材が「札なし」と決めた文に札が出る）・決めた札がない教材で札が消える。
// 見つけ方：「範囲」を含む文に、範囲を含まない決めた札を与え、返る id を見る。空の欄・ない id・自分・words のない場合も与える。
// 既存との違い：上は字の一致そのもの。ここは決めた札が字の一致に勝つことと、戻る条件
// 検出の確かめ（2026-12-17）：wordsFor の先頭を「常に termsIn」にすると、上の3つが落ちることを見た
describe("wordsFor", () => {
  const text = "結論を広げたい範囲で、個体の集まり";
  it("決めた札があれば字の一致で拾わない", () => {
    expect(termsIn(net, text)).toContain("stats2:TERM-range");
    expect(wordsFor(net, [["stats2:TERM-individual"]], text)).toEqual(["stats2:TERM-individual"]);
  });
  it("欄が空なら札なし（字の一致に戻らない）", () => {
    expect(wordsFor(net, [[]], text)).toEqual([]);
    expect(wordsFor(net, [undefined], text)).toEqual([]);
  });
  it("自分・画面にない id・重なりは外し、欄の順につなぐ", () => {
    expect(
      wordsFor(
        net,
        [
          ["stats2:TERM-var", "stats2:TERM-x-none"],
          ["stats2:TERM-expect", "stats2:TERM-var", "stats2:TERM-sd"],
        ],
        text,
        "stats2:TERM-sd",
      ),
    ).toEqual(["stats2:TERM-var", "stats2:TERM-expect"]);
  });
  it("決めた札がない教材は、字の一致のまま", () => {
    expect(wordsFor(net, undefined, text)).toEqual(termsIn(net, text));
  });
});
