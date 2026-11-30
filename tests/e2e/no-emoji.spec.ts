// 実験室の場面・テーマに絵文字を出さない（画面の原則 18「絵文字は使わず、線の印にする」。stats2-course の issue 625）。
// 確かめる対象：3つの実験室（二項・値の表・標本平均）の最初の問いの入口（テーマの一覧と予測の段）と、二項の並びの「起きた」の印。
// 想定する故障：教材のデータの icon（🪙🛒🎲…）を画面がまた出す・二項の並びの成功を場面の絵文字で描く。
// 見つけ方：実験室の中の文字に絵文字（Emoji_Presentation）がないこと、二項の並びに線のチェック（hit-mark）があること。
// 既存との違い：concept-page の並びの書き出し（🛒❌）のテストは概念のページの図。これは実験室の画面。
// 検出の確かめ（2026-11-30）：ExperimentXbar のテーマの札に {t.icon} を戻すと、parts の並びで theme.icon に戻すと落ちることを見た
import { test, expect } from "@playwright/test";

const SRC = "src=sample/stats2.json";
// 色つきで出る絵文字（Emoji_Presentation）。▶ のような字の記号は対象にしない
const EMOJI = /\p{Emoji_Presentation}/u;

for (const [x, q] of [
  ["stats2:EXP-binom-p", "stats2:binom-A-01"],
  ["stats2:EXP-expect-table", "stats2:expect-A-01"],
  ["stats2:EXP-clt", "stats2:clt-A-01"],
] as const) {
  test(`${x} の入口に絵文字が出ない`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`./?${SRC}&x=${encodeURIComponent(x)}&q=${encodeURIComponent(q)}`);
    const ex = page.getByTestId("experiment");
    await expect(ex.getByRole("radio").first()).toBeVisible();
    expect(await ex.innerText()).not.toMatch(EMOJI);
  });
}

test("二項の並びの「起きた」は線のチェックで描く", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&x=stats2:EXP-binom-p&q=stats2:binom-A-01`);
  const x = page.getByTestId("experiment");
  await x
    .getByRole("radiogroup", { name: /いちばん高い所/ })
    .getByRole("radio", { name: "7 回" })
    .click();
  await x.getByRole("button", { name: "この予測で実験する" }).click();
  for (let i = 0; i < 5; i++) await x.getByTestId("exp-run-1").click();
  await expect(x.getByTestId("hit-mark").first()).toBeVisible();
  expect(await x.innerText()).not.toMatch(EMOJI);
});
