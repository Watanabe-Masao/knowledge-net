// 中心極限定理の実験室（model: xbar。kn-experiment の改訂15。stats2-course の issue 609）の問い A-01（開く先 shape）。
// 見本（教材の公開データの写し）にはまだ EXP-clt がないので、教材の build が書き出した定義（fixtures/exp-clt.json）を見本に足して読む。
// 教材を公開して見本を取り込んだら、写しの定義を外して見本のものを使う。
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const clt = JSON.parse(readFileSync("tests/e2e/fixtures/exp-clt.json", "utf8")) as { id: string };

const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-clt");
const Q = encodeURIComponent("stats2:clt-A-01");
const errorsOf = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    if (!d.experiments.some((e: { id: string }) => e.id === clt.id)) d.experiments.push(clt);
    // 教材でまだ開いていない問いを、このテストの中だけ開く（教材の次の公開で open を足す）
    const ex = d.experiments.find((e: { id: string }) => e.id === clt.id);
    const OPEN: Record<string, string> = {
      "A-02": "center",
      "B-01": "width",
      "B-02": "cover",
      "F-01": "apply",
      "C-01": "pop",
      "E-01": "break:sametime",
    };
    for (const g of ex.catalog)
      for (const it of g.items) for (const [k, o] of Object.entries(OPEN)) if (it.id.endsWith(k)) it.open = o;
    await r.fulfill({ json: d });
  });
});

// 確かめる対象：A-01 の流れと、照らしが理論から決まること。
//   予測：1人分の分布の図が予測の前から見え、選び肢は3つ。照らしは理論の歪度（待ち時間は 2÷√30≒0.37 で「左右対称に近い」）。
//   実験：1人分と 30 人の平均を同じ組の数ずつ起こす（#121）。
//   観察：n を 4 倍（30→120 は上限の外なので 25→100）にすると理論の歪度が半分（2÷√n）。
//   考察：1人分の歪度 2 と 2÷√30 の数。
//   案内：q なしで開くと、A-01 だけが開け、ほかは「まだ」。
// 想定する故障：照らしを予測や実験の値で決める・2つのヒストグラムの組の数がずれる・n を変えても理論が動かない（√n を n にするなど）・
//   定義が画面に届かず二項の実験室が開く・開けない問いを押せてしまう。
// 見つけ方：選び肢「平ら」→ ✗ と「左右対称に近い」、組の数の2つの札、n を動かした後の理論の歪度、考察の数、案内の札。
// 既存との違い：二項・値の表の実験室のテスト（binom-*・table-*）は別の model。母集団と標本平均の数の正しさは engine の xbar.test.ts。
// 検出の確かめ（2026-11-30）：Experiment.tsx の振り分けを外すと（二項の画面が開く）、shapeOf の境目を 0.3 にすると（照らしが「右か左に長い」）落ちることを見た
test("A-01：1人分と 30 人の平均を同じ組の数で起こし、形の予測を理論で照らす", async ({ page }) => {
  const errs = errorsOf(page);
  await page.goto(`./?${SRC}&x=${X}&q=${Q}`);
  const x = page.getByTestId("experiment");
  await expect(x.getByTestId("exp-question")).toContainText("平均の分布の形");
  await x.getByRole("radio", { name: /待ち時間/ }).click();
  await expect(x.getByRole("img", { name: "1人分の値の分布" })).toBeVisible();
  const pred = x.getByTestId("xbar-pred");
  await expect(pred.getByRole("radio")).toHaveText(["右か左に長い", "平ら", "左右対称に近い"]);
  await pred.getByRole("radio", { name: "平ら" }).click();
  await x.getByTestId("xbar-to-run").click();
  await x.getByTestId("xbar-run-1000").click();
  await expect(x.getByTestId("xbar-k2")).toHaveText("1000 組");
  await expect(x.getByTestId("xbar-k1")).toHaveText("1000 組");
  await x.getByTestId("xbar-to-observe").click();
  const v = x.getByTestId("exp-verdict");
  await expect(v).toContainText("✗ 予測と違った");
  await expect(v).toContainText("「左右対称に近い」（理論）");
  await expect(x.getByTestId("xbar-skew-1")).toContainText("理論 2");
  await expect(x.getByTestId("xbar-skew-n")).toContainText("理論 0.37");
  // n を 25 → 100（4倍）にすると、理論の歪度は 0.4 → 0.2（2÷√n）
  const slider = x.getByRole("slider", { name: "何人分を平均するか" });
  await slider.fill("25");
  await expect(x.getByTestId("xbar-skew-n")).toContainText("理論 0.4");
  await slider.fill("100");
  await expect(x.getByTestId("xbar-n")).toHaveText("100 人");
  await expect(x.getByTestId("xbar-skew-n")).toContainText("理論 0.2");
  await x.getByRole("button", { name: /理由を考える/ }).click();
  await expect(x.getByTestId("xbar-reason")).toContainText("2÷√30＝0.37");
  expect(errs).toEqual([]);
});

