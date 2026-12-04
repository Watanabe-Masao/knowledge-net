// 標本調査の実験室（model: survey。kn-experiment の改訂25。stats2-course の issue 691）。
// 確かめる対象：問いごとの照らしが予測の条件の理論（survey.ts。主張 ④-54・77〜81）で決まり、観察の操作で変わらないこと、
//   2つの側を別々に起こして中心・標準偏差を理論と並べ、揺れの行（余事象）が出ること、観察で条件を動かすと同じ種から選び直すこと、
//   端（名簿の全部・比例配分・地区の差 0・傾向なし・五十音順・答える確率が同じ）の文、図の字の実寸。
// 想定する故障：偏りを n で小さくする・重みを付け忘れる・層化と単純無作為の比を逆にする・集落と単純無作為で世帯の数が違う・
//   系統抽出を偏ると言う・2段の確率で1段目を忘れる・無回答の側と比べる側の答える数をそろえない・照らしが観察の条件で変わる。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、教材の定義の写し（tests/fixtures/survey-lab.json）を足す。
// 既存との違い：engine の survey.test.ts は式と起こし方。ここは画面の問いの流れ。
import { readFileSync } from "node:fs";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { smallChartText } from "./sheet";

const DEF = JSON.parse(readFileSync(new URL("../fixtures/survey-lab.json", import.meta.url), "utf8"));
const X = encodeURIComponent("stats2:EXP-survey");

const open = async (page: Page, q: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    d.experiments = [...(d.experiments ?? []).filter((e: { id: string }) => e.id !== DEF.id), DEF];
    await r.fulfill({ json: d });
  });
  await page.goto(`./?src=sample/stats2.json&x=${X}&q=${encodeURIComponent(`stats2:survey-${q}`)}`);
  return page.getByTestId("experiment");
};
const pick = async (x: Locator, pred: string) => {
  await x.getByTestId("sv-pred").getByRole("radio", { name: pred, exact: true }).click();
  await x.getByTestId("sv-to-run").click();
};
const runToObserve = async (x: Locator) => {
  await x.getByTestId("sv-run-big").click();
  await expect(x.getByTestId("sv-to-observe")).toBeEnabled({ timeout: 20000 });
  await x.getByTestId("sv-to-observe").click();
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

test("A-01 名簿の偏りは選ぶ数で変わらない。中心は名簿の平均 15、町の平均 13.5。名簿の全部まで増やしても差は残る", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const x = await open(page, "A-01");
  await pick(x, "小さくなる");
  await expect(x.getByTestId("sv-strip-a-th")).toHaveCount(0); // 答えの目印は観察で初めて
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「変わらない」");
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 15");
  await expect(x.getByTestId("sv-got-2")).toContainText("理論 15");
  expect(Math.abs((await num(x.getByTestId("sv-got-2"))) - 15)).toBeLessThan(0.2);
  await expect(x.getByTestId("sv-band")).toContainText("別々に起こしている");
  await dragTo(page, x.getByTestId("sv-n"), "max");
  await expect(x.getByTestId("sv-note")).toContainText("全部調べるとばらつき（標準誤差）は 0");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（20 世帯と 160 世帯）の答え合わせ");
  await expect(x.getByTestId("exp-verdict")).toContainText("「変わらない」");
  expect(await smallChartText(x)).toEqual([]);
  expect(errs).toEqual([]);
});

test("B-01 同じ数ずつだとそのまま平均は 27.5 に寄る。比例配分（2・18）なら 17.5", async ({ page }) => {
  const x = await open(page, "B-01");
  await pick(x, "大きい側にずれる");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 27.5");
  await expect(x.getByTestId("sv-got-2")).toContainText("理論 17.5");
  await dragTo(page, x.getByTestId("sv-k"), "min");
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 17.5");
  await expect(x.getByTestId("sv-note")).toContainText("比例した配分");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
});

