// 確かめる対象：教科書の表の1行を列に分ける（stats2-course の issue 723）。
// 想定する故障：本文の語のつなぎ [[id|語]] や式 $…$ の中の | を列の区切りと読み、列が増えて表が崩れる
//   （2026-12-06、8.9 の表が3列から5列になった。渡辺さんが公開版で見つけた）。
// 見つけ方：つないだ語・式を含む行の列の数と中身。検出の確かめ：区切りを素朴な split("|") に戻すと落ちる
import { describe, expect, it } from "vitest";
import { tableCells } from "../../src/BookPage";

describe("教科書の表の列", () => {
  it("つないだ語の中の | で列を分けない", () => {
    expect(tableCells("| データの操作 | [[stats2:TERM-mean|平均]] | [[stats2:TERM-median|中央値]] |")).toEqual([
      "データの操作",
      "[[stats2:TERM-mean|平均]]",
      "[[stats2:TERM-median|中央値]]",
    ]);
  });
  it("式の中の | で列を分けない・前後の縦線は落とす", () => {
    expect(tableCells("| 絶対値 | $|x-a|$ | 2 |")).toEqual(["絶対値", "$|x-a|$", "2"]);
  });
  it("区切りの行もそのまま列にする", () => {
    expect(tableCells("| --- | --- | --- |")).toEqual(["---", "---", "---"]);
  });
});
