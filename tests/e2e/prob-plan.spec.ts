// 事象と確率の実験室の応用の段 F（stats2-course の issue 680）。
// 確かめる対象：F-01（乱数なし・式とグラフ）の照らしが 11 回、目標を 0.99 にすると 21 回、30 回でも 1 に届かない文、つまみの端（1・30 回）。
//   F-02（E-01 の反例をそのまま使う）の照らしが予測の条件（雨の次も雨 0.6）の 12 日で、雨の次の日の確率を動かしても変わらないこと、
//   0.1 にすると要る日数が減り、0.3 で独立と同じになり、0.9 では 30 日でも届かないと出ること、別々に起こした行の目安と境目の頻度の文。
// 想定する故障：逆算の切り上げの誤り（10 回）・目標を変えても要る回数が変わらない・依存の向きを片方（増える）だけにする・
//   動かした町の記録で照らしを決める・範囲の外の日数を出す。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、教材の定義の写し（tests/fixtures/prob-lab.json）で差し替える。
// 既存との違い：prob-lab.spec は A〜E の問い。ここは F の2問。
import { readFileSync } from "node:fs";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const DEF = JSON.parse(readFileSync(new URL("../fixtures/prob-lab.json", import.meta.url), "utf8"));
const X = encodeURIComponent("stats2:EXP-prob");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    d.experiments = [...(d.experiments ?? []).filter((e: { id: string }) => e.id !== DEF.id), DEF];
    await r.fulfill({ json: d });
  });
  await page.goto(`./?src=sample/stats2.json&x=${X}&q=${encodeURIComponent(`stats2:prob-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("pb-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("pb-to-run").click();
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

test("F-01 少なくとも1回 0.9 以上は 11 回（10 回は 0.893）。目標 0.99 で 21 回、30 回でも 1 に届かない", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "F-01");
  await pick(x, "10 回");
  // 乱数なし：起こすボタンはなく、つまみで式の値が動く
  await expect(x.getByTestId("pb-run-big")).toHaveCount(0);
  await dragTo(page, x.getByTestId("pb-n"), "min");
  await expect(x.getByTestId("pb-plan-now")).toContainText("1 回：少なくとも1回成功 1−0.8¹＝0.2");
  await dragTo(page, x.getByTestId("pb-n"), "max");
  await expect(x.getByTestId("pb-plan-now")).toContainText("30 回");
  expect(await smallChartText(x)).toEqual([]);
  await x.getByTestId("pb-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「11 回」");
  await expect(x.getByTestId("pb-plan-need")).toContainText("11 回");
  await expect(x.getByTestId("pb-plan-never")).toContainText("0.8³⁰≒0.00124");
  await x.getByTestId("pb-goal").getByRole("radio", { name: "目標 0.99" }).click();
  await expect(x.getByTestId("pb-plan-need")).toContainText("21 回");
  await expect(x.getByTestId("exp-verdict")).toContainText("「11 回」");
  expect(errs).toEqual([]);
});

test("F-02 雨が続きやすい町で 0.9 に届くのは 12 日。雨の次の雨を動かすと日数が増えも減りもし、照らしは変わらない", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "F-02");
  await expect(x.getByTestId("pb-pred")).toBeVisible();
  await pick(x, "7 日のまま");
  await x.getByTestId("pb-run-big").click();
  await expect(x.getByTestId("pb-to-observe")).toBeEnabled({ timeout: 15000 });
  await x.getByTestId("pb-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「11 日以上」");
  await expect(x.getByTestId("exp-verdict")).toContainText("12 日");
  await expect(x.getByTestId("pb-got-2")).toContainText("理論 0.773");
  // 7 日：独立の町は 0.918 で目標の近く。理論どおりでも 0.9 未満に見える頻度を書く
  await expect(x.getByTestId("pb-freq")).toContainText("0.9 未満に見えるのは");
  // 11 日：予測の町は 0.893 で届かないが、0.9 以上に見える頻度を書く（照らしの 12 日と逆に見える所）
  await x.getByTestId("pb-days").fill("11");
  await expect(x.getByTestId("pb-freq")).toContainText("雨の次も雨 0.6 の町の 11 日は理論 0.893 で 0.9 に届かないが");
  // 30 日：1 に丸めない
  await dragTo(page, x.getByTestId("pb-days"), "max");
  await expect(x.getByTestId("pb-got-1")).toContainText("理論 0.999 より大きい");
  await dragTo(page, x.getByTestId("pb-days"), "min");
  await expect(x.getByTestId("pb-band")).toContainText("別々に起こしている");
  // 雨の次の雨を 0 の側へ：要る日数が減る
  await dragTo(page, x.getByTestId("pb-stay"), "min");
  await expect(x.getByTestId("pb-got-3")).toContainText("晴れに変わりやすい");
  await expect(x.getByTestId("pb-plan-need")).toContainText("雨の次も雨 0 の町（晴れに変わりやすい） 5 日");
  // 0.9：30 日でも届かない（範囲の外の日数を出さない）
  await dragTo(page, x.getByTestId("pb-stay"), "max");
  await expect(x.getByTestId("pb-plan-need")).toContainText("30 日でも届かない");
  await expect(x.getByTestId("exp-verdict")).toContainText("「11 日以上」");
  // 1日だけなら差は出ない
  await dragTo(page, x.getByTestId("pb-days"), "min");
  await expect(x.getByTestId("pb-plan-edge")).toContainText("差は出ない");
  expect(errs).toEqual([]);
});