test("B-02 層化の標準誤差は単純無作為の約 0.45 倍。地区の差 0 でほぼ同じと言う", async ({ page }) => {
  const x = await open(page, "B-02");
  await pick(x, "大きい");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「小さい」");
  await expect(x.getByTestId("exp-verdict")).toContainText("0.45 倍");
  await expect(x.getByTestId("sv-note")).toContainText("大小が逆に見える");
  await dragTo(page, x.getByTestId("sv-diff"), "min");
  await expect(x.getByTestId("sv-note")).toContainText("地区の差が 0 なら");
  await expect(x.getByTestId("sv-note")).toContainText("どちらにも見える");
  await expect(x.getByTestId("exp-verdict")).toContainText("「小さい」");
});

test("C-01 集落抽出は単純無作為より大きい（約 2 倍）。傾向なしではほぼ同じ", async ({ page }) => {
  const x = await open(page, "C-01");
  await pick(x, "小さい");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「大きい」");
  await expect(x.getByTestId("exp-verdict")).toContainText("約 2.1 倍");
  await x.getByTestId("sv-str").getByRole("radio", { name: "なし" }).click();
  await expect(x.getByTestId("sv-note")).toContainText("でたらめに振り分けた");
  await expect(x.getByTestId("exp-verdict-head")).toHaveText("最初の問い（町内会の傾向 中）の答え合わせ");
});

test("C-02 班ごとの名簿では系統抽出が大きく揺れる（偏らない）。五十音順ではほぼ同じ", async ({ page }) => {
  const x = await open(page, "C-02");
  await pick(x, "大きい");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
  await expect(x.getByTestId("sv-note")).toContainText("偏らない");
  await x.getByTestId("sv-order").getByRole("radio", { name: "五十音順" }).click();
  await expect(x.getByTestId("sv-note")).toContainText("周期が消え");
  // 開始点は 5 通りしかないので、系統の側には正規の近似の範囲と「どちらかが外に出る」頻度を出さない（渡辺さんの確かめ 2026-12-04：数え上げで約 0.58%、近似で 4.55%）
  await expect(x.getByTestId("sv-band")).toContainText("開始点は 5 通り");
  await expect(x.getByTestId("sv-band")).not.toContainText("どちらかが外に出る");
  await expect(x.getByTestId("sv-band")).toContainText("範囲を出した行の外に出るのは約 4.6%");
  await expect(x.getByTestId("exp-verdict")).toContainText("✓ 予測どおり");
});

test("D-01 30 世帯の校区は 1/6、60 は 1/12、90 は 1/18。選ばれた割合とずれの目安を並べる", async ({ page }) => {
  const x = await open(page, "D-01");
  await pick(x, "1/3");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「1/6」");
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 0.167");
  await expect(x.getByTestId("sv-got-2")).toContainText("理論 0.083");
  await expect(x.getByTestId("sv-got-4")).toContainText("理論 0.056");
  const got = await num(x.getByTestId("sv-got-1"));
  expect(Math.abs(got - 1 / 6)).toBeLessThan(0.08);
});

test("E-01 賛成が答えやすいと中心は約 0.57。比べる側（0.56 ずつ）は 0.4。両方半分でも 0.57、同じ確率なら 0.4", async ({
  page,
}) => {
  const x = await open(page, "E-01");
  await expect(x.getByTestId("sv-story")).toContainText("答えてくれやすい");
  await pick(x, "0.4 のまわり");
  await runToObserve(x);
  await expect(x.getByTestId("exp-verdict")).toContainText("「0.4 より大きい所」");
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 約 0.57");
  await expect(x.getByTestId("sv-got-2")).toContainText("理論 0.4");
  for (let i = 0; i < 4; i++) await x.getByTestId("sv-ra").press("ArrowLeft"); // 0.8 → 0.4
  for (let i = 0; i < 2; i++) await x.getByTestId("sv-rd").press("ArrowLeft"); // 0.4 → 0.2
  await expect(x.getByTestId("sv-got-1")).toContainText("理論 約 0.57");
  await expect(x.getByTestId("exp-verdict-head")).toContainText("最初の問い");
  for (let i = 0; i < 2; i++) await x.getByTestId("sv-rd").press("ArrowRight"); // 0.2 → 0.4（賛成と同じ）
  await expect(x.getByTestId("sv-got-1")).toContainText(/理論 0\.4$/);
  await expect(x.getByTestId("sv-note")).toContainText("答える確率が同じなら");
  await expect(x.getByTestId("exp-verdict")).toContainText("「0.4 より大きい所」");
});

