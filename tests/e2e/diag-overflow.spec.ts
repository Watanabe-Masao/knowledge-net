// 使い捨ての調べ（stats2-course の issue 740 の第9章）：WebKit で 390px のとき、どの要素が画面の右へはみ出すか。マージしない。
import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/diag-book.json", import.meta.url).pathname, "utf8"));
for (const ch of ["CH-08", "CH-09"]) {
  test(`diag ${ch}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
    await page.route("**/stats2-labs/fig/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
    await page.goto(`./?src=sample/stats2.json&b=${ch}`);
    await page.waitForTimeout(3000);
    const r = await page.evaluate(() => {
      const W = document.documentElement.clientWidth, out: string[] = [];
      const clip = (e: Element) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflowX !== "visible" || s.position === "absolute") return true; } return false; };
      for (const e of Array.from(document.querySelectorAll("body *"))) {
        const rc = e.getBoundingClientRect();
        if (rc.right > W + 1 && rc.width > 0 && !clip(e)) out.push(`${e.tagName}.${String(e.className).slice(0, 50)} w=${Math.round(rc.width)} r=${Math.round(rc.right)} "${(e.textContent || "").slice(0, 40)}"`);
      }
      return { W, sw: document.scrollingElement!.scrollWidth, out: out.slice(0, 30) };
    });
    console.log(`DIAG ${ch} W=${r.W} scrollWidth=${r.sw}`);
    for (const o of r.out) console.log(`DIAG ${ch} ${o}`);
  });
}
