// 信頼区間の実験室（model: ci。kn-experiment の改訂17。stats2-course の issue 609）。
// 見本にはまだ EXP-ci がないので、教材の build が書き出した定義（fixtures/exp-ci.json）を見本に足して読む。教材の公開後に見本を取り込み、写しを外す。
// 確かめる対象：問いごとの照らしが理論（engine の ciCoverage・ciWidth）から決まること、2つの条件を同じ本数で起こすこと、
//   反例のつまみを指で動かしても同じ本数で作り直すこと（つまみは fill でなく指の操作で。docs/rollout.md の 2026-12-01 の直し）。
// 想定する故障：照らしの選び肢の字と答えがずれる・幅の理論を σ/n にする・99% の点を 1.96 のままにする・t の区間と 1.96 の区間を取り違える・
//   偏りを足し忘れる・つまみを離したあとに 0 本に戻る・つまみで反例の照らしが変わる・割合の区間で p を取り違える・予測し直しで前の区間が残る。
// 見つけ方：各問いで違う選び肢を選び、✗ と理論の文、タイルの理論の数（購入額 σ＝800円：誤差幅 314円・157円・412円、246 人で 99.9円、含む割合 95%・99%・87.8%・11.5%、割合 45.4%）。
// 既存との違い：中心極限定理の実験室（xbar-shape.spec.ts）は別の model。区間の作り方と含む確率の正しさは engine の ci.test.ts。
// 検出の確かめ（2026-12-01）：level の 99% 区間を 95% のまま作る・偏りを渡さない・つまみの作り直しを外す・反例の照らしをいまの n で決める・予測し直しで空にしないと落ちることを見た
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const ci = JSON.parse(readFileSync("tests/e2e/fixtures/exp-ci.json", "utf8")) as { id: string };
const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-ci");
const errorsOf = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    if (!d.experiments.some((e: { id: string }) => e.id === ci.id)) d.experiments.push(ci);
    await r.fulfill({ json: d });
  });
});

const open = async (page: Page, q: string) => {
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:ci-${q}`)}`);
  return page.getByTestId("experiment");
};
const run = async (x: ReturnType<Page["getByTestId"]>, pred: string | RegExp) => {
  await x
    .getByTestId("ci-pred")
    .getByRole("radio", { name: pred, exact: typeof pred === "string" })
    .click();
  await x.getByTestId("ci-to-run").click();
  await x.getByTestId("ci-run-1000").click();
  await expect(x.getByTestId("ci-k2")).toContainText("/ 1000 本");
  await expect(x.getByTestId("ci-k1")).toContainText("/ 1000 本");
  await x.getByTestId("ci-to-observe").click();
};

test("A-01：95% 区間を何本も作ると約95% が含む。10 人でも 40 人でも同じ", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-01");
  await expect(x.getByTestId("ci-pred").getByRole("radio")).toHaveText(["50 本くらい", "100 本全部", "95 本くらい"]);
  await expect(x.getByTestId("ci-story")).toContainText("分かっているとする");
  await run(x, "50 本くらい");
  const v = x.getByTestId("exp-verdict");
  await expect(v).toContainText("✗ 予測と違った");
  await expect(v).toContainText("「95 本くらい」");
  await expect(x.getByTestId("ci-cov-1")).toContainText("理論 95%");
  await expect(x.getByTestId("ci-cov-2")).toContainText("理論 95%");
  await expect(x.getByTestId("ci-band")).toContainText("いまの各 1,000 本");
  await expect(x.getByTestId("ci-stack")).toHaveCount(2);
  await x.getByRole("button", { name: /理由を考える/ }).click();
  await expect(x.getByTestId("ci-reason")).toContainText("1本の区間の確率ではない");
  // 予測し直すと、2つとも空になる（前の区間を残したまま観察へ進めない）
  await x.getByRole("button", { name: "もう一度予測する" }).click();
  await x.getByTestId("ci-pred").getByRole("radio", { name: "95 本くらい" }).click();
  await x.getByTestId("ci-to-run").click();
  await expect(x.getByTestId("ci-k1")).toHaveText("0 本");
  await expect(x.getByTestId("ci-k2")).toHaveText("0 本");
  expect(errs).toEqual([]);
});