test("案内：q なしで開くと、開ける問いを押せ、← で案内へ戻る", async ({ page }) => {
  const errs = errorsOf(page);
  await page.goto(`./?${SRC}&x=${X}`);
  const x = page.getByTestId("experiment");
  await expect(x.getByTestId("exp-group-pick")).toContainText("平均の分布の形と真ん中");
  await expect(x.getByTestId("exp-q-A-01").locator("xpath=self::button")).toHaveCount(1);
  await expect(x.getByTestId("exp-q-A-02").locator("xpath=self::button")).toHaveCount(1);
  await x.getByTestId("exp-q-A-01").click();
  await expect(x.getByTestId("exp-question")).toContainText("平均の分布の形");
  await x.getByRole("button", { name: "戻る" }).click();
  await expect(x.getByTestId("exp-group-pick")).toBeVisible();
  expect(errs).toEqual([]);
});

const open = async (page: Page, q: string) => {
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:clt-${q}`)}`);
  return page.getByTestId("experiment");
};
const runAndObserve = async (x: ReturnType<Page["getByTestId"]>) => {
  await x.getByTestId("xbar-to-run").click();
  await x.getByTestId("xbar-run-1000").click();
  await expect(x.getByTestId("xbar-k2")).toHaveText("1000 組");
  await x.getByTestId("xbar-to-observe").click();
};

// 確かめる対象：形のほかの問い（center・width・cover・apply）が、それぞれの理論で照らし、比べる2つの n を正しく取ること。
// 想定する故障：照らしの選び肢の番号がずれる・width で 2つの図の窓が違う（幅を比べられない）・apply で選んだ倍率で起こさない・
//   cover の帯の線と割合の数が出ない・理論の標準誤差を σ÷n にする（engine の xbar.test.ts と別に、画面の数の出し方を見る）。
// 見つけ方：各問いで違う選び肢を選び、✗ と理論の文、タイルの理論の数（待ち時間 σ＝5）を見る。
// 検出の確かめ（2026-11-30）：pairOf の apply を 10×選んだ倍率から 10×9 に固定すると「30 人の平均」で、width の窓を n ごとにすると図の目盛りで落ちることを見た
test("A-02 真ん中：n を変えても μ のまま。タイルは並べた平均の平均と理論 μ", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-02");
  await x
    .getByTestId("xbar-pred")
    .getByRole("radio", { name: /大きい方へ/ })
    .click();
  await runAndObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗ 予測と違った");
  await expect(x.getByTestId("exp-verdict")).toContainText("μ（母集団の平均）のまま動かない");
  await expect(x.getByTestId("xbar-mean-n")).toContainText("理論 5分");
  await expect(x.getByTestId("xbar-ref").first()).toContainText("μ");
  await x.getByRole("button", { name: /理由を考える/ }).click();
  await expect(x.getByTestId("xbar-reason")).toContainText("E(X̄)＝μ");
  expect(errs).toEqual([]);
});

test("B-01 散らばり：25 人と 100 人を同じ横軸で。理論の標準偏差は 1 と 0.5、比は 0.5", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "B-01");
  await x.getByTestId("xbar-pred").getByRole("radio", { name: "半分になる" }).click();
  await runAndObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("xbar-sd-1")).toContainText("理論 1分");
  await expect(x.getByTestId("xbar-sd-n")).toContainText("理論 0.5分");
  await expect(x.getByTestId("xbar-ratio")).toContainText("1÷√4＝0.5");
  // 同じ横軸：2つの図の目盛りの字が同じ
  const hs = x.getByTestId("xbar-hist");
  await expect(hs.nth(1).locator("text")).toHaveText(await hs.nth(0).locator("text").allTextContents());
  await expect(x.getByTestId("xbar-zoom")).toHaveCount(0);
  expect(errs).toEqual([]);
});

