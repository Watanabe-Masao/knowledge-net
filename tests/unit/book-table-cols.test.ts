import { describe, expect, it } from "vitest";
import { tableCols } from "../../src/BookPage";

// 確かめる対象：教科書の表の列の幅の分け方（tableCols）。
// 想定する故障：短い語の列が幅を余らせ、隣の列の数が途中で折れる（第16章「50/200×30/50」）／合計が 100% を超えて画面の外へ出る。
// 見つけ方：数の続きが入る幅になったかと、合計を見る。検出の確かめ：いつも 42・29・29 を返すようにすると、1つ目が落ちる。
describe("教科書の表の列の幅", () => {
  it("続いた数が折れない幅を、短い語の列から分ける", () => {
    const w = tableCols([
      ["問いの言葉", "考え方", "計算"],
      ["会員で、買った客", "全員を分母にする。50/200×30/50でも同じ", "30/200＝0.15"],
    ]);
    expect((w[1]! / 100) * 27 - 1.6).toBeGreaterThanOrEqual("50/200×30/50".length * 0.6);
    expect(w.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("つないだ語の id は字の数に入れず、どの列も 20% より細くしない", () => {
    expect(tableCols([["[[stats2:TERM-very-long-identifier-name|語]]", "値"]])).toEqual([42, 58]);
    const w = tableCols([["語", "とても長い説明がここに入り、何行にもなる。".repeat(6), "数"]]);
    expect(Math.min(...w)).toBeGreaterThanOrEqual(20);
    expect(w.reduce((a, b) => a + b, 0)).toBe(100);
  });
});
