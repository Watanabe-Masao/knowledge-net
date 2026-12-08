// 概念のページの式も、教科書・ひと目と同じ長押しで「TeX をコピー」「画像で保存」（画面の原則 4。stats2-course の issue 751、
// 渡辺さん 2026-12-08 に「知識ネットワークは今はいい」の保留を解いた）。
import { test, expect, type Page, type Locator } from "@playwright/test";
import { openTab } from "./sheet";

const at = (id: string) => `./?src=sample/stats2.json&c=${encodeURIComponent(id)}`;
const hold = async (page: Page, el: Locator) => {
  await el.scrollIntoViewIfNeeded();
  const b = (await el.boundingBox())!;
  await page.mouse.move(b.x + 12, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
};

// 確かめる対象：定義の段の式と、作業台の主役の式を長押しすると、カードが出て、見えている式の TeX を写せる。
//   作業台では、長押しを放した押しで記号・かたまりを選ばない（押す＝意味、長押し＝コピー・保存）。ふつうに押せば今までどおり選べる。
// 想定する故障：概念のページの式が包まれていない・写した TeX が見えている式と違う・長押しのあとの click でかたまりが選ばれて帯が替わる。
// 見つけ方：二項分布のページの定義の式と作業台の式を長押しし、クリップボードの中身と、帯（ws-strip）の文が長押しの前後で同じか。
// 既存との違い：book.spec は本の式、glance.spec はひと目の式。概念のページと作業台（記号を押す操作がある式）は見ていなかった
// 検出の確かめ（2026-12-08）：Detail で wrapTex を渡さないとカードが出ずに落ち、FormulaPress の onClickCapture を外すと帯が替わって落ちた
test("概念のページ：定義の式と作業台の式を長押しして TeX をコピー、長押しではかたまりを選ばない", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-binom"));
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  const peek = page.getByTestId("peek-formula");
  await hold(page, d.getByTestId("concept-def-tex"));
  await expect(peek).toBeVisible();
  await peek.getByTestId("formula-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("\\mathrm{C}_{k}");
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);

  await openTab(d, "式");
  const ws = d.getByTestId("ws-formula");
  const strip = d.getByTestId("ws-strip");
  const before = await strip.innerText();
  await hold(page, ws.locator('[data-part="2"]').first());
  await expect(peek).toBeVisible();
  await peek.getByTestId("formula-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("\\mathrm{C}_{k}");
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  expect(await strip.innerText(), "長押しでかたまりが選ばれた").toBe(before);
  await ws.locator('[data-part="2"]').first().click(); // ふつうに押せば選べる
  await expect(strip).toContainText("失敗");
});
