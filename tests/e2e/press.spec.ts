// 確かめる対象：教科書の読む面で、押せる物は全部、押している間に「押した」と分かる返事を出す（沈む。文の中の語・リンクは色を敷く）。
//   決まりは docs/decisions.md「使う動き」（押すと少し沈む）。仕組みは math-lab の base.css の押せる物の共通の指定。
// 想定する故障：部品ごとに沈む指定を書いていたため、書き忘れた部品（目次を開く・語を隠す・答えの開け閉め・次の章・図を大きく見る・
//   案内を閉じる）は押しても何も変わらず、押したか分からなかった（渡辺さん 2026-12-19）。新しい部品を足したときも同じことが起きる。
// 見つけ方：部品の一覧を手で持たず、画面にある押せる物（button・summary・リンク・role=button。図の中を除く）を種類（タグと
//   最初のクラス）ごとに1つずつ拾い、押さえたまま変形か地の色を読む。足した部品は一覧に書かなくても拾われる。
// 既存のテストとの違い：hold.spec.ts は長押し（data-hold）の手触りだけを見る。ふつうに押した返事を見るテストはなかった。
// 検出の確かめ（2026-12-19）：base.css の共通の指定を外すと、目次を開く・語を隠す・答え・次の章などで落ちることを見た。
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const SRC = "src=sample/stats2.json";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url), "utf8"));

test("教科書：押せる物は全部、押している間に沈む（文の中の語・リンクは色を敷く）", async ({ page }) => {
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.route("**/stats2-labs/fig/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200'/>",
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-review`);
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  // 種類ごとに1つ：見えていて押せる物（無効のものと図の中を除く）
  const kinds = await page.evaluate(() => {
    const seen = new Map<string, string>();
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>('button, summary, a[href], [role="button"]')) {
      if (el.closest("svg") || (el as HTMLButtonElement).disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const k = `${el.tagName.toLowerCase()}.${el.classList[0] ?? ""}`;
      if (seen.has(k)) continue;
      el.dataset.pressProbe = String(n);
      seen.set(k, String(n++));
    }
    return [...seen.entries()];
  });
  expect(kinds.length, "拾えた押せる物の種類").toBeGreaterThan(5);
  const silent: string[] = [];
  const pressed: string[] = [];
  for (const [kind, id] of kinds) {
    const el = page.locator(`[data-press-probe="${id}"]`);
    // 読む面は触らずに大きく飛んだ送りを戻すので、指の動きを起こしてから送る（BookPage の見張り）
    await el.evaluate((e) => (window.dispatchEvent(new Event("touchmove")), e.scrollIntoView({ block: "center" })));
    const box = await el.boundingBox();
    // 上に別の面が重なって押せない物（読む面の下の路線図など）は除く
    const top = await el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!hit && e.contains(hit);
    });
    if (!box || !top) continue;
    pressed.push(kind);
    const rest = await el.evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200); // 沈む動き（--dur-press）が済むまで
    const shown = await el.evaluate((e, rest) => {
      const s = getComputedStyle(e);
      // 沈みは scale の値（base.css）。部品が自分の変形で沈める形も数える
      const sink =
        (s.scale !== "none" && parseFloat(s.scale) < 1) || (s.transform !== "none" && new DOMMatrix(s.transform).a < 1);
      return sink || (s.display.startsWith("inline") && !s.display.includes("-") && s.backgroundColor !== rest);
    }, rest);
    // 離す前に押さえを外へずらし、押した操作（開く・移る）を起こさない
    await page.mouse.move(0, 0);
    await page.mouse.up();
    if (!shown) silent.push(kind);
  }
  expect(pressed.length, "押せた種類").toBeGreaterThan(5);
  expect(silent, "押しても返事のない物").toEqual([]);
});
