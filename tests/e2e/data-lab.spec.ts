// データ構造と指標の実験室（model: data。kn-experiment の改訂21。stats2-course の issue 673）。
// 確かめる対象：問いごとの照らしが理論（主張 ④-61〜68 の式）から決まること、「動かす」の操作（つまみを指で引く）で実験の値が動き、
//   理論の値と計算でちょうど一致すること、反例（取る）で3つの窓口を同じ人数ずつ取り、目安の行が二項分布から出ること、図の字の実寸。
// 想定する故障：照らしの選び肢と答えがずれる・中央値の範囲を総当たりしない・重みを付けずに平均の平均を出す・分散を a 倍にする・
//   z を n−1 で割る・℃ のまま比べる・母集団でなく標本で標準化する・3行の目安を独立でなく足し算にする。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、教材の定義の写し（tests/fixtures/data-lab.json）を足す。
// 既存との違い：data-workspace.spec は作業台（パターン4）。ここは実験室の問いの流れ。
import { readFileSync } from "node:fs";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const DEF = JSON.parse(readFileSync(new URL("../fixtures/data-lab.json", import.meta.url), "utf8"));
const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-data");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    d.experiments = [...(d.experiments ?? []), DEF];
    await r.fulfill({ json: d });
  });
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:data-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string | RegExp) => {
  await x
    .getByTestId("dt-pred")
    .getByRole("radio", { name: pred, exact: typeof pred === "string" })
    .click();
  await x.getByTestId("dt-to-run").click();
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

test("A-01 17 千円の客の額を 0〜100 千円まで動かしても、中央値は 2〜2.5 千円の間だけ動く", async ({ page }) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, /^2〜2\.5 千円の間だけ動く$/);
  const sl = x.getByTestId("dt-t");
  await dragTo(page, sl, "max");
  await expect(x.getByTestId("dt-h2-sum")).toContainText("平均 12.3");
  await dragTo(page, sl, "min");
  await expect(x.getByTestId("dt-h2-sum")).toContainText("中央値 2");
  expect(await smallChartText(x)).toEqual([]);
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  // つまみで見た範囲（0 の側まで動かしたので 2〜2.5）。いまの値のタイルは、同じ条件の理論と同じ数
  await expect(x.getByTestId("dt-note")).toContainText("つまみで見た中央値の範囲：2〜2.5 千円");
  await expect(x.getByTestId("dt-got-1")).toContainText("2 千円");
  await expect(x.getByTestId("dt-got-1")).toContainText("理論 2 千円");
  await expect(x.getByTestId("dt-band")).toContainText("乱数を使わない");
  expect(errs).toEqual([]);
});

test("A-02 合わせた平均は人数で重みを付けた 4.6 千円（2つの平均の真ん中 4.0 ではない）", async ({ page }) => {
  const x = await open(page, "A-02");
  await pick(x, "4.0 千円");
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「4.6 千円」");
  await expect(x.getByTestId("dt-got-1")).toContainText("4.6 千円");
  // 観察のつまみで 16人の店を 0 人にしても止まらない（4人の店だけの平均 3）。点は 12 人いても全部が図に入る
  await dragTo(page, x.getByTestId("dt-nb"), "min");
  await expect(x.getByTestId("dt-got-1")).toContainText("理論 3 千円");
});

test("B-01 ずれの2乗の和がいちばん小さい c は平均 4.0、絶対値の和は中央値の側", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "4.0 千円");
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  // いまの c（2.5）での和と、同じ c を分けた式（202＋10×(4−c)²）の値が同じ
  await expect(x.getByTestId("dt-got-1")).toContainText("224.5");
  await expect(x.getByTestId("dt-got-1")).toContainText("理論 224.5");
  await expect(x.getByTestId("dt-note")).toContainText("c＝4（平均）で 202");
  await expect(x.getByTestId("dt-note")).toContainText("で 24");
});

test("B-02 全部を2倍すると、分散は4倍・標準偏差は2倍（分散 72・標準偏差 8.49）", async ({ page }) => {
  const x = await open(page, "B-02");
  await pick(x, "分散 36・標準偏差 8.49");
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「分散 72・標準偏差 8.49」");
});

test("D-01 4日が同じなら、残り1日の z はいつもちょうど 2（S で割る z の上限 √(n−1)）", async ({ page }) => {
  const x = await open(page, "D-01");
  await pick(x, "2.0 のまま");
  await dragTo(page, x.getByTestId("dt-x5"), "max");
  await expect(x.getByTestId("dt-h2-sum")).toContainText("z＝2");
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("dt-got-1")).toContainText("理論 2");
  // 5日とも同じ値（10 個）でも止まらず、10 より少ないと −2
  await dragTo(page, x.getByTestId("dt-x5"), "min");
  await expect(x.getByTestId("dt-got-1")).toContainText("理論 -2");
});

test("E-01 反例：同じ z＝2 でも、窓口C は約 5 人、山の形の窓口A・B は約 2.3 人（3つを同じ人数ずつ）", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  await pick(x, "約 5 人");
  await x.getByTestId("dt-run-1000").click();
  await expect(x.getByTestId("dt-h3")).toContainText("1,000 人");
  await expect(x.getByTestId("dt-h1")).toContainText("1,000 人");
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("dt-rate-3")).toContainText("理論 5 人");
  await expect(x.getByTestId("dt-rate-1")).toContainText("理論 2.3 人");
  // 理論と並べたタイルのどれにも目安の行。3行は別々に取るので、余事象で合わせる（issue 659）
  await expect(x.getByTestId("dt-band")).toContainText("3 行は別々に取るので");
  await expect(x.getByTestId("dt-band")).toContainText("窓口A：");
  const got = Number((await x.getByTestId("dt-rate-3").locator("b").textContent())!.match(/([\d.]+) 人/)![1]) / 100;
  expect(Math.abs(got - Math.exp(-3))).toBeLessThan(5 * Math.sqrt((Math.exp(-3) * (1 - Math.exp(-3))) / 1000));
});

test("E-02 ℃ を K に直すと、変動係数は 0.395 から 0.027 に小さくなる", async ({ page }) => {
  const x = await open(page, "E-02");
  await pick(x, "小さくなる");
  await x.getByTestId("dt-kelvin").click();
  await x.getByTestId("dt-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("dt-got-2")).toContainText("0.027");
});
