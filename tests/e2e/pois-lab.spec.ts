// ポアソン分布の実験室（model: count。kn-experiment の改訂18。stats2-course の issue 609）。
// 確かめる対象：問いごとの照らしが理論（engine の countPmf・countMoments）から決まること、2つの条件を同じ時間数で起こすこと、
//   観察のつまみを指で動かしても同じ時間数で数え直すこと（つまみは fill でなく指の操作で。docs/rollout.md）、
//   反例で「時間帯で分けて数える」と、割合が時刻で変わる起き方（E-01）だけが平均≒分散に戻ること。
// 想定する故障：照らしの選び肢の字と答えがずれる・区切りの数を取り違える（0 件の理論が e⁻³ にならない）・上限のある数え方を二項にしない・
//   分散の理論を λ² にする・2時間の枠を λ のまま数える・時刻の割合を乱数で選ぶ・時間帯で分けた数を取り違える・つまみを離すと 0 時間に戻る。
// 見つけ方：各問いで選び肢を選び、✓／✗ と理論の文、タイルの理論の数（いちばん多い 2 件、0 件 100 時間あたり 2.8・5、6 件以上 0・8.4、
//   分散 1・9、受けきれない枠 4.3%、昼の分散 5・ほか 1、続けて来る時間の分散 約 9.4）を見る。
// 既存との違い：件数の起き方と理論の正しさは engine の count.test.ts。ここは画面が理論の値を正しい所に出し、照らしを決めているか。
// 検出の確かめ（2026-12-02）：観察のつまみの作り直しを外す・昼の時間の分け方を取り違える・上側の確率を 1−Σ にして 0 とちょうど比べる形（公開前のレビューで見つかった形）に戻すと落ちることを見た。
import { test, expect, type Page } from "@playwright/test";
import { smallChartText } from "./sheet";

const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-pois");
const errorsOf = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

const open = async (page: Page, q: string) => {
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:pois-${q}`)}`);
  return page.getByTestId("experiment");
};
const run = async (x: ReturnType<Page["getByTestId"]>, pred: string | RegExp, two = true) => {
  await x
    .getByTestId("count-pred")
    .getByRole("radio", { name: pred, exact: typeof pred === "string" })
    .click();
  await x.getByTestId("count-to-run").click();
  await x.getByTestId("count-run-1000").click();
  await expect(x.getByTestId("count-h1")).toContainText(/1,000 (時間|枠)/);
  if (two) await expect(x.getByTestId("count-h2")).toContainText("1,000 時間");
  await x.getByTestId("count-to-observe").click();
};

test("A-01 平均 2.5 件のいちばん多い件数は 2 件（平均より少ない）", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-01");
  await run(x, "2 件", false);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("count-mode")).toContainText("理論 2 件");
  // 図の字は実寸 11px 以上で、左右の端で切れない（画面の原則 6。stats2-course の issue 664。観察の段の図を見る）
  expect(await smallChartText(x)).toEqual([]);
  // 揺れの目安は二項分布（2 件・3 件の時間の数）
  await expect(x.getByTestId("count-band")).toContainText("2 件の時間：");
  // 同じ時間から数えた2行は、行ごとの外に出る確率（二項分布で正確）の和で抑える（issue 659）
  await expect(x.getByTestId("count-band")).toContainText(
    /同じ時間から数えた2行なので、どちらかが外に出ることは、理論どおりでも最大で約 \d+(\.\d)?% ある/,
  );
  expect(errs).toEqual([]);
});

test("A-02 区切りを細かくすると 0 件は約 5 時間に落ち着く。つまみを指で動かすと同じ時間数で数え直す", async ({
  page,
}) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-02");
  await run(x, "0 時間に近づく");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗ 予測と違った");
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 5 時間」");
  await expect(x.getByTestId("count-p0-1")).toContainText("理論 2.8");
  await expect(x.getByTestId("count-p0-2")).toContainText("理論 5");
  // つまみを指で左端（10 個）へ：2つ目も 10 個になり、同じ 1,000 時間で数え直す
  const slider = x.getByRole("slider", { name: "区切りの数" });
  // 下の帯（固定）に隠れないよう、画面の真ん中に出してから指で動かす
  await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width - 12, y);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, y, { steps: 4 });
  await page.mouse.move(b.x - 20, y, { steps: 8 });
  await page.mouse.up();
  await expect(x.getByTestId("count-n")).toHaveText("10 個");
  await expect(x.getByTestId("count-h2")).toContainText("1,000 時間");
  await expect(x.getByTestId("count-p0-2")).toContainText("理論 2.8");
  // 照らしは予測で聞いた 3600 個のまま
  await expect(x.getByTestId("exp-verdict")).toContainText("「約 5 時間」");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（3,600 個に区切る）の答え合わせ"); // issue 689
  expect(errs).toEqual([]);
});

