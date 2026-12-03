// 相関・回帰の実験室（model: scatter。kn-experiment の改訂19。stats2-course の issue 609）。
// 確かめる対象：問いごとの照らしが理論（engine の scatter.ts）から決まること、2つの条件を同じ組の数で作ること、
//   散らばりを2倍する問いは同じ乱数で作ること（組ごとに r は下がる）、観察のつまみを指で動かしても同じ組の数で作り直すこと。
// 想定する故障：照らしの選び肢と答えがずれる・r の中央値の理論の取り違え・b＝r·s_y/s_x が組ごとに成り立たない計算・
//   ④-59 の割合（14.1%・0.49%）の取り違え・気温をそろえた中の相関を全体と取り違える・傾きの揺れの比の取り違え・曲がりのずれの向き。
// 見つけ方：各問いで選び肢を選び、✓／✗ と、タイルの理論の数・起こした数を見る。
// 既存との違い：計算の正しさは engine の scatter.test.ts。ここは画面が理論の値を正しい所に出し、照らしを決めているか。
import { test, expect, type Page } from "@playwright/test";
import { smallChartText } from "./sheet";

const SRC = "src=sample/stats2.json";
const X = encodeURIComponent("stats2:EXP-corr");
const errorsOf = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

const open = async (page: Page, q: string) => {
  await page.goto(`./?${SRC}&x=${X}&q=${encodeURIComponent(`stats2:corr-${q}`)}`);
  return page.getByTestId("experiment");
};
const run = async (x: ReturnType<Page["getByTestId"]>, pred: string | RegExp, two = true) => {
  await x
    .getByTestId("sc-pred")
    .getByRole("radio", { name: pred, exact: typeof pred === "string" })
    .click();
  await x.getByTestId("sc-to-run").click();
  await x.getByTestId("sc-run-1000").click();
  await expect(x.getByTestId("sc-h1")).toContainText("1,000 組");
  if (two) await expect(x.getByTestId("sc-h2")).toContainText("1,000 組");
  await x.getByTestId("sc-to-observe").click();
};
// 散布図の字が枠（viewBox の幅）の中に収まる。凡例を1行にしていたとき「○：枠の外」が付くと右端で切れた（公開前のレビュー 3回目）
const fitsWidth = async (x: ReturnType<Page["getByTestId"]>) => {
  const over = await x.getByTestId("sc-plot").evaluateAll((svgs) =>
    svgs.flatMap((svg) => {
      const w = (svg as SVGSVGElement).viewBox.baseVal.width;
      return [...svg.querySelectorAll("text")]
        .map((t) => ({ t: t.textContent ?? "", r: t.getBBox().x + t.getBBox().width }))
        .filter((o) => o.r > w + 0.5)
        .map((o) => `${o.t}（右端 ${Math.round(o.r)} ＞ ${w}）`);
    }),
  );
  expect(over).toEqual([]);
};
const num = async (x: ReturnType<Page["getByTestId"]>, id: string) =>
  Number(await x.getByTestId(id).locator("b").textContent());

test("A-01 散らばりを2倍にすると r は約 0.78 に下がり、b の真ん中は 1 のまま", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "A-01");
  await run(x, /^r は約 0\.7\d に下がり/);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("sc-rmed-1")).toContainText("理論 0.9");
  await expect(x.getByTestId("sc-rmed-2")).toContainText("理論 0.7");
  // 起こした真ん中も理論の近く（1000 組の中央値。5 標準誤差の目安で 0.03）
  expect(Math.abs((await num(x, "sc-bmed-1")) - 1)).toBeLessThan(0.03);
  expect(Math.abs((await num(x, "sc-bmed-2")) - 1)).toBeLessThan(0.05);
  // 同じ乱数で作るので、b の揺れはちょうど2倍（画面の数は小数2けたに丸めているので、丸めの分だけ幅を見る）
  const ratio = (await num(x, "sc-bsd-2")) / (await num(x, "sc-bsd-1"));
  expect(ratio).toBeGreaterThan(1.85);
  expect(ratio).toBeLessThan(2.15);
  // いちばん新しい組は同じ乱数なので、r は σ＝3 のほうが必ず小さい
  const lastR = async (id: string) => Number((await x.getByTestId(id).textContent())!.match(/r＝(-?[\d.]+)/)![1]);
  expect(await lastR("sc-h2-last")).toBeLessThan(await lastR("sc-h1-last"));
  await expect(x.getByTestId("sc-plot").first()).toBeVisible();
  // 図の字は実寸 11px 以上で、左右の端で切れない（画面の原則 6。stats2-course の issue 664。観察の段の図を見る）
  expect(await smallChartText(x)).toEqual([]);
  await expect(x.getByTestId("sc-band")).toContainText("b の標準偏差（σ＝3）：");
  // 行が多いので、どれかが外に出る確率も出す（同じ乱数の 6 行なので、和で抑えた最大）
  await expect(x.getByTestId("sc-band")).toContainText("6 行のどれかが外に出るのは、最大で約 30%");
  expect(errs).toEqual([]);
});

