// 候補の教科書を読書画面で確かめる共通スモーク（stats2-course の issue 741。章制作システム v1.0 の 05 の 3）。
// 確かめる対象：教材の build が書き出した教科書（out/site/book/stats2.json）の、書いた全部の章（draft・published）が、この画面で
//   章・節の直リンクで開け、見出し・式・表・図が崩れずに読めること。
// 想定する故障：新しい章を足したとき、第8章の見本（fixtures）だけを見るテストでは気づかない壊れ方
//   （展開し忘れた {{…}}・[[…]]、式の書き間違い、表の列のずれ、図の大きさ w・h の欠け、横へのはみ出し、節の直リンクが別の所を開く）。
// 見つけ方：入力の章ごとに、390px で開き、生成物の側の節・図の一覧と画面を突き合わせる。どの章にも共通の契約だけを見る
//   （章ごとの例題・語・図の読みやすさは、章の検証票で人・独立のレビューが見る。05 の 3 の 4）。
// 既存との違い：book.spec.ts は第8章の見本で操作（戻る・目次・式・ひと目）を確かめる。ここは操作でなく、入力の全部の章の形を確かめる。
// 入力：BOOK_JSON（教材の生成物の道筋）。FIG_DIR（教材の out/site/fig）があれば実物の図を返す。どちらもなければ見本（fixtures）で走る。
//   教材の側は build/screen_tests.sh から渡す（まだ公開していないブランチの生成物で走る）。
// 検出の確かめ（2026-12-07）：教材の生成物を壊した入力（{{val:…}} の残り・表の1行に列を1つ足す・図の w を消す・式を {} の閉じ忘れにする）で、
//   それぞれこのテストが落ち、壊さない入力では通ることを見た（壊した入力は使い捨て。リポジトリに置かない）。
import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = "src=sample/stats2.json";
const BOOK_PATH = process.env.BOOK_JSON ?? new URL("./fixtures/book-stats2.json", import.meta.url).pathname;
const FIG_DIR = process.env.FIG_DIR;
type Sec = { id: string; title: string; blocks: unknown[] };
type Ch = { id: string; title: string; status: string; sections?: Sec[] };
const BOOK = JSON.parse(readFileSync(BOOK_PATH, "utf8")) as { chapters: Ch[] };
const written = BOOK.chapters.filter((c) => c.status !== "planned" && c.sections?.length);

/** 生成物の中の図（id・w・h）を集める */
function figsOf(blocks: unknown[]): { id: string; w?: number; h?: number }[] {
  return blocks.flatMap((b) => {
    const x = b as { t: string; id?: string; w?: number; h?: number; blocks?: unknown[] };
    return x.t === "fig" ? [{ id: x.id!, w: x.w, h: x.h }] : x.blocks ? figsOf(x.blocks) : [];
  });
}

test("候補の教科書：書いた章が1つ以上ある", () => {
  expect(written.length).toBeGreaterThan(0);
});

for (const ch of written) {
  test(`候補の教科書：${ch.id} の章・節の直リンク・見出し・式・表・図`, async ({ page }) => {
    await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
    await page.route("**/stats2-labs/center/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>lab</p>" }));
    await page.route("**/stats2-labs/fig/**", (r) => {
      const name = decodeURIComponent(new URL(r.request().url()).pathname.split("/").pop()!);
      const f = FIG_DIR && join(FIG_DIR, name);
      return f && existsSync(f)
        ? r.fulfill({ contentType: "image/svg+xml", body: readFileSync(f) })
        : r.fulfill({
            contentType: "image/svg+xml",
            body: "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200'/>",
          });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`./?${SRC}&b=${ch.id}`);
    const view = page.getByTestId(`book-chapter-${ch.id}`);
    await expect(view).toBeVisible();
    const secs = ch.sections!;
    // 節：生成物の全部の節が、題を見出しにして並ぶ
    for (const s of secs) await expect(view.getByTestId(`book-${s.id}`).locator("h2")).toContainText(s.title);
    // 展開し忘れ・式の書き間違い
    // （式の中の TeX は数えない：KaTeX は元の TeX を読み上げ用に持つ）
    const left = await view.evaluate((v) => {
      const c = v.cloneNode(true) as HTMLElement;
      c.querySelectorAll(".katex").forEach((k) => k.remove());
      return (c.textContent ?? "").match(/.{0,20}(\{\{|\}\}|\[\[|\]\]).{0,20}/g) ?? [];
    });
    expect(left).toEqual([]);
    await expect(view.locator(".katex-error")).toHaveCount(0);
    // 表：どの行も見出しと同じ列の数（語の結びの | で列が割れない）
    const bad = await view.locator("table").evaluateAll((ts) =>
      ts.flatMap((t, i) => {
        const n = t.querySelector("tr")?.children.length ?? 0;
        return [...t.querySelectorAll("tr")].some((r) => r.children.length !== n) ? [i] : [];
      }),
    );
    expect(bad).toEqual([]);
    // 図：生成物の図は全部出て、場所をとる大きさ（w・h）を持つ
    const figs = secs.flatMap((s) => figsOf(s.blocks));
    for (const f of figs) {
      expect(f.w && f.h, `${f.id} に w・h がない`).toBeTruthy();
      await expect(view.getByTestId(`book-fig-${f.id}`)).toHaveCount(1);
    }
    // 横へはみ出さない（ページも、章の中の要素も）
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(390);
    const wide = await view.evaluate((v) =>
      [...v.querySelectorAll<HTMLElement>("p, li, h2, figure, .katex-display")]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
        .map((e) => e.tagName),
    );
    expect(wide).toEqual([]);
    // 節の直リンク：最後の節を開くと、その節の見出しが画面の上の方に来る
    const last = secs.at(-1)!;
    await page.goto(`./?${SRC}&b=${ch.id}&bs=${last.id}`);
    const h = page.getByTestId(`book-${last.id}`).locator("h2");
    await expect(h).toBeVisible();
    await expect.poll(async () => (await h.boundingBox())!.y).toBeLessThan(844 / 2);
  });
}
