// 事象と確率の実験室（model: prob。kn-experiment の改訂22。stats2-course の issue 680）。
// 確かめる対象：問いごとの照らしが予測で聞いた条件の理論（events.ts の式）から決まり、観察で条件を動かしても変わらないこと、
//   取った割合のタイルが同じ条件の理論と並び、揺れの範囲の行（同じ記録なら「最大で」、別々に起こすなら余事象）が出ること、
//   条件を端まで動かしても落ちないこと（雨の割合 0.1・0.9、1日だけ、k＝5）、図の字の実寸。
// 想定する故障：照らしの選び肢と答えがずれる・観察のつまみで照らしが変わる・傘の日が 0 で割る・
//   2つの町を同じ乱数で起こして「別々」と書く・排反を独立と表示する。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、教材の定義の写し（tests/fixtures/prob-lab.json）を足す。
//   問いごとに予測 → 取る → 観察を通す。
// 既存との違い：engine の events.test.ts は式と起こし方。ここは画面の問いの流れ。
import { readFileSync } from "node:fs";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const DEF = JSON.parse(readFileSync(new URL("../fixtures/prob-lab.json", import.meta.url), "utf8"));
const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-prob");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    d.experiments = [...(d.experiments ?? []).filter((e: { id: string }) => e.id !== DEF.id), DEF];
    await r.fulfill({ json: d });
  });
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:prob-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("pb-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("pb-to-run").click();
};
/** 観察できるまで大きいボタンで起こす */
const runToObserve = async (x: Locator) => {
  const next = x.getByTestId("pb-to-observe");
  for (let i = 0; i < 12 && !(await next.isEnabled()); i++) {
    await x.getByTestId("pb-run-big").click();
    await expect(x.getByTestId("pb-count")).not.toHaveText(/^\s*0 /);
    await x.page().waitForTimeout(700);
  }
  await next.click();
};
/** つまみを指で端まで引く（fill は指を離す出来事を起こさないので使わない。docs/rollout.md 6） */
const dragTo = async (page: Page, slider: Locator, side: "min" | "max") => {
  await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(side === "min" ? b.x - 30 : b.x + b.width + 30, y, { steps: 8 });
  await page.mouse.up();
};

test("A-01 和 7 は和 12 の 6 倍。11 本の棒と理論の線、2行の目安は同じ記録なので「最大で」", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, "3倍");
  // 実験の段の図は棒だけ（理論の線は観察で初めて出す。答えを先に見せない）
  await x.getByTestId("pb-run-small").click();
  await expect(x.getByTestId("pb-pair-chart")).toBeVisible();
  await expect(x.getByTestId("pb-th-7")).toHaveCount(0);
  await runToObserve(x);
  await expect(x.getByTestId("pb-th-7")).toHaveCount(1);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「6倍」");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 6/36");
  await expect(x.getByTestId("pb-band")).toContainText("最大で");
  await expect(x.getByTestId("pb-sum-7")).toHaveAttribute("data-theory", String(6 / 36));
  expect(await smallChartText(x)).toEqual([]);
  expect(errs).toEqual([]);
});

test("B-01 偶数か4以上は 2/3。B を 1だけにすると重なりは 0（排反）で、照らしは変わらない", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "2/3");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await x.getByTestId("pb-b").getByRole("radio", { name: "1だけ" }).click();
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 0（重ならない）");
  await expect(x.getByTestId("pb-note")).toContainText("排反");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
});

test("B-02 4回で少なくとも1回 6 は約 0.52。0.48 の側に見える頻度を書き、12 回では足すと 1 を超える", async ({
  page,
}) => {
  const x = await open(page, "B-02");
  await pick(x, "約 0.67");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.52」");
  await expect(x.getByTestId("pb-note")).toContainText("0.50 以下");
  await dragTo(page, x.getByTestId("pb-n"), "max");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 1−(5/6)¹²");
  await expect(x.getByTestId("pb-note")).toContainText("1 を超えるので確率ではない");
  await dragTo(page, x.getByTestId("pb-n"), "min");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 1−(5/6)¹≒0.167");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.52」");
});

test("C-01 傘の人を見たら雨は約 0.66。雨の割合を端まで動かしても落ちず、照らしは雨 0.3 のまま", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "C-01");
  await pick(x, "0.9");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.66」");
  await expect(x.getByTestId("pb-table")).toBeVisible();
  await dragTo(page, x.getByTestId("pb-rain"), "min");
  await expect(x.getByTestId("pb-got-1")).toContainText("雨 0.1 のとき");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 0.333");
  await dragTo(page, x.getByTestId("pb-rain"), "max");
  await expect(x.getByTestId("pb-got-1")).toContainText("雨 0.9 のとき");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 0.976");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.66」");
  expect(errs).toEqual([]);
});

test("C-02 偶数と分かると奇数は 0。4以下なら 2/3 のまま（独立）", async ({ page }) => {
  const x = await open(page, "C-02");
  await pick(x, "0 になる");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("pb-got-2")).toContainText(/うち）0理論 0$/);
  await expect(x.getByTestId("pb-note")).toContainText("独立ではない");
  await x.getByTestId("pb-b").getByRole("radio", { name: "4以下" }).click();
  await expect(x.getByTestId("pb-note")).toContainText("独立という");
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 2/3");
});

test("D-01 2回目が赤は 2/5。1回目で分けると 1/4 と 2/4、5回目でも 2/5", async ({ page }) => {
  const x = await open(page, "D-01");
  await pick(x, "1/4");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「2/5」");
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 1/4");
  await expect(x.getByTestId("pb-got-3")).toContainText("理論 2/4");
  for (const side of ["max", "min"] as const) {
    await dragTo(page, x.getByTestId("pb-k"), side);
    await expect(x.getByTestId("pb-got-1")).toContainText(`${side === "max" ? 5 : 1} 回目が赤`);
    await expect(x.getByTestId("pb-got-1")).toContainText("理論 2/5");
  }
});

test("E-01 雨が続きやすいと 4日で少なくとも1日雨は 0.76 より小さい。2つの町は別々に起こし、1日だけなら差はない", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  await expect(x.getByTestId("pb-story")).toContainText("60%");
  await pick(x, "約 0.76");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「0.76 より小さい」");
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 0.602");
  await expect(x.getByTestId("pb-band")).toContainText("別々に起こしている");
  await dragTo(page, x.getByTestId("pb-days"), "max");
  await expect(x.getByTestId("pb-got-1")).toContainText(`理論 ${String(Number((1 - 0.7 ** 10).toFixed(3)))}`);
  await dragTo(page, x.getByTestId("pb-days"), "min");
  await expect(x.getByTestId("pb-note")).toContainText("差は出ない");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 0.3");
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 0.3");
});

test("頻度は丸めて 0% に見せない：1万組起こすと、0.48 の側に見えるのは「0.1% 未満」、入る確率も 100.0% と書かない", async ({
  page,
}) => {
  const x = await open(page, "B-02");
  await pick(x, "約 0.52");
  for (let i = 0; i < 10; i++) {
    await x.getByTestId("pb-run-big").click();
    await expect(x.getByTestId("pb-count")).toContainText(`${((i + 1) * 1000).toLocaleString()} 組`);
  }
  await x.getByTestId("pb-to-observe").click();
  await expect(x.getByTestId("pb-note")).toContainText("0.1% 未満");
  await expect(x.getByTestId("pb-note")).not.toContainText("0.0%");
  await expect(x.getByTestId("pb-band")).not.toContainText("100.0%");
});
