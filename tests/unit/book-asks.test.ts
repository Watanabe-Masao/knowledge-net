// 確かめる対象：小問の並び「(1) …。(2) …。」を1問ずつの行に分ける所（src/BookPage.tsx の askRows）。
// 想定する故障：前の問いを指す番号（「(3) (1) と (2) のうち」「(1) の平均は」）や関数の値（f(3)）で切れる・1つの文の途中で切れる・
//   分けたときに文の字が落ちる。
// 見つけ方：実際の本文の形ごとの分かれ方と、見本の教科書の全部の段落で、分けた行をつなぐと元の文に戻るか。
// 検出の確かめ（2026-12-29）：番号が続きかどうかを見ない形にすると1つ目、「、(2)」が残る段落を止めない形にすると2つ目で落ちることを見た
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askRows } from "../../src/BookPage";

const nos = (s: string) => askRows(s)?.rows.map((r) => r.no ?? "－");

describe("教科書の小問の並び", () => {
  it("行頭と「。」のあとの続きの番号だけで分け、前の問いを指す番号では分けない", () => {
    expect(
      askRows("4店が母集団である。(1) 平均を求めよ。(2) 2店の平均を求めよ。(3) (1) と (2) のうち、変わるのはどれか。"),
    ).toEqual({
      lead: "4店が母集団である。",
      rows: [
        { no: "(1)", text: "平均を求めよ。" },
        { no: "(2)", text: "2店の平均を求めよ。" },
        { no: "(3)", text: "(1) と (2) のうち、変わるのはどれか。" },
      ],
      from: 1,
      to: 3,
      abc: false,
    });
    expect(nos("(1) 5個。(2) 3個。(3) 変わるのは (2) の平均。(1) の平均は変わらない。")).toEqual(["(1)", "(2)", "(3)"]);
    expect(nos("(1) 言える。(2) 言えない。(1) のように直す。")).toEqual(["(1)", "(2)"]);
    expect(nos("(1) 5個。(2) 3個。(1) と同じ値ではない。")).toEqual(["(1)", "(2)"]);
    // 「また、(4)」は文の途中の番号なので、番号を外に出さず、行だけを替える
    expect(nos("(1) 選ぶ。(2) 並べる。また、(3) 説明を直せ。")).toEqual(["(1)", "(2)", "－"]);
  });
  it("(a)(b) の並びも分け、小問の中の (a)(b) と、式の (a) では分けない", () => {
    expect(nos("代表値を選べ。(a) 年収を伝える。(b) 合計を見積もる。(c) 「9割は○分以内」と案内する。")).toEqual([
      "(a)",
      "(b)",
      "(c)",
    ]);
    expect(nos("(2) (a) nで割って5.6。(b) n−1で割って7。")).toEqual(["(2)"]);
    expect(askRows("(b)・(c)・(d) が正しい。(a) は取り違えている。")).toBeNull();
    expect(askRows("書き下すと8である。L(a) の値が変わる。")).toBeNull();
  });
  it("1つの文に入った番号・範囲を指す番号・関数の値では分けない", () => {
    expect(
      askRows("この表で、(1) 行の合計、(2) 列の合計、(3) 総数を答えよ。(4) 和が等しいことを確かめよ。"),
    ).toBeNull();
    expect(askRows("区切る。(1) 度数、(2) 割合を求めよ。(3) 比べよ。")).toBeNull();
    expect(askRows("(1) 度数、(2) 割合を求めよ。(3) 比べよ。")).toBeNull();
    expect(askRows("(1)〜(4) は、記述か推測か。")).toBeNull();
    expect(askRows("送料が決まる。f(3) は、fと3の掛け算か。")).toBeNull();
    expect(askRows("(2) の割合は、合わせた割合と違う。")).toBeNull();
  });
  it("見本の教科書の全部の段落で、分けても文の字が1つも落ちない", () => {
    const book = JSON.parse(readFileSync(new URL("../e2e/fixtures/book-stats2.json", import.meta.url), "utf8"));
    let n = 0;
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (!x || typeof x !== "object") return;
      for (const [k, v] of Object.entries(x)) {
        if (k === "md" && typeof v === "string")
          for (const l of v.split("\n")) {
            const a = askRows(l);
            if (!a) continue;
            n++;
            const joined = a.lead + a.rows.map((r) => (r.no ?? "") + r.text).join("");
            expect(joined.replace(/\s/g, "")).toBe(l.replace(/\s/g, ""));
          }
        else walk(v);
      }
    };
    walk(book);
    expect(n).toBeGreaterThan(10); // 見本に小問の並びがあること（なければこの確かめは空）
  });
});
