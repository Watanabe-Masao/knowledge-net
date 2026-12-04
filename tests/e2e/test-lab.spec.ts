// 仮説検定の実験室（model: test。kn-experiment の改訂20。stats2-course の issue 609）。
// 確かめる対象：問いごとの照らしが理論（engine の htest.ts）から決まること、2つの条件を同じ回数で起こすこと、
//   有意水準を下げる問いは同じデータを2つの水準で判定すること（どの回も 1% で棄却なら 5% でも棄却）、反例のつまみを指で動かすと同じ回数で作り直すこと。
// 想定する故障：照らしの選び肢と答えがずれる・検出力の取り違え（片側の裾だけ・√n の掛け忘れ）・見逃しと棄却の取り違え・
//   条件付きの割合の取り違え・多重の確率を足し算にする・要る袋の数の切り上げ忘れ・ロットの分散の取り違え・p 値を 0 に丸める。
// 見つけ方：各問いで選び肢を選び、✓／✗ と、タイルの理論の数・起こした割合を見る。
// 既存との違い：計算の正しさは engine の htest.test.ts。ここは画面が理論の値を正しい所に出し、照らしを決めているか。
import { test, expect, type Page } from "@playwright/test";
import { smallChartText } from "./sheet";

const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-test");
const errorsOf = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

const open = async (page: Page, q: string) => {
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:test-${q}`)}`);
  return page.getByTestId("experiment");
};
type X = ReturnType<Page["getByTestId"]>;
const run = async (x: X, pred: string | RegExp, two = false, unit = "回") => {
  await x
    .getByTestId("ht-pred")
    .getByRole("radio", { name: pred, exact: typeof pred === "string" })
    .click();
  await x.getByTestId("ht-to-run").click();
  await x.getByTestId("ht-run-1000").click();
  await expect(x.getByTestId("ht-h1")).toContainText(`1,000 ${unit}`);
  if (two) await expect(x.getByTestId("ht-h2")).toContainText(`1,000 ${unit}`);
  await x.getByTestId("ht-to-observe").click();
};
const pctOf = async (x: X, id: string) =>
  Number((await x.getByTestId(id).locator("b").textContent())!.match(/^([\d.]+)%/)![1]) / 100;
// 1,000 回の割合の標準誤差の5倍
const near = (got: number, p: number) => expect(Math.abs(got - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / 1000));

test("A-01 H₀ が正しくても 100 回のうち約 5 回棄却する。p 値は 0 に丸めない", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-01");
  await run(x, "約 5 回");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ht-rate-1")).toContainText("理論 5%");
  near(await pctOf(x, "ht-rate-1"), 0.05);
  await expect(x.getByTestId("ht-h1-last")).not.toContainText(/p 値＝0(?![.\d])/);
  expect(errs).toEqual([]);
});

test("B-01 2 g 重いとき、10 袋で約 35%、40 袋で約 89%（倍の約 71% ではない）", async ({ page }) => {
  const x = await open(page, "B-01");
  await run(x, /^約 7\d%$/, true);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 89%」");
  await expect(x.getByTestId("ht-rate-1")).toContainText("理論 35.3%");
  await expect(x.getByTestId("ht-rate-2")).toContainText("理論 88.5%");
  // 図の字は実寸 11px 以上で、左右の端で切れない（画面の原則 6。stats2-course の issue 664。観察の段の図を見る）
  expect(await smallChartText(x)).toEqual([]);
  // 2つの図は同じ横軸（中心のずれ d が √n で2倍になるのを、並べて見比べる）
  const ends = async (i: number) =>
    (await x.getByTestId("ht-z").nth(i).locator("text").allTextContents()).slice(0, 3).join(",");
  expect(await ends(0)).toBe(await ends(1));
  near(await pctOf(x, "ht-rate-2"), 0.8854);
});

test("B-02 有意水準を 1% にすると見逃しは約 48% → 約 72%。同じデータなので 1% の棄却は 5% の棄却より多くならない", async ({
  page,
}) => {
  const x = await open(page, "B-02");
  await run(x, "約 72% に増える", true);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ht-miss-1")).toContainText("理論 48.4%");
  await expect(x.getByTestId("ht-miss-2")).toContainText("理論 71.8%");
  const tally = async (id: string) =>
    Number((await x.getByTestId(id).textContent())!.match(/：([\d,]+)／/)![1]!.replace(/,/g, ""));
  expect(await tally("ht-h2-tally")).toBeLessThanOrEqual(await tally("ht-h1-tally"));
  // 同じデータ：いちばん新しい回の X̄ が2つの水準で同じ（別々の乱数にすると落ちる）
  const xbar = async (id: string) => (await x.getByTestId(id).textContent())!.match(/X̄＝([\d.]+)/)![1];
  expect(await xbar("ht-h2-last")).toBe(await xbar("ht-h1-last"));
  // 同じデータから出した2行なので、和で抑えた「最大で」
  await expect(x.getByTestId("ht-band")).toContainText("同じデータから出した 2 行なので、どれかが外に出るのは最大で約");
});

