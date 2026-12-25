// 確かめる対象：画面の上の帯（← と題のある帯）の字が選べないこと。本文の字は選べるままなこと（stats2-course の issue 507）。
// 想定する故障：帯の部品に data-bar を付け忘れる・base.css の指定が消えて、長押しで ← や題の字が選ばれ、選んだ印が残る（渡辺さん
//   2026-12-25 の iPhone の画面の録画）。逆に、指定が広がりすぎて本文まで選べなくなる。
// 見つけ方：帯の題をダブルタップと同じダブルクリックで押し、選ばれた字を読む（印の有無ではなく、選んだ結果を見る）。
//   iPhone の長押しそのものは、ここでは起こせない（実機で見る）。
// 既存との違い：formula-hold は式の字だけを見る。帯の字の選択を見るテストはなかった。
// 検出の確かめ（2026-12-25）：base.css の [data-bar] の指定を外すと、5つの画面の全部で落ちることを見た。
import { test, expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openTab } from "./sheet";

const SRC = "src=sample/stats2.json";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url), "utf8"));

async function picked(page: Page, el: Locator) {
  await page.evaluate(() => getSelection()?.removeAllRanges());
  await el.dblclick({ position: { x: 12, y: 8 } });
  return page.evaluate(() => getSelection()?.toString().trim() ?? "");
}

const screens: [string, (page: Page) => Promise<Locator>][] = [
  [
    "教科書の章",
    async (page) => {
      await page.goto(`./?${SRC}&b=CH-08&bs=s-mean`);
      return page.getByTestId("book-head-sec");
    },
  ],
  [
    "章の節の目次",
    async (page) => {
      await page.goto(`./?${SRC}&b=CH-08&bs=s-mean`);
      await page.getByTestId("book-toc-open").click();
      return page.getByTestId("book-toc-panel").getByText(/^第8章/);
    },
  ],
  [
    "単元のページ",
    async (page) => {
      await page.goto(`./?${SRC}&u=${encodeURIComponent("stats2:U14")}`);
      return page.getByTestId("fullview").locator("header").getByText(/^U14/);
    },
  ],
  [
    "概念のページ",
    async (page) => {
      await page.goto(`./?${SRC}&c=stats2%3ATERM-binom`);
      return page.getByTestId("detail").locator("header h2");
    },
  ],
  [
    "関係のページ",
    async (page) => {
      await page.goto(`./?${SRC}&c=stats2%3ATERM-binom`);
      await openTab(page, "関係");
      await page.getByTestId("edge-list").getByRole("button").first().click();
      return page.getByTestId("edge-panel").getByTestId("edge-back").locator("xpath=following-sibling::*[1]/b");
    },
  ],
];

test.beforeEach(async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.setViewportSize({ width: 390, height: 844 });
});

for (const [name, open] of screens)
  test(`上の帯の字は選ばれない：${name}`, async ({ page }) => {
    const title = await open(page);
    await expect(title).toBeVisible();
    expect(await picked(page, title)).toBe("");
  });

test("本文の字は選べる：教科書の章", async ({ page }) => {
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mean`);
  const h = page.locator("#book-s-mean h2, #book-s-mean h3").first();
  await expect(h).toBeVisible();
  expect(await picked(page, h)).not.toBe("");
});
