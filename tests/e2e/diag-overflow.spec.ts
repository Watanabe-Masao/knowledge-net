// 使い捨ての調べ（stats2-course の issue 740 の第9章）：WebKit で 390px のとき、どの要素が画面の右へはみ出すか。マージしない。
import { test, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { readFileSync } from "node:fs";
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/diag-book.json", import.meta.url).pathname, "utf8"));
for (const ch of ["CH-08", "CH-09"]) for (const w of [390, 320]) for (const mob of [false, true]) {
  test(`diag ${ch} ${w} ${mob}`, async ({ browser }) => {
    const ctx = await browser.newContext(mob ? { ...devices["iPhone 13"], viewport: { width: w, height: 844 }, baseURL: "http://localhost:4173/" } : { viewport: { width: w, height: 844 }, baseURL: "http://localhost:4173/" });
    const page = await ctx.newPage();
    await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
    await page.route("**/stats2-labs/fig/**", (r) => { const f = new URL("./fixtures/diag-fig/" + r.request().url().split("/fig/")[1].split("?")[0], import.meta.url).pathname; return existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }); });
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
    const pw = await page.evaluate(() => { const g = document.querySelector('[class*="_page_"]'); return g ? Math.round(g.getBoundingClientRect().width) : -1; });
    console.log(`DIAG ${ch} w=${w} mob=${mob} page=${pw} W=${r.W} scrollWidth=${r.sw}`);
    for (const o of r.out) console.log(`DIAG ${ch} ${w} ${mob} ${o}`);
    await ctx.close();
  });
}
