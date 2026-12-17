// 教材が決めた語の札（概念・単元の words。型 v2 の改訂24。stats2-course の issue 934）を、札を出す全部の文が使うか。
// 確かめる対象：概念のページの5か所（つまりと定義・原理・例・反例・誤解）、ひと目、単元の「分かるようになること」。
// 想定する故障：どこか1か所が words を読まずに字の一致（termsIn）のまま（母集団の定義の「範囲」が統計量の〈範囲〉に結ばれたのと同じ取り違えが、
//   その文にだけ残る）。札を出す文を新しく足したときに、words を渡し忘れる。
// 見つけ方：見本の分散（文が多く、字の一致なら札が何枚も出る）の words の全部の欄を、文に出ない1語（最頻値）にする。ページの札が全部その語で、
//   札を出す文の数だけあるかを見る。ひと目と単元も同じ形で見る。
// 既存との違い：tests/unit/termsIn.test.ts は札の決め方（wordsFor）そのもの。ここは画面の全部の入口がそれを通るか
// 検出の確かめ（2026-12-17）：Detail.tsx の例の Words から set を外すと1つ目が、Glance.tsx の札を termsIn に戻すと2つ目が落ちることを見た
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const S = "stats2:TERM-mode"; // 最頻値：分散の文には出ない
const T = "stats2:TERM-var";
const KEYS = ["gist", "short", "definition", "correspondence", "principle", "example", "counterexample"];

type Raw = {
  concepts: { id: string; misconceptions?: unknown[]; words?: unknown }[];
  course: { units: { id: string; goal?: string; words?: unknown }[] };
};
function withWords(): Raw {
  const raw = JSON.parse(readFileSync("public/sample/stats2.json", "utf8")) as Raw;
  const all = (c: Raw["concepts"][number], id: string) =>
    (c.words = {
      ...Object.fromEntries(KEYS.map((k) => [k, [id]])),
      misconceptions: (c.misconceptions ?? []).map(() => [id]),
    });
  all(raw.concepts.find((c) => c.id === T)!, S);
  all(raw.concepts.find((c) => c.id === S)!, T);
  for (const u of raw.course.units) if (u.goal) u.words = { goal: [S] };
  return raw;
}
async function serve(page: Page) {
  const raw = withWords();
  await page.route("**/sample/stats2.json", (r) => r.fulfill({ json: raw }));
}
const ids = (page: Page, scope: string, prefix: string) =>
  page
    .getByTestId(scope)
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")!));

test("概念のページ：words があれば、どの文の下の札も字の一致で拾わない", async ({ page }) => {
  await serve(page);
  await page.goto(`./?src=sample/stats2.json&c=${encodeURIComponent(T)}`);
  await expect(page.getByTestId("detail")).toBeVisible();
  await expect(page.getByTestId(`word-${S}`).first()).toBeAttached();
  const got = await ids(page, "detail", "word-");
  expect(new Set(got), "words にない札が出た（その文は字の一致のまま）").toEqual(new Set([`word-${S}`]));
  // 札を出す文：つまりと定義・原理・例・反例・誤解の組の数
  const raw = withWords().concepts.find((c) => c.id === T)!;
  expect(got.length).toBe(4 + (raw.misconceptions?.length ?? 0));
});

test("ひと目と単元：words があれば、字の一致で拾わない", async ({ page }) => {
  await serve(page);
  await page.goto(`./?src=sample/stats2.json&c=${encodeURIComponent(T)}`);
  await page.getByTestId(`word-${S}`).first().click();
  const g = page.getByTestId("glance");
  await expect(g).toBeVisible();
  expect(await ids(page, "glance", "glance-term-")).toEqual([`glance-term-${T}`]);

  await page.goto(`./?src=sample/stats2.json&u=stats2:U14`);
  const u = page.getByTestId("unit-goal");
  await expect(u).toBeVisible();
  expect(new Set(await ids(page, "unit-goal", "word-"))).toEqual(new Set([`word-${S}`]));
});
