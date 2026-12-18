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

// 確かめる対象：触っていないのに読む面が大きく飛んだら、読んでいた所へ戻す（画面の原則 1）。
// 想定する故障：iPhone でスクリーンショットを撮ると、大きさの見張り（上の2つ）では拾えない形で、章の最後から章の頭へ飛んだ
//   （渡辺さんの録画 2026-12-18。第2章 2.5 から目次の所へ）。指で送った・押した直後の大きな送りまで戻すと、読む人の操作を消す。
// 見つけ方：章の最後まで送り、入力なしで scrollTop を 0 にする（飛び）。読んでいた節の見出しの位置が同じか。ホイールで大きく送ったときは、送った先のまま。
// 既存との違い：上の2つは大きさが替わる形。ここは大きさが替わらずに送り量だけが替わる形
// 検出の確かめ（2026-12-18）：BookPage の onScroll の見張り（jump の行）を外すと、1つ目の確かめで落ちることを見た
test("教科書：触っていないのに飛んだら、読んでいた所へ戻す（指で送ったときはそのまま）", async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  await expect(page.getByTestId("book-s-median")).toBeInViewport();
  const body = page.getByTestId("book-chapter-CH-08");
  await page.waitForTimeout(1700); // 開いたときの自分の送りと、開くまでの入力から離れる
  await body.evaluate(
    (e) => (window.dispatchEvent(new Event("touchmove")), (e.parentElement!.scrollTop = e.parentElement!.scrollHeight)),
  ); // 指で章の最後まで読んだ
  await page.waitForTimeout(300);
  const at = await body.evaluate((e) => e.parentElement!.scrollTop);
  await page.waitForTimeout(1700);
  await body.evaluate((e) => (e.parentElement!.scrollTop = 0)); // 触っていないのに、頭へ飛んだ
  await expect.poll(() => body.evaluate((e) => Math.round(e.parentElement!.scrollTop))).toBe(Math.round(at));
  // 指（ここではホイール）で大きく送ったときは、送った先のまま
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, -20000);
  await page.waitForTimeout(500);
  expect(await body.evaluate((e) => e.parentElement!.scrollTop)).toBeLessThan(at - 5000);
});

// 確かめる対象：押しただけ（答えを開く）の直後に、触っていないのに飛んでも、読んでいた所へ戻す（画面の原則 1）。
// 想定する故障：押した操作を送りと取り違え、押した直後に撮ったスクリーンショットの飛びを戻さない（渡辺さんの録画 2026-12-19。
//   第4章 4.1 の答えを開いてすぐ撮ると、読む面が上へ飛んだまま）。
// 見つけ方：答えを押して開き、すぐ（1.5 秒以内）入力なしで頭へ飛ばす。開いたときの所へ戻るか。
// 検出の確かめ（2026-12-19）：押しただけ（pointerdown）も入力に数える前の形に戻すと落ちることを見た
test("教科書：答えを押した直後に飛んでも、読んでいた所へ戻す", async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  const body = page.getByTestId("book-chapter-CH-08");
  const sum = body.locator("details > summary").first();
  await sum.evaluate((e) => (window.dispatchEvent(new Event("touchmove")), e.scrollIntoView({ block: "center" })));
  await page.waitForTimeout(1700);
  await sum.click(); // 押しただけ（送っていない）
  await page.waitForTimeout(200);
  const at = await body.evaluate((e) => Math.round(e.parentElement!.scrollTop));
  await body.evaluate((e) => (e.parentElement!.scrollTop = 0)); // 押した直後に、触っていないのに頭へ飛んだ
  await expect.poll(() => body.evaluate((e) => Math.round(e.parentElement!.scrollTop))).toBe(at);
});