test("C-01 10 台中 1 台がずれているとき、棄却された台のうちずれていない台は約 47%", async ({ page }) => {
  const x = await open(page, "C-01");
  await run(x, "約 47%");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ht-share")).toContainText("理論 46.6%");
  await expect(x.getByTestId("ht-rej")).toContainText("理論 9.7%");
  // 理論と並べたタイルには、どれにも目安の行（iPhone の確かめ：棄却された回の割合に範囲がなかった）
  await expect(x.getByTestId("ht-band")).toContainText("棄却された回の割合：");
  await expect(x.getByTestId("ht-band")).toContainText("同じデータから出した 2 行なので");
});

test("D-01 10 台を別々に 5% で検定すると、どれかが棄却されるのは約 40%（足した 50% ではない）", async ({ page }) => {
  const x = await open(page, "D-01");
  await run(x, "約 50%");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 40%」");
  await expect(x.getByTestId("ht-any")).toContainText("理論 40.1%");
  near(await pctOf(x, "ht-any"), 0.4013);
  await expect(x.getByTestId("ht-band")).toContainText("1台ずつの棄却の割合：");
});

test("D-01 実験の段：いちばん新しい回の 10 台は、z が近くても重ならないよう1段に1台の点で出る", async ({ page }) => {
  // iPhone の確かめ（2026-12-02）：10 本の縦線が重なって 7 本に見えた
  const x = await open(page, "D-01");
  await x.getByTestId("ht-pred").getByRole("radio").first().click();
  await x.getByTestId("ht-to-run").click();
  await x.getByTestId("ht-run-1").click();
  const marks = x.getByTestId("ht-last-mark");
  await expect(marks).toHaveCount(10);
  const ys = await marks.evaluateAll((els) => els.map((e) => Number(e.getAttribute("cy"))));
  expect(new Set(ys).size).toBe(10);
  // 棄却の台数と、棄却域（横軸 −4〜4 の |z|≧1.96）にある点の数が合う
  const k = Number((await x.getByTestId("ht-h1-last").textContent())!.match(/棄却 (\d+) 台/)![1]);
  const cxs = await marks.evaluateAll((els) => els.map((e) => Number(e.getAttribute("cx"))));
  const X = (v: number) => ((v + 4) / 8) * 320;
  expect(cxs.filter((v) => v <= X(-1.96) || v >= X(1.96)).length).toBe(k);
});

test("E-01 同じロットの 16 袋では 5% より大きい（約 37%）。袋の数を指で 1 袋にすると、同じ回数で作り直してちょうど 5%", async ({
  page,
}) => {
  const errs = errorsOf(page);
  const x = await open(page, "E-01");
  // 予測の段に、結果を言う反例の文を出さない
  await expect(x).not.toContainText("1 に近づく");
  await run(x, "5% より大きい", true);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ht-rate-2")).toContainText("理論 36.8%");
  near(await pctOf(x, "ht-rate-2"), 0.3685);
  const slider = x.getByRole("slider", { name: "1回の袋の数" });
  await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width * 0.66, y);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 3, y, { steps: 4 });
  await page.mouse.move(b.x - 20, y, { steps: 8 });
  await page.mouse.up();
  await expect(x.getByTestId("ht-n")).toHaveText("1 袋");
  await expect(x.getByTestId("ht-h2")).toContainText("1,000 回");
  await expect(x.getByTestId("ht-rate-2")).toContainText("理論 5%");
  // 照らしは予測で聞いた 16 袋のまま
  await expect(x.getByTestId("exp-verdict")).toContainText("「5% より大きい」");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText(/^最初の問い（16 .+）の答え合わせ$/); // issue 689
  expect(errs).toEqual([]);
});

test("F-01 2 g を 80% で見つけるいちばん少ない袋の数は 32（24 は足りず、40 は多すぎる）", async ({ page }) => {
  const x = await open(page, "F-01");
  await run(x, "40 袋");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「32 袋」");
  // 3つの袋の数を同じ回数ずつ検定して並べる（選んだ条件だけにしない）
  await expect(x.getByTestId("ht-h3")).toContainText("1,000 回");
  await expect(x.getByTestId("ht-size-24")).toContainText("理論 68.8%");
  await expect(x.getByTestId("ht-size-32")).toContainText("理論 80.7%");
  await expect(x.getByTestId("ht-size-40")).toContainText("理論 88.5%");
  // 32 袋は理論どおりでも 80% を下回ることがよくあると書く（1,000 回で約 27%）
  await expect(x.getByTestId("ht-below")).toContainText(/80% を下回ることが約 2\d% ある/);
});
