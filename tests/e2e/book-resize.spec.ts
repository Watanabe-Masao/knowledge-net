// 確かめる対象：教科書の読む面が、画面の大きさが一時的に替わっても、読んでいた所のまま（画面の原則 1）。
// 想定する故障：iPhone でスクリーンショットを撮ると、読む面が章の前の方へ飛ぶ（渡辺さんの録画 2026-12-17。撮るときに画面の大きさが
//   一時的に替わり、読む面の送り量が縮んだ高さで切り詰められ、戻っても切り詰められたまま）。回転・ツールバーの出入りも同じ形。
// 見つけ方：第8章の途中の節まで送り、画面をとても高く（中身が全部入る）してから元に戻す。読んでいた節の見出しの位置が同じか。
// 既存との違い：book.spec の「戻ると同じ所」は寄り道（ページの行き来）。ここはページを替えずに大きさだけが替わる
// 検出の確かめ（2026-12-17）：BookPage の大きさの見張り（ResizeObserver）を入れる前の版では、2つとも落ちることを見た
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SRC = "src=sample/stats2.json";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url), "utf8"));

test("教科書：画面の大きさが一時的に替わっても、読んでいた所のまま", async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  const sec = page.getByTestId("book-s-median");
  await expect(sec).toBeInViewport();
  const body = page.getByTestId("book-chapter-CH-08");
  await body.evaluate((e) => (e.parentElement!.scrollTop += 300)); // 節の途中まで読んだ
  await page.waitForTimeout(200);
  const before = await sec.evaluate((e) => e.getBoundingClientRect().top);
  const h = await body.evaluate((e) => e.scrollHeight);
  await page.setViewportSize({ width: 390, height: h + 2000 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => sec.evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBe(Math.round(before));
});

// 大きさが替わったまま落ち着いた（回転）ときも、読んでいた節の同じ所（節の見出しから同じ px 下）が面の上端に来る
test("教科書：回転して大きさが替わったままでも、読んでいた節のまま", async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  const sec = page.getByTestId("book-s-median");
  await expect(sec).toBeInViewport();
  const body = page.getByTestId("book-chapter-CH-08");
  const gap = () =>
    sec.evaluate((e) =>
      Math.round(e.parentElement!.parentElement!.getBoundingClientRect().top - e.getBoundingClientRect().top),
    );
  await body.evaluate((e) => (e.parentElement!.scrollTop += 300));
  await page.waitForTimeout(200);
  const before = await gap();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(gap, { timeout: 3000 }).toBe(before);
});