test("C-01 上限 5 件は 6 件以上が 0、上限なしは 100 時間あたり 8.4 時間", async ({ page }) => {
  const x = await open(page, "C-01");
  // 正しい選び肢で ✓ になる（上側の確率を 1−Σ で出すと上限より上に 2e-16 が残り、逆に ✗ になった。公開前のレビュー 2026-12-02）
  await run(x, "上限なしは約 8 時間（上限 5 件は 0 時間）");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("count-tail-1")).toContainText("理論 0");
  await expect(x.getByTestId("count-tail-2")).toContainText("理論 8.4");
  await expect(x.getByTestId("count-hi-label").first()).toContainText("6 件以上");
});

test("D-01 分散は平均と同じ（1 と 9）", async ({ page }) => {
  const x = await open(page, "D-01");
  await run(x, /^平均と同じ/);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("count-var-1")).toContainText("理論 1");
  // ポアソン分布の理論 λ を出す（区切りの二項分布の 8.98 ではない）
  await expect(x.getByTestId("count-var-2")).toContainText("理論 9");
  // 「理論」の値だけを見る。前は欄の全体から 8.98 を探し、乱数で起こした結果の分散がたまたま 8.98 になると落ちた（CI 2026-12-29）
  await expect(x.getByTestId("count-var-2")).not.toContainText("理論 8.98");
});

test("F-01 2時間の枠は 10 件まで受けられれば、受けきれない枠は 5% 以下", async ({ page }) => {
  const x = await open(page, "F-01");
  await run(x, "11 件", false);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「10 件」");
  await expect(x.getByTestId("count-over")).toContainText("11 件まで");
  // 横軸は 2時間の枠の件数（1時間ではない）
  await expect(x.getByTestId("count-bars")).toContainText("横：2時間の枠の件数");
});

test("E-01 昼に集中する来店：まとめると分散 7、時間帯で分けると平均≒分散に戻る", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "E-01");
  // 予測の段に、結果を言う反例の文を出さない
  await expect(x).not.toContainText("分散（7）");
  await run(x, "平均より大きい");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("count-var-2")).toContainText("理論 7");
  await expect(x.getByTestId("count-part-noon")).toHaveCount(0);
  await x.getByTestId("count-split").getByRole("radio", { name: "時間帯で分けて数える" }).click();
  // 分けると図も替わる：2つ目の図が昼の時間とほかの時間の2つになり、それぞれ 500 時間（12-02 の確認：図が変わらないと効かなかったと受け取る）
  await expect(x.getByTestId("count-part-noon")).toBeVisible();
  await expect(x.getByTestId("count-h2")).toHaveText("500 時間");
  await expect(x.getByTestId("count-h3")).toHaveText("500 時間");
  await expect(x.getByTestId("count-split-var-1")).toContainText("理論 4.99");
  await expect(x.getByTestId("count-split-mean-1")).toContainText("理論 5");
  await expect(x.getByTestId("count-split-var-2")).toContainText("理論 1");
  // 起こした数も、昼の時間を正しく分けている（昼 500 時間の平均の標準誤差は約 0.1。5 倍の幅で見る）
  const got = Number(await x.getByTestId("count-split-mean-1").locator("b").textContent());
  expect(Math.abs(got - 5)).toBeLessThan(0.5);
  const got2 = Number(await x.getByTestId("count-split-mean-2").locator("b").textContent());
  expect(Math.abs(got2 - 1)).toBeLessThan(0.25);
  expect(errs).toEqual([]);
});

test("E-02 続けて来る（1件来ると 5 分は割合が上がる）：時間帯で分けても分散は平均より大きいまま", async ({ page }) => {
  const x = await open(page, "E-02");
  await run(x, "戻る（平均と同じくらい）");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「戻らない（平均より大きいまま）」");
  await x.getByTestId("count-split").getByRole("radio", { name: "時間帯で分けて数える" }).click();
  await expect(x.getByTestId("count-split-mean-1")).toContainText("理論 3");
  await expect(x.getByTestId("count-split-var-1")).toContainText(/理論 9\.\d/);
});
