// カイ二乗検定の実験室（model: chisq。kn-experiment の改訂24。stats2-course の issue 688）。
// 確かめる対象：問いごとの照らしが予測の条件の理論（chisq.ts。主張 ④-74・④-75・④-76・④-28b/28c）で決まり、観察の操作で変わらないこと、
//   取る問いで平均の理論（k−1・(r−1)(c−1)・家族の大きさ×5）と揺れの範囲の行が出て、観察で条件を動かすと同じ記録から数え直すこと、
//   動かす問い（2×2 の z²・人数の倍率・要る人数）の値、端（全員が同じ答え・倍率 0.2 と 4・面 2・家族 1）で落ちないこと、図の字の実寸。
// 想定する故障：自由度を欄の数−1 にする・z と z² を取り違える・倍率で √ 倍にする・要る人数を 1.96 で求める・
//   家族の反例で全体の割合まで変える・期待度数 0 で NaN を出す・照らしが観察の条件で変わる。
// 見つけ方：見本（教材の公開データの写し）の実験室を開き、問いごとに予測 → 実験 → 観察を通す。
// 既存との違い：engine の chisq.test.ts は式と起こし方。ここは画面の問いの流れ。
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const X = encodeURIComponent("stats2:EXP-chisq");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?src=sample/stats2.json&x=${X}&q=${encodeURIComponent(`stats2:chisq-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("cq-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("cq-to-run").click();
};
const runToObserve = async (x: Locator) => {
  await x.getByTestId("cq-run-big").click();
  await expect(x.getByTestId("cq-to-observe")).toBeEnabled({ timeout: 20000 });
  await x.getByTestId("cq-to-observe").click();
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
const num = async (l: Locator) => Number((await l.locator("b").textContent())!.replace(/[^\d.]/g, ""));

test("A-01 公正でも平均は 5（面の数−1）。実験の段は棒だけ、観察で線と境目。面を 2 にすると同じ記録から 1 に", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, "約 0");
  await x.getByTestId("cq-run-small").click();
  await expect(x.getByTestId("cq-count")).toContainText("1 個");
  await expect(x.getByTestId("cq-hist-theory")).toHaveCount(0); // 答えを先に見せない
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 5」");
  await expect(x.getByTestId("cq-hist-theory")).toHaveCount(1);
  await expect(x.getByTestId("cq-got-1")).toContainText("理論 5");
  const m6 = await num(x.getByTestId("cq-got-1"));
  expect(Math.abs(m6 - 5)).toBeLessThan(1.5); // 101 個の平均（SD 約 0.31）
  await expect(x.getByTestId("cq-band")).toContainText("6 面の平均");
  await expect(x.getByTestId("cq-note")).toContainText("ほかの選び肢");
  await x.getByTestId("cq-faces").getByRole("radio", { name: "2 面" }).click();
  await expect(x.getByTestId("cq-got-1")).toContainText("理論 1");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（6 面のさいころ）の答え合わせ");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 5」");
  expect(await smallChartText(x)).toEqual([]);
  expect(errs).toEqual([]);
});

test("B-01 2×3 の表の平均は 2＝(2−1)(3−1)。3×3 に切り替えると 4、照らしは 2×3 のまま", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "約 2");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("cq-got-1")).toContainText("理論 2");
  await expect(x.getByTestId("cq-note")).toContainText("(2−1)(3−1)＝2");
  await x.getByTestId("cq-size").getByRole("radio", { name: "3×3" }).click();
  await expect(x.getByTestId("cq-got-1")).toContainText("理論 4");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（2×3 の表）の答え合わせ");
});

test("C-01 2×2 の表は Σ(O−E)²÷E＝z²（4.8）。向きを逆にしても z² と並び、全員が同じ答えでは計算できないと言う", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "C-01");
  await pick(x, "約 2.19");
  await expect(x.getByTestId("cq-sq-now")).toContainText("Σ(O−E)²÷E＝4.8　z＝-2.19　z²＝4.8");
  await x.getByTestId("cq-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 4.8」");
  await expect(x.getByTestId("cq-got-1")).toContainText("z²＝4.8");
  await dragTo(page, x.getByTestId("cq-a2"), "min");
  await expect(x.getByTestId("cq-sq-now")).toContainText(/z＝5\.9/);
  await expect(x.getByTestId("cq-note")).toContainText("z は正");
  await dragTo(page, x.getByTestId("cq-a1"), "min");
  await expect(x.getByTestId("cq-sq-now")).toContainText("計算できない");
  // 少ない人数（0 人と 4 人）：χ² は 3.84 を超えるが、期待度数が 5 未満の欄があるので判定しない（渡辺さんの確かめ 2026-12-04）
  await dragTo(page, x.getByTestId("cq-a2"), "min");
  for (let i = 0; i < 4; i++) await x.getByTestId("cq-a2").press("ArrowRight");
  await expect(x.getByTestId("cq-sq-now")).toContainText("Σ(O−E)²÷E＝4.08");
  await expect(x.getByTestId("cq-sq-now")).toContainText("期待度数が 5 未満");
  await expect(x.getByTestId("cq-got-2")).toContainText("判定しない");
  await expect(x.getByTestId("cq-note")).toContainText("有意と判定しない");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 4.8」");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（30 人と 45 人の表）の答え合わせ");
  expect(errs).toEqual([]);
});

test("D-01 人数を2倍で 2.67（√2 倍でない）。倍率 4 で 5.33、0.2 で 0.27。照らしは2倍のまま", async ({ page }) => {
  const x = await open(page, "D-01");
  await pick(x, "約 1.89");
  await dragTo(page, x.getByTestId("cq-mult"), "max");
  await expect(x.getByTestId("cq-sc-now")).toContainText("4 倍");
  await expect(x.getByTestId("cq-sc-now")).toContainText("Σ(O−E)²÷E＝5.33");
  await x.getByTestId("cq-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 2.67」");
  await expect(x.getByTestId("cq-got-1")).toContainText("1.33×4＝5.33");
  await dragTo(page, x.getByTestId("cq-mult"), "min");
  await expect(x.getByTestId("cq-sc-now")).toContainText("0.2 倍（商品 A 2/10 人、商品 B 3/10 人");
  await expect(x.getByTestId("cq-note")).toContainText("3 倍から");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 2.67」");
  expect(await smallChartText(x)).toEqual([]);
});

test("E-01 家族の2人が同じ答えだと平均は約 10。1人ずつと家族は別々に起こし、家族 1 なら理論はどちらも 5（差は揺れ）", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  await expect(x.getByTestId("cq-story")).toContainText("30 家族（60 人）");
  await pick(x, "5 のまま");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 10」");
  await expect(x.getByTestId("cq-got-2")).toContainText("2×5＝10");
  const fam = await num(x.getByTestId("cq-got-2"));
  expect(Math.abs(fam - 10)).toBeLessThan(3);
  await expect(x.getByTestId("cq-band")).toContainText("別々に起こしている");
  // 凡例は1つの印に1行（ひと続きの文だと図と照らしにくい。渡辺さん 2026-12-04）
  const keys = x.getByTestId("cq-keys").locator("li");
  await expect(keys).toHaveCount(3);
  await expect(keys.nth(0)).toHaveText(/^棒家族の側の標本$/);
  await expect(keys.nth(2)).toContainText("点線1人ずつのときの境目 11.07");
  const ys = await keys.evaluateAll((ls) => ls.map((l) => l.getBoundingClientRect().top));
  expect(ys[1]! - ys[0]!).toBeGreaterThan(10);
  await x.getByTestId("cq-fam").getByRole("radio", { name: "1 人" }).click();
  await expect(x.getByTestId("cq-got-2")).toContainText("1×5＝5");
  await expect(x.getByTestId("cq-note")).toContainText("理論の平均はどちらも 5");
  await expect(x.getByTestId("cq-note")).not.toContainText("差は出ない");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（家族の大きさ 2）の答え合わせ");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 10」");
});

test("F-01 割合 0.2 と 0.35 なら 80 人ずつ（60 人では 3.39）。検出力は約 58% と書く", async ({ page }) => {
  const x = await open(page, "F-01");
  await pick(x, "40 人");
  await x.getByTestId("cq-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「80 人」");
  await expect(x.getByTestId("cq-note")).toContainText("60 人ずつでは 3.39");
  await expect(x.getByTestId("cq-note")).toContainText("約 58%");
  await dragTo(page, x.getByTestId("cq-n"), "max");
  await expect(x.getByTestId("cq-sz-now")).toContainText("200 人ずつ");
  await expect(x.getByTestId("cq-sz-now")).toContainText("3.84 以上");
  await dragTo(page, x.getByTestId("cq-n"), "min");
  await expect(x.getByTestId("cq-sz-now")).toContainText("3.84 に届かない");
  await expect(x.getByTestId("exp-verdict")).toContainText("「80 人」");
});