test("散布図の凡例は、枠の外の点があっても右端で切れない", async ({ page }) => {
  // 枠の外の点は乱数しだい（1組で約 0.5%）なので、種を決めて起こす。画面の種は Date.now() の下5けたで、
  // 種 35 は最初の1組に枠の外の点が出る（engine の scatterSet で探した。種の作り方を変えたら探し直す）
  await page.clock.setFixedTime(new Date(35));
  const x = await open(page, "A-01");
  await x.getByTestId("sc-pred").getByRole("radio").first().click();
  await x.getByTestId("sc-to-run").click();
  await x.getByTestId("sc-run-1").click();
  expect((await x.getByTestId("sc-legend").allTextContents()).some((t) => t.includes("○"))).toBe(true);
  await fitsWidth(x);
});

test("組を増やして目安の範囲が狭くなっても、両端が同じ数の幅のない範囲に見せない", async ({ page }) => {
  // iPhone の確かめ（2026-12-02）：A-01 を 4,000 組にすると「b の標準偏差（σ＝1.5）：0.15〜0.15」と出た
  const x = await open(page, "A-01");
  await x.getByTestId("sc-pred").getByRole("radio").first().click();
  await x.getByTestId("sc-to-run").click();
  // 作っている間の押し直しは受け付けないので、1回ずつ作り終わるのを待つ
  for (let i = 1; i <= 4; i++) {
    await x.getByTestId("sc-run-1000").click();
    await expect(x.getByTestId("sc-h1")).toContainText(`${i},000 組`);
  }
  await x.getByTestId("sc-to-observe").click();
  const ranges = [...(await x.getByTestId("sc-band").innerText()).matchAll(/(-?\d+(?:\.\d+)?)〜(-?\d+(?:\.\d+)?)/g)];
  expect(ranges.length).toBe(6);
  expect(ranges.filter((m) => m[1] === m[2]).map((m) => m[0])).toEqual([]);
});

test("A-02 b と r·s_y/s_x は、どの組でもちょうど等しい", async ({ page }) => {
  const x = await open(page, "A-02");
  await run(x, "多くの組の平均でだけ等しい", false);
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「どの組でもちょうど等しい」");
  await expect(x.getByTestId("sc-diff").locator("b")).toHaveText("0");
});

test("B-01 r が 0.5 くらいの組の R² は約 25%", async ({ page }) => {
  const x = await open(page, "B-01");
  await run(x, "約 25%", false);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("sc-r2eq").locator("b")).toHaveText("0");
  await expect(x.getByTestId("sc-legend").nth(1)).toContainText("点線：R²＝r²");
  expect(Math.abs((await num(x, "sc-r2near")) - 0.25)).toBeLessThan(0.03);
});

