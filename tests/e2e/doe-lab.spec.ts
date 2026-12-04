// 実験計画・分散分析の実験室（model: doe。kn-experiment の改訂26。stats2-course の issue 695）。
// 確かめる対象：問いごとの照らしが予測の条件の理論（doe.ts。主張 ④-29・36・55・66・82）で決まり、観察の操作で変わらないこと、
//   平方和の分解（全体＝群の間＋群の中）、H₀ のもとの F の平均と境目、多重比較の割合、対にした割り付けと全部くじの標準誤差の比、
//   大きい店から入れると中心がずれること、要る店の数の逆算、端（規模の効き方 0・似かた 0）。
// 想定する故障：群の中の平方和が群の平均で変わる・F の自由度の取り違え・多重比較で独立とみる・対の差の符号・交絡を見逃す。
// 見つけ方：公開した教材の見本（public/sample/stats2.json）の EXP-doe を開いて操作する。
// 既存との違い：engine の doe.test.ts は式と起こし方。ここは画面の問いの流れ。
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const X = encodeURIComponent("stats2:EXP-doe");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?src=sample/stats2.json&x=${X}&q=${encodeURIComponent(`stats2:doe-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("dx-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("dx-to-run").click();
};
const runToObserve = async (x: Locator) => {
  await x.getByTestId("dx-run-big").click();
  await expect(x.getByTestId("dx-to-observe")).toBeEnabled({ timeout: 30000 });
  await x.getByTestId("dx-to-observe").click();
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
const val = async (l: Locator) => Number((await l.locator("b").textContent())!.replace(/[^\d.]/g, ""));

test("A-01 群の平均どうしの差を動かしても群の中の平方和は同じ。全体＝群の間＋群の中、群の中を 2 倍で F は 1/4", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, "増える");
  const ssw = await val(x.getByTestId("dx-ssw"));
  await dragTo(page, x.getByTestId("dx-diff"), "max");
  expect(await val(x.getByTestId("dx-ssw"))).toBeCloseTo(ssw, 2);
  const sst = await val(x.getByTestId("dx-sst")),
    ssb = await val(x.getByTestId("dx-ssb"));
  expect(sst).toBeCloseTo(ssb + ssw, 1);
  await x.getByTestId("dx-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「変わらない」");
  const f1 = await val(x.getByTestId("dx-f"));
  for (let i = 0; i < 2; i++) await x.getByTestId("dx-w").press("ArrowRight"); // 1 → 2 倍
  expect(await val(x.getByTestId("dx-f"))).toBeCloseTo(f1 / 4, 1);
  await expect(x.getByTestId("exp-verdict-head")).toContainText("最初の問い");
  expect(errs).toEqual([]);
});

test("B-01 H₀ のもとの F の平均は約 1（15/13）。境目 3.68、1 より小さいのは約 61%", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "約 0");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 1」");
  await expect(x.getByTestId("dx-got-1")).toContainText("理論 1.15");
  await expect(x.getByTestId("dx-got-2")).toContainText("3.68 以上");
  await expect(x.getByTestId("dx-got-3")).toContainText("理論 60.9%");
  await expect(x.getByTestId("dx-strip-a-curve")).toHaveCount(1);
  await x.getByTestId("dx-g").getByRole("radio", { name: "5 群" }).click();
  await expect(x.getByTestId("dx-got-1")).toContainText("5 群 × 6 店");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 1」");
  expect(await smallChartText(x)).toEqual([]);
});

test("B-02 2 群ずつ 10 通り：どれかが有意は独立な 40% より小さい（約 29%）。観察と「なぜ」の参照値は同じ。F は 5%、ボンフェローニで切り替え", async ({
  page,
}) => {
  const x = await open(page, "B-02");
  await pick(x, "ほぼ 40%");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「40% より小さい」");
  await expect(x.getByTestId("dx-got-1")).toContainText("独立なら理論 40.1%");
  await expect(x.getByTestId("dx-got-2")).toContainText("理論 5%");
  // 起こして決めた値（参考）と式から出る値（理論）を、照らしの文でも分ける（渡辺さん 2026-12-04）
  await expect(x.getByTestId("exp-verdict")).toContainText("（参考（20 万回起こした値）：約");
  await expect(x.getByTestId("dx-got-1")).not.toContainText("理論 参考");
  // 観察と「なぜそうなる？」で、参考の割合を別々に書き写すとずれる（issue 695 で 28% と 29% が並んだ）。値の正しさは engine の doe.test.ts
  const ref = (await x.getByTestId("dx-got-1").textContent())!.match(/参考（20 万回） 約 (\d+)%/)![1];
  await x.getByTestId("dx-alpha").getByRole("radio", { name: "0.5%（ボンフェローニ）" }).click();
  await expect(x.getByTestId("dx-got-1")).toContainText("5% 以下");
  await expect(x.getByTestId("dx-band")).toContainText("5% を超えて見える");
  await x.getByRole("button", { name: "なぜそうなる？ 理由を考える" }).click();
  await expect(x).toContainText(`40% より小さい（参考 約 ${ref}%）`);
});

test("C-01 対にした割り付けの標準誤差は全部くじの約 0.4 倍。規模の効き方 0 ではほぼ同じ", async ({ page }) => {
  const x = await open(page, "C-01");
  await pick(x, "ほぼ同じ");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「小さい」");
  await expect(x.getByTestId("exp-verdict")).toContainText("約 0.4 倍");
  await x.getByTestId("dx-scale").getByRole("radio", { name: "なし" }).click();
  await expect(x.getByTestId("dx-note")).toContainText("全部くじとほぼ同じ");
  await expect(x.getByTestId("exp-verdict-head")).toContainText("最初の問い");
});

test("E-01 大きい店から入れると、効果がなくても中心は 0 より大きい。規模の効き方 0 では差は出ない", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  await expect(x.getByTestId("dx-story")).toContainText("大きい 14 店");
  await pick(x, "0 のまわり");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「0 より大きい所」");
  await expect(x.getByTestId("dx-got-2")).toContainText("理論 3.99");
  await x.getByTestId("dx-scale").getByRole("radio", { name: "なし" }).click();
  await expect(x.getByTestId("dx-note")).toContainText("差は出ない");
  await expect(x.getByTestId("exp-verdict")).toContainText("「0 より大きい所」");
});

test("F-01 似かた 0.75 なら 10 店。0.9 で 4 店（自由度 1）、0 で 40 店", async ({ page }) => {
  const x = await open(page, "F-01");
  await pick(x, "20 店");
  await expect(x.getByTestId("dx-size-now")).toContainText("10 店（5 組）");
  await x.getByTestId("dx-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「10 店」");
  await dragTo(page, x.getByTestId("dx-sim"), "max");
  await expect(x.getByTestId("dx-size-now")).toContainText("4 店（2 組）。対の t の自由度 1");
  // 店の数のすぐ横で、そろうのは推定の精度だけと伝える（境目 12.71。全部くじ 40 店は 2.02）
  await expect(x.getByTestId("dx-size-caveat")).toContainText("推定の精度は同程度。差の見つけやすさは別");
  await expect(x.getByTestId("dx-size-caveat")).toContainText("12.71");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（似かた 0.75）の答え合わせ");
  await dragTo(page, x.getByTestId("dx-sim"), "min");
  await expect(x.getByTestId("dx-size-now")).toContainText("40 店（20 組）");
  expect(await smallChartText(x)).toEqual([]);
});