test("F-01 偏り 0.02 なら 5,000 世帯の方が ±0.03 に入る（約 93% と 83%）。偏り 0.1 では逆", async ({ page }) => {
  const x = await open(page, "F-01");
  await pick(x, "500 世帯");
  await x.getByTestId("sv-to-observe").click();
  await expect(x.getByTestId("exp-verdict")).toContainText("「5,000 世帯」");
  await expect(x.getByTestId("sv-plan-now")).toContainText("5,000 世帯は 92.6%");
  await expect(x.getByTestId("sv-plan-now")).toContainText("500 世帯は 82.9%");
  await dragTo(page, x.getByTestId("sv-bias"), "max");
  await expect(x.getByTestId("sv-plan-now")).toContainText("5,000 世帯は 0.1% 未満");
  await expect(x.getByTestId("exp-verdict")).toContainText("「5,000 世帯」");
  expect(await smallChartText(x)).toEqual([]);
});

// もう一度予測する（渡辺さん 2026-12-04）：確かめる対象は3つ。戻った直後は予測が未選択・同じ試行の中で条件を動かしても種を変えない（同じ標本で数え直す）・
// 再挑戦では新しい種で取る。想定する故障：前の予測が選ばれたまま残る・つまみを動かすたびに取り直す・再挑戦で同じ結果が出る。
const retry = async (x: Locator) => {
  await x.getByRole("button", { name: "なぜそうなる？ 理由を考える" }).click();
  await x.getByRole("button", { name: "もう一度予測する" }).click();
};
test("もう一度予測する：未選択に戻り、同じ試行の中では同じ種、再挑戦では新しい種", async ({ page }) => {
  const x = await open(page, "A-01");
  await pick(x, "変わらない");
  const seed1 = await x.getByTestId("sv-count").getAttribute("data-seed");
  await runToObserve(x);
  // 同じ試行の中：つまみを動かして戻すと、同じ標本から数え直すので値は同じ
  const before = await x.getByTestId("sv-got-2").locator("b").textContent();
  await dragTo(page, x.getByTestId("sv-n"), "min");
  await expect(x.getByTestId("sv-got-2")).not.toHaveText(new RegExp(`^.*${before!.replace(".", "\\.")}理論`));
  for (let i = 0; i < 7; i++) await x.getByTestId("sv-n").press("ArrowRight"); // 20 → 160
  await expect(x.getByTestId("sv-got-2").locator("b")).toHaveText(before!);
  // 再挑戦：予測は未選択、種は新しい
  await retry(x);
  await expect(x.getByTestId("sv-pred").getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(x.getByTestId("sv-to-run")).toBeDisabled();
  await pick(x, "変わらない");
  await expect(x.getByTestId("sv-count")).toContainText("0 個");
  const seed2 = await x.getByTestId("sv-count").getAttribute("data-seed");
  expect(seed2).not.toBe(seed1);
});

test("もう一度予測する（乱数なしの F-01）：未選択に戻り、偏りのつまみも 0.02 に戻る", async ({ page }) => {
  const x = await open(page, "F-01");
  await pick(x, "5,000 世帯");
  await x.getByTestId("sv-to-observe").click();
  await dragTo(page, x.getByTestId("sv-bias"), "max");
  await retry(x);
  await expect(x.getByTestId("sv-pred").getByRole("radio", { checked: true })).toHaveCount(0);
  await pick(x, "5,000 世帯");
  await expect(x.getByTestId("sv-plan-now")).toContainText("偏り 0.02");
});
