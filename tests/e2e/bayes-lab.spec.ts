// ベイズの定理の実験室（model: bayes。kn-experiment の改訂23。stats2-course の issue 685）。
// 確かめる対象：問いごとの照らしが予測の条件の理論（bayes.ts。主張 ④-23・④-34・④-73）で決まり、観察の操作で変わらないこと、
//   取る問いで「数えるのは結果の出た物・人だけ」と、ほかの選び肢に見える頻度の文が出ること、動かす問い（順番・逆算）の値、
//   反例で同じ人たちの2回目だけを変え、続きやすさの端（0.1 でちょうど同じ・0.8 で1回陽性と同じ式の値・0.9 で下がる）が出ること。
// 想定する故障：作る割合か不良率だけで工場を選ぶ・2回陽性を2乗や2倍にする・陰性の尤度を取り違えて順番で値が変わる・
//   逆算の上限を 0.9 用の値にする・反例で別の人を起こして差が乱数で埋もれる・照らしが観察の条件で変わる。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、教材の定義の写し（tests/fixtures/bayes-lab.json）を足す。
// 既存との違い：engine の bayes.test.ts は式と起こし方。ここは画面の問いの流れ。
import { readFileSync } from "node:fs";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const DEF = JSON.parse(readFileSync(new URL("../fixtures/bayes-lab.json", import.meta.url), "utf8"));
const X = encodeURIComponent("stats2:EXP-bayes");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    d.experiments = [...(d.experiments ?? []).filter((e: { id: string }) => e.id !== DEF.id), DEF];
    await r.fulfill({ json: d });
  });
  await page.goto(`./?src=sample/stats2.json&x=${X}&q=${encodeURIComponent(`stats2:bayes-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("by-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("by-to-run").click();
};
const runToObserve = async (x: Locator) => {
  await x.getByTestId("by-run-big").click();
  await expect(x.getByTestId("by-to-observe")).toBeEnabled({ timeout: 20000 });
  await x.getByTestId("by-to-observe").click();
};
const dragTo = async (page: Page, slider: Locator, side: "min" | "max") => {
  await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(side === "min" ? b.x - 30 : b.x + b.width + 30, y, { steps: 8 });
  await page.mouse.up();
};

test("A-01 不良品は西工場（0.5）。いちばん作る東でも、不良率が高い南でもない。数えるのは不良品だけ", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, "南工場");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「西工場」");
  await expect(x.getByTestId("by-got-1")).toContainText("理論 0.5");
  await expect(x.getByTestId("by-got-3")).toContainText("理論 0.333");
  await expect(x.getByTestId("by-note")).toContainText("数えるのは不良品だけ");
  await expect(x.getByTestId("by-note")).toContainText("がいちばん多く見えないのは");
  expect(errs).toEqual([]);
});

test("B-01 2回とも陽性は約 0.57（2倍でも 0.99 でもない）。回数を変えても照らしは 2回のまま", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "約 0.28");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.57」");
  await expect(x.getByTestId("by-got-1")).toContainText("理論 0.566");
  await expect(x.getByTestId("by-note")).toContainText("ほかの選び肢");
  await x.getByTestId("by-times").getByRole("radio", { name: "3 回" }).click();
  await expect(x.getByTestId("by-got-1")).toContainText("理論 0.913");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.57」");
});

test("B-02 陽性→陰性と陰性→陽性は、途中が違っても最後は同じ 0.035（乱数なし）。陰性を4回足すと 0 に丸めない", async ({
  page,
}) => {
  const x = await open(page, "B-02");
  await pick(x, "陰性があとの方が高い");
  await expect(x.getByTestId("by-run-big")).toHaveCount(0);
  await x.getByTestId("by-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「同じ」");
  await expect(x.getByTestId("by-path-a")).toContainText("0.14 → 0.035");
  await expect(x.getByTestId("by-path-b")).toContainText("0.035");
  for (let i = 0; i < 2; i++) await x.getByTestId("by-pop").click();
  for (let i = 0; i < 4; i++) await x.getByTestId("by-add-neg").click();
  await expect(x.getByTestId("by-path-now")).toContainText("0.001 未満");
  await expect(x.getByTestId("by-path-b")).toContainText("0.0045"); // 0.01 未満は有効数字2桁（0.005 に丸めない）
  await expect(x.getByTestId("exp-verdict")).toContainText("「同じ」"); // 並びを変えても照らしは変わらない
  // E-01 の検査に切り替えると、陽性2回・陰性2回でも時系列で変わる（++−− 約 0.022・+−+− 約 0.42。渡辺さんの確かめ 2026-12-04）
  await x
    .getByTestId("by-chain")
    .getByRole("radio", { name: /E-01 の検査/ })
    .click();
  await expect(x.getByTestId("by-path-c")).toContainText(/→ 0\.022$/);
  await expect(x.getByTestId("by-path-d")).toContainText(/→ 0\.42\d$/);
  await expect(x.getByTestId("exp-verdict")).toContainText("「同じ」"); // 照らしは互いに影響しない検査のまま
  // 条件を切り替えたら、どの条件の答え合わせかを見出しに書く（渡辺さんの確かめ 2026-12-04）
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（互いに影響しない検査）の答え合わせ");
  await x.getByTestId("by-chain").getByRole("radio", { name: "互いに影響しない検査" }).click();
  await expect(x.getByTestId("exp-verdict-head")).toHaveCount(0);
});

test("F-01 誤検出率の上限は約 0.016。感度を 1 にしても 0.1 のままでは 0.169", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "F-01");
  await pick(x, "約 0.002");
  await dragTo(page, x.getByTestId("by-fp"), "min");
  await expect(x.getByTestId("by-target-now")).toContainText("誤検出率 0.001");
  expect(await smallChartText(x)).toEqual([]);
  await x.getByTestId("by-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.016」");
  await dragTo(page, x.getByTestId("by-sens"), "max");
  await dragTo(page, x.getByTestId("by-fp"), "max");
  await expect(x.getByTestId("by-target-now")).toContainText("感度 1・誤検出率 0.1");
  await expect(x.getByTestId("by-target-now")).toContainText("0.169");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 0.016」"); // つまみを動かしても照らしは変わらない
  expect(errs).toEqual([]);
});

test("E-01 誤った陽性が続きやすいと 0.3 未満。同じ人たちで比べ、0.1 でちょうど同じ・0.9 では1回陽性より下がる", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  // 0.6 が何の確率かを予測の段の文で言う（⑦ の読み直し）
  await expect(x.getByTestId("by-pred").locator("..")).toContainText("誤った陽性が2回目も続く確率）は 0.6");
  await pick(x, "0.5 以上");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「0.3 未満」");
  await expect(x.getByTestId("by-got-2")).toContainText("理論 0.179");
  await expect(x.getByTestId("by-band")).toContainText("最大で");
  await dragTo(page, x.getByTestId("by-rep"), "min");
  await expect(x.getByTestId("by-note")).toContainText("ちょうど同じ");
  const a = (await x.getByTestId("by-got-1").locator("b").textContent())!,
    b = (await x.getByTestId("by-got-2").locator("b").textContent())!;
  expect(a).toBe(b);
  await dragTo(page, x.getByTestId("by-rep"), "max");
  await expect(x.getByTestId("by-note")).toContainText("理論は1回陽性の値より小さい");
  await expect(x.getByTestId("exp-verdict")).toContainText("「0.3 未満」");
});