test("A-02：動くのは区間。σ を知らない区間は誤差幅も1本ずつ違う。含む割合は見せない", async ({ page }) => {
  const x = await open(page, "A-02");
  await run(x, "区間");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ci-h-1")).toContainText("どの区間も同じ");
  await expect(x.getByTestId("ci-h-2")).toContainText("標本ごとに違う");
  await expect(x.getByTestId("ci-cov-1")).toHaveCount(0);
});

test("B-01・B-02：誤差幅の理論（σ＝800円：314円 → 157円、99% で 412円）と 99% の含む割合", async ({ page }) => {
  let x = await open(page, "B-01");
  await run(x, "4分の1になる");
  await expect(x.getByTestId("exp-verdict")).toContainText("「半分になる」");
  await expect(x.getByTestId("ci-w-1")).toContainText("理論 314円");
  await expect(x.getByTestId("ci-w-2")).toContainText("理論 157円");
  x = await open(page, "B-02");
  await run(x, "広くなる");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("ci-w-2")).toContainText("理論 412円");
  await expect(x.getByTestId("ci-cov-1")).toContainText("理論 95%");
  await expect(x.getByTestId("ci-cov-2")).toContainText("理論 99%");
});

test("F-01：誤差幅を 100円以下にするには 246 人。選んだ 100 人では 157円", async ({ page }) => {
  const x = await open(page, "F-01");
  await run(x, "100 人");
  await expect(x.getByTestId("exp-verdict")).toContainText("「246 人」");
  await expect(x.getByTestId("exp-verdict")).toContainText("選んだ 100 人では誤差幅 157円");
  await expect(x.getByTestId("ci-w-2")).toContainText("理論 157円");
});

test("C-01：s と 1.96 のまま 5 人だと 87.8%、t 分布の点で 95%。場面の文は σ を知らない", async ({ page }) => {
  const x = await open(page, "C-01");
  await expect(x.getByTestId("ci-story")).toContainText("σ（母集団の標準偏差）は分からないとする");
  await run(x, "95 本くらい");
  await expect(x.getByTestId("exp-verdict")).toContainText("「95 本より少ない」");
  await expect(x.getByTestId("ci-cov-1")).toContainText("理論 95%");
  await expect(x.getByTestId("ci-cov-2")).toContainText("理論 87.8%");
});

test("E-02：p＝0.02・30 人の割合の区間は 45.4% しか含まない", async ({ page }) => {
  const x = await open(page, "E-02");
  await run(x, "95 本くらい");
  await expect(x.getByTestId("exp-verdict")).toContainText("「60 本より少ない」");
  await expect(x.getByTestId("ci-cov-2")).toContainText("理論 45.4%");
});

test("E-01（反例）：偏った取り方の 160 人は 11.5%。つまみを指で動かしても同じ本数で作り直し、照らしは 160 人のまま", async ({
  page,
}) => {
  const errs = errorsOf(page);
  const x = await open(page, "E-01");
  await expect(x.getByTestId("ci-break-text")).toContainText("ピークの時間だけ調べた");
  // 予測の前に結果（狭い区間がまるごと外れる）を見せない
  await expect(x.getByTestId("ci-break-text")).not.toContainText("外れ");
  await run(x, "95 本くらい");
  const v = x.getByTestId("exp-verdict");
  await expect(v).toContainText("「20 本より少ない」");
  await expect(x.getByTestId("ci-cov-2")).toContainText("理論 11.5%");
  // つまみを指で動かす（押す → 動かす → 離す）。前の形（離したときに作り直す）では iPhone で 0 本に戻った
  const slider = x.getByRole("slider", { name: "何人から作るか" });
  await slider.scrollIntoViewIfNeeded();
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  const xAt = (n: number) => b.x + ((n - 10) / (400 - 10)) * b.width;
  await page.mouse.move(xAt(160), y);
  await page.mouse.down();
  await page.mouse.move(xAt(20), y, { steps: 8 });
  await page.mouse.up();
  const n = Number((await x.getByTestId("ci-n").innerText()).replace(/[^\d]/g, ""));
  expect(n).toBeLessThan(60);
  await expect(x.getByTestId("ci-k2")).toContainText("/ 1000 本");
  await expect(x.getByTestId("ci-k1")).toContainText("/ 1000 本");
  // 照らしは予測で聞いた 160 人のまま（つまみで答えが替わらない）
  await expect(v).toContainText("「20 本より少ない」");
  await expect(v).toContainText("160 人");
  await expect(x.getByTestId("ci-now")).toContainText(`いまの ${n} 人`);
  expect(errs).toEqual([]);
});