test("C-01 関係がないとき |r|≧0.5 は 10 点で 14.1%、30 点で 0.49%（④-59）", async ({ page }) => {
  const errs = errorsOf(page);
  const x = await open(page, "C-01");
  await run(x, "10 点で約 14%、30 点で約 0.49%");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("exp-verdict")).toContainText("10 点で 14.1%");
  await expect(x.getByTestId("sc-tail-1")).toContainText("理論 14.1%");
  await expect(x.getByTestId("sc-tail-2")).toContainText("理論 0.5%");
  await expect(x.getByTestId("sc-band")).toContainText("二項分布から");
  // 2行は別々に作るので、行ごとの入る確率（二項分布で正確）の余事象。1,000 組で約 7.9%（渡辺さんの別の計算で 7.93%。固定の「約 9%」にしない。issue 659）
  await expect(x.getByTestId("sc-band")).toContainText("どちらかが外に出るのは約 7.9%");
  expect(errs).toEqual([]);
});

test("D-01 全体の相関は正、気温をそろえた中の相関は 0 のまわり", async ({ page }) => {
  const x = await open(page, "D-01");
  // 予測の段に実験の作り方（気温だけでつながる）を出し、「偏相関」の名前は観察まで出さない（公開前のレビュー 2回目）
  await expect(x.getByTestId("sc-story")).toContainText("気温を通してだけつながる");
  await expect(x).not.toContainText("偏相関");
  await run(x, "全体は約 0.8、気温をそろえた中は 0 のまわり", false);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  expect(Math.abs(await num(x, "sc-within"))).toBeLessThan(0.05);
  // 揺れの目安は正確な分布（偏相関は t(n−3)）から、数を持って出す
  await expect(x.getByTestId("sc-band")).toContainText("気温をそろえた中の r の中央値：");
  // 0 をはさむ範囲は3けたで出す
  await expect(x.getByTestId("sc-band")).toContainText(/中央値：-0\.\d{3}〜0\.\d{3}/);
  // 全体の r の縦線は、日数を限りなく増やしたときの値と名乗る（30 日の理論と取り違えない）
  await expect(x.getByTestId("sc-hist").first()).toContainText("縦線：日数を限りなく増やしたときの値");
  expect(await num(x, "sc-all")).toBeGreaterThan(0.3);
  // 気温の群は形でも分ける（色だけで伝えない）
  await expect(x.getByTestId("sc-legend").first()).toContainText("形は●20℃");
  await fitsWidth(x);
});

test("E-01 曲がった平均では x＝10 の見込みが本当の平均より低いまま。点の数を指で増やしても縮まない", async ({
  page,
}) => {
  const errs = errorsOf(page);
  const x = await open(page, "E-01");
  await run(x, "高い");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「低い」");
  expect(await num(x, "sc-gap-2")).toBeLessThan(-2);
  expect(Math.abs(await num(x, "sc-gap-1"))).toBeLessThan(0.5);
  const slider = x.getByRole("slider", { name: "1組の点の数" });
  await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const b = (await slider.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + 10, y);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, y, { steps: 4 });
  await page.mouse.move(b.x + b.width + 20, y, { steps: 8 });
  await page.mouse.up();
  await expect(x.getByTestId("sc-n")).toHaveText("40 点");
  await expect(x.getByTestId("sc-h2")).toContainText("1,000 組");
  expect(await num(x, "sc-gap-2")).toBeLessThan(-2);
  expect(errs).toEqual([]);
});

test("F-01 傾きの揺れは x の幅を2倍にするほうが小さい（0.5 倍と約 0.74 倍）", async ({ page }) => {
  const x = await open(page, "F-01");
  await run(x, "同じ幅で点を2倍に増やす（0〜10 に 20 点）");
  await expect(x.getByTestId("exp-verdict")).toContainText("✗");
  await expect(x.getByTestId("exp-verdict")).toContainText("「x の幅を2倍に広げる（0〜20 に 10 点）」");
  expect(await num(x, "sc-bsd-1")).toBeLessThan(await num(x, "sc-bsd-2"));
  // 2行は別々の乱数で、標準偏差の目安はそれぞれちょうど 5% 外に出る（χ²）ので、余事象 1−0.95²＝9.75%（issue 659）
  await expect(x.getByTestId("sc-band")).toContainText("2 行は別々に作るので、どれかが外に出るのは約 9.8%");
});
