// 確かめる対象：教科書の本文の字の下付き（f_j・x_{ij}）を、概念のページと同じ部品（subText）で <sub> にして出すか（stats2-course の issue 938）。
// 想定する故障：本文の字の「f_j」がそのまま「_」付きで出る（原本を $…$ から字に戻したあと、j だけが式の書体になるか、「_」が見える）・
//   本文の語（[[…]]）の前後や表の中だけ下付きにならない・下付きでない「_」（geometric_mean）まで下げる。
// 見つけ方：第8章の最初の本文に、語の前後・太字の中・表のセルに下付きを入れ、<sub> の字と、文に「_」が残らないかを見る。
// 既存との違い：math-lab の subText の単体テストは読み方そのもの。ここは教科書の本文の全部の道（段落・太字・語の間・表）がそれを通るか
// 検出の確かめ（2026-12-17）：BookPage の words() の2つの道（語のない文・語のある文）の subText を1つずつ外すと、どちらも落ちることを見た
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SRC = "src=sample/stats2.json";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url), "utf8"));

test("教科書：本文の字の下付きは <sub> で出し、「_」を残さない", async ({ page }) => {
  const book = structuredClone(BOOK);
  const ch = book.chapters.find((c: { id: string }) => c.id === "CH-08");
  const sec = ch.sections[0];
  sec.blocks.unshift(
    {
      t: "md",
      md: "重み f_j を掛けて足す。**行ごとに x_{ij}** を数え、[[stats2:TERM-mean|平均]]の y_j と比べる。geometric_mean は変えない。",
    },
    { t: "md", md: "| 行 | 値 |\n| --- | --- |\n| j | z_j |" },
  );
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: book }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=${sec.id}`);
  const body = page.getByTestId("book-chapter-CH-08");
  const p = body.locator("p", { hasText: "重み" }).first();
  await expect(p).toBeVisible();
  expect(await p.locator("sub").allTextContents()).toEqual(["j", "ij", "j"]);
  await expect(p).not.toContainText("f_j");
  await expect(p).toContainText("geometric_mean");
  const cell = body.locator("td", { hasText: "z" }).first();
  expect(await cell.locator("sub").allTextContents()).toEqual(["j"]);
});
