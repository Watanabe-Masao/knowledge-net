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
  const pred = x.getByRole("radiogroup", { name: "30 人の平均の山の形の予測" });
  await expect(pred.getByRole("radio")).toHaveText(["右か左に長い", "左右対称に近い", "平ら"]);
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

test("案内：q なしで開くと、開ける問い（A-01）だけを押せ、← で案内へ戻る", async ({ page }) => {
  const errs = errorsOf(page);
  await page.goto(`./?${SRC}&x=${X}`);
  const x = page.getByTestId("experiment");
  await expect(x.getByTestId("exp-group-pick")).toContainText("平均の分布の形と真ん中");
  await expect(x.getByTestId("exp-q-A-01").locator("xpath=self::button")).toHaveCount(1);
  await expect(x.getByTestId("exp-q-A-02")).toContainText("まだ");
  await expect(x.getByTestId("exp-q-A-02").locator("xpath=self::div")).toHaveCount(1);
  await x.getByTestId("exp-q-A-01").click();
  await expect(x.getByTestId("exp-question")).toContainText("平均の分布の形");
  await x.getByRole("button", { name: "戻る" }).click();
  await expect(x.getByTestId("exp-group-pick")).toBeVisible();
  expect(errs).toEqual([]);
});