test("B-02 ±2×標準誤差：線が2本、入った組の割合、理論は約 95.4%", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "B-02");
  await x.getByTestId("xbar-pred").getByRole("radio", { name: "約 68 組" }).click();
  await runAndObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("約 95 組");
  await expect(x.getByTestId("xbar-ref")).toHaveCount(2);
  await expect(x.getByTestId("xbar-cover")).toContainText(/\d+(\.\d)? 組/);
  await expect(x.getByTestId("xbar-band")).toContainText(/入ったのは \d+ \/ 1,000 組/);
  expect(errs).toEqual([]);
});

test("F-01 応用：選んだ倍率（3倍＝30 人）で起こし、照らしは 9倍", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "F-01");
  await x.getByTestId("xbar-pred").getByRole("radio", { name: /^3倍/ }).click();
  await x.getByTestId("xbar-to-run").click();
  await expect(x.getByText("30 人の平均").first()).toBeVisible();
  await x.getByTestId("xbar-run-1000").click();
  await expect(x.getByTestId("xbar-k2")).toHaveText("1000 組");
  await x.getByTestId("xbar-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✗ 予測と違った");
  await expect(x.getByTestId("exp-verdict")).toContainText("「9倍」");
  await expect(x.getByTestId("xbar-ratio")).toContainText("1÷√3＝0.58");
  expect(errs).toEqual([]);
});

// 確かめる対象：C-01（母集団の形どうし）と E-01（反例：同じ時刻に並んだ n 人）。
// 想定する故障：独立の側に1人ずつの上乗せを入れない（崩す条件が2つになる。理論 0.63分 のまま）・テーマごとの起こし方の組の数がずれる・照らしを実験の歪度で決める（理論では待ち時間 2÷√10＝0.63 がいちばん）・
//   反例で共通のずれを入れ忘れる（独立と同じになる）・理論の標準偏差を σ÷√n のままにする。
// 見つけ方：C-01 で全部のテーマの組の数、照らしの名前と理論の歪度。E-01 で2つのタイルの理論（独立 √((25＋4)÷64)＝0.67分 と 同じ時刻 √(25÷64＋4)＝2.1分。1人分の分布をそろえて独立だけを崩す）と、実験の標準偏差が 1.5 分より大きいこと。
// 検出の確かめ（2026-11-30）：XbarBreakQ の useMeans に commonSd を渡さないと実験の標準偏差で、照らしを n＝10 でなく n＝1 の歪度で決めても待ち時間のままなので、
//   照らしの名前ではなく理論の歪度の字（0.63）で落ちることを見た
test("C-01 母集団の形どうし：全部のテーマで 10 人の平均を同じ組の数。照らしは理論の歪度（待ち時間）", async ({
  page,
}) => {
  const errs = errorsOf(page);
  const x = await open(page, "C-01");
  await x.getByTestId("xbar-pred").getByRole("radio", { name: "2つの売場の客" }).click();
  await x.getByTestId("xbar-to-run").click();
  await x.getByTestId("xbar-run-1000").click();
  for (const id of ["wait", "dice", "buy", "shop2"])
    await expect(x.getByTestId(`xbar-pop-${id}`)).toContainText("1000 組");
  await x.getByTestId("xbar-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("✗ 予測と違った");
  await expect(x.getByTestId("exp-verdict")).toContainText("「待ち時間」（理論：歪度0.63）");
  await expect(x.getByTestId("xbar-pop-skew-buy")).toContainText("理論 0.47");
  await x.getByRole("button", { name: /理由を考える/ }).click();
  await expect(x.getByTestId("xbar-reason")).toContainText("n＝2 で3つ");
  expect(errs).toEqual([]);
});

test("E-01 反例：同じ時刻に並んだ 64 人は、独立の 64 人より散らばる（σ÷√n まで縮まない）", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "E-01");
  await expect(x.getByTestId("xbar-break-text")).toContainText("同じ時刻に並んだ n 人");
  await x.getByTestId("xbar-pred").getByRole("radio", { name: "ほぼ同じ" }).click();
  await runAndObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗ 予測と違った");
  await expect(x.getByTestId("xbar-sd-indep")).toContainText("理論 0.67分");
  await expect(x.getByTestId("xbar-sd-common")).toContainText("理論 2.1分");
  // 中心極限定理（④-6b）で見る量：標準化した値の標準偏差。独立は 1、同じ時刻は √((25＋64×4)÷29)＝3.11
  await expect(x.getByTestId("xbar-z-indep")).toContainText("理論 1");
  await expect(x.getByTestId("xbar-z-common")).toContainText("理論 3.11");
  const got = Number((await x.getByTestId("xbar-sd-common").locator("b").innerText()).replace(/[^\d.]/g, ""));
  expect(got).toBeGreaterThan(1.5);
  expect(errs).toEqual([]);
});
