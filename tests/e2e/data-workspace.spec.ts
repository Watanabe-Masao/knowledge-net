// データの作業台（パターン4：データで決まる。stats2-course の issue 673）。
// 確かめる対象：データの値を札のつまみ・点を横に引いて変えると、主役の式（不偏分散 s²＝Σ(xᵢ−x̄)²/(n−1)）の結果・計算の段の最後・
//   点の図と要約が一緒に動くこと。変換（aX＋b）で分散が a² 倍になり b が効かないこと。n の下限より減らせないこと。図の字の実寸。
// 想定する故障：n と n−1 の取り違え・x(i) と添え字の食い違い（i 番目でない値を足す）・変換を図にだけ当てて式に当てない・
//   引いた位置を変換後の値のまま入れる・下限を超えて減らして 0 で割る・字が 11px に届かない。
// 見つけ方：見本の読み込みを page.route で書き換え（教材の公開の前に画面を先に公開するため）、不偏分散の概念に式とデータの作業台を足す。
//   値は手で数えた値（売場B の5日 4,7,10,13,16 で s²＝22.5。U07 の例題A）と照らす。
// 既存との違い：table-workspace・curve-workspace はパターン2・3。ここはパターン4 の欄（入力・図・変換）。
import { test, expect, type Page } from "@playwright/test";
import { openTab, smallChartText } from "./sheet";

const SRC = "src=sample/stats2.json";
const sq = {
  op: "pow",
  args: [{ op: "sub", args: [{ op: "fn", name: "x", args: [{ sym: "i" }] }, { sym: "xbar" }] }, { num: 2 }],
};
const X = [
  { symbol: "x", meaning: "データの値（i 番目を xᵢ と書く）", key: "x", kind: "data" },
  { symbol: "i", meaning: "何番目の値か", key: "i", kind: "index" },
];
const inject = async (page: Page, values = [4, 7, 10, 13, 16]) =>
  page.route("**/sample/stats2.json", async (r) => {
    const d = await (await r.fetch()).json();
    const unb = d.concepts.find((c: { id: string }) => c.id === "stats2:TERM-unbvar");
    unb.formulas = [
      {
        id: "F-unbvar-def",
        label: "不偏分散の定義（n−1 で割る）",
        tex: "s²=\\dfrac{\\sum_{i=1}^{n}(x_{i}-x̄)^{2}}{n-1}",
        symbols: [
          { symbol: "s²", meaning: "不偏分散", key: "s2", kind: "value", concept: "stats2:TERM-unbvar" },
          { symbol: "x̄", meaning: "標本の平均（μ ではない）", key: "xbar", kind: "value", concept: "stats2:TERM-mean" },
          ...X,
          { symbol: "n", meaning: "データの個数", key: "n", kind: "value", domain: { min: 2, integer: true } },
        ],
        tree: {
          op: "eq",
          args: [
            { sym: "s2" },
            {
              op: "div",
              args: [
                { op: "sum", var: "i", lower: { num: 1 }, upper: { sym: "n" }, args: [sq] },
                { op: "sub", args: [{ sym: "n" }, { num: 1 }] },
              ],
            },
          ],
        },
      },
    ];
    unb.data_workspace = {
      formula: 0,
      sets: [{ id: "b5", name: "売場B の5日", unit: "個", values, lo: 0, hi: 30 }],
    };
    await r.fulfill({ json: d });
  });

const open = async (page: Page, values?: number[]) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await inject(page, values);
  await page.goto(`./?${SRC}&c=${encodeURIComponent("stats2:TERM-unbvar")}`);
  await openTab(page.getByTestId("detail"), "式");
  const w = page.getByTestId("workspace");
  await expect(w).toHaveAttribute("data-pattern", "data");
  return w;
};
const result = async (w: ReturnType<Page["getByTestId"]>) =>
  Number(await w.getByTestId("ws-result-val").getAttribute("data-value"));

test("札のつまみで値を変えると、結果（n−1 で割る）・計算の段・要約が一緒に動く。字は実寸 11px 以上", async ({
  page,
}) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const w = await open(page);
  expect(await result(w)).toBeCloseTo(22.5, 9);
  // 式は添え字の下付き（x(i) と丸かっこにしない）
  await expect(w.getByTestId("ws-formula").locator(".msupsub").first()).toBeVisible();
  await expect(w.getByTestId("ws-formula")).not.toContainText("x(i)");
  await expect(w.getByTestId("ws-data-summary")).toContainText("平均 10・");
  // x₅ を 26 にすると 4,7,10,13,26：平均 12、偏差平方和 290、s²＝72.5
  await w.getByTestId("ws-chip-d4").click();
  await w.locator("#ws-slider-d4").fill("26");
  await expect.poll(() => result(w)).toBeCloseTo(72.5, 9);
  await expect(w.getByTestId("ws-data-summary")).toContainText("平均 12・");
  await expect(w.getByTestId("ws-data-pt-4")).toHaveAttribute("data-value", "26");
  const calc = w.getByTestId("ws-calc");
  const next = calc.getByRole("button", { name: "次の段" });
  while (await next.isEnabled()) await next.click();
  await expect(w.getByTestId("ws-calc-tex")).toContainText("72.5");
  expect(await smallChartText(w.getByTestId("ws-data-chart").locator(".."))).toEqual([]);
  expect(errs).toEqual([]);
});

test("点を横に引くと、その値が変わる（縦の指の動きはページの送りに渡す）", async ({ page }) => {
  const w = await open(page);
  const pt = w.getByTestId("ws-data-pt-0");
  await pt.scrollIntoViewIfNeeded();
  const b = (await pt.locator("circle").last().boundingBox())!;
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 6 });
  await page.mouse.up();
  const v = Number(await w.getByTestId("ws-data-pt-0").getAttribute("data-value"));
  expect(v).toBeGreaterThan(4);
  expect(Number.isInteger(v)).toBe(true);
  expect(await result(w)).not.toBeCloseTo(22.5, 6);
});

test("全部を a 倍して b 足すと、分散は a² 倍で b は効かない。a＝−1 で Q₁ と Q₃ が入れ替わる", async ({ page }) => {
  const w = await open(page);
  await w.getByTestId("ws-a").fill("2");
  await w.getByTestId("ws-b").fill("5");
  // データの分散 18 → 72、不偏分散 22.5 → 90、平均 10 → 25
  await expect(w.getByTestId("ws-linear-var")).toHaveText("72");
  await expect(w.getByTestId("ws-linear-mean")).toHaveText("25");
  await expect.poll(() => result(w)).toBeCloseTo(90, 9);
  await w.getByTestId("ws-a").fill("-1");
  await expect(w.getByTestId("ws-data-linear")).toContainText("Q₁ と Q₃ が入れ替わる");
  // 引いた点は元の値に戻して入れる（変換後の値のまま入れない）：a＝−1・b＝5 で y＝−x＋5
  await expect(w.getByTestId("ws-data-pt-0")).toHaveAttribute("data-value", "1");
});

test("値は足せて、式の n の下限（2）より少なくは消せない", async ({ page }) => {
  const w = await open(page);
  await w.getByTestId("ws-data-add").click();
  await expect(w.getByTestId("ws-chip-d5")).toBeVisible();
  for (let k = 0; k < 4; k++) await w.getByTestId("ws-data-remove").click();
  await expect(w.getByTestId("ws-chip-d1")).toBeVisible();
  await expect(w.getByTestId("ws-chip-d2")).toHaveCount(0);
  await expect(w.getByTestId("ws-data-remove")).toBeDisabled();
  expect(Number.isFinite(await result(w))).toBe(true);
});

// 積んだ点のつかみ方（渡辺さんの確かめ 2026-12-04）：同じ値の点は 14 ずつ積み、押せる範囲は半径 21 なので重なる。
// 想定する故障：重なった所で後に描いた（上に積んだ）点が受け、押した点と違う点が動く。
// 見つけ方：公開した見本の「平均」の作業台（10人の購入額。2 が3つ積まれる）で、いちばん下の 2 だけを横に引き、その値だけが変わるか。
// 検出の確かめ（2026-12-04）：点ごとに押せる範囲を持つ前の形では、1つ上の 2 が動いて落ちることを見た。
test("積んだ点：いちばん下の点を引くと、その点だけが動く（押した位置にいちばん近い点を選ぶ）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&c=${encodeURIComponent("stats2:TERM-mean")}`);
  await openTab(page.getByTestId("detail"), "式");
  const w = page.getByTestId("workspace");
  await expect(w).toHaveAttribute("data-pattern", "data");
  // 2 の点は 3 つ（index 2・3・4）。index 2 がいちばん下
  for (const i of [2, 3, 4]) await expect(w.getByTestId(`ws-data-pt-${i}`)).toHaveAttribute("data-value", "2");
  const dot = w.getByTestId("ws-data-pt-2").locator("circle").last();
  await dot.scrollIntoViewIfNeeded();
  const b = (await dot.boundingBox())!;
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y, { steps: 8 });
  await page.mouse.up();
  await expect(w.getByTestId("ws-data-pt-2")).not.toHaveAttribute("data-value", "2");
  await expect(w.getByTestId("ws-data-pt-3")).toHaveAttribute("data-value", "2");
  await expect(w.getByTestId("ws-data-pt-4")).toHaveAttribute("data-value", "2");
});

// 値札のつまみ（渡辺さんの確かめ 2026-12-04）：札を押して、どの値を動かすか読んでいる間に消えない。別の札で切り替え、同じ札で閉じる。
// 想定する故障：時間でたたむ・別の札で閉じてしまう・同じ札で閉じない。パターン1 の帯は concept-page.spec、実験室の帯は viewer-lab.spec で同じことを確かめる
test("値札のつまみは、別の札を押すか同じ札をもう一度押すまで残る", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&c=${encodeURIComponent("stats2:TERM-mean")}`);
  await openTab(page.getByTestId("detail"), "式");
  const w = page.getByTestId("workspace");
  await w.getByTestId("ws-chip-d0").click();
  await expect(w.getByTestId("ws-slider-d0")).toBeVisible();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2600);
  await expect(w.getByTestId("ws-slider-d0")).toBeVisible();
  await w.getByTestId("ws-chip-d1").click();
  await expect(w.getByTestId("ws-slider-d1")).toBeVisible();
  await expect(w.getByTestId("ws-slider-d0")).toHaveCount(0);
  await w.getByTestId("ws-chip-d1").click();
  await expect(w.getByTestId("ws-band").locator("input[type=range]")).toHaveCount(0);
});

// 確かめる対象：値が上限（20個）まで増え、同じ値がたくさん積まれても、値の札は重ならず読め、点は図の中に収まる。
// 想定する故障（渡辺さん 2026-12-08 の iPhone の実機確認）：札を1行に詰めて、10個を超えると札が潰れて重なった。
//   0 を15個積んだ点が図の上へはみ出し、札と「値を足す」に重なった。
// 見つけ方：20個（うち15個が 0）の場面で、札どうしの箱が重ならないか・札の字がはみ出していないか、点の箱が図（svg）の中にあるかを測る。
// 既存との違い：ほかのテストは5個の値だけ
// 検出の確かめ（2026-12-08）：.bandChipsData（折り返し）を外すと札の重なりで、積む間隔を詰める所を外すと点のはみ出しで落ちた。
//   点が重なるほど詰めたときの個数（×15）を外すと落ち、個数の字の分の上の空きをなくすと「図の外にはみ出した個数の字」で落ちた
test("値が20個・同じ値が15個でも、札は重ならず、点は図の中に収まる", async ({ page }) => {
  const w = await open(page, [...Array(15).fill(0), 23, 23, 24, 25, 26]);
  const chips = await w.locator('[data-testid^="ws-chip-d"]').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, clip: e.scrollWidth > e.clientWidth + 1 };
    }),
  );
  expect(chips.length).toBe(20);
  for (let i = 0; i < chips.length; i++) {
    const a = chips[i]!;
    expect(a.clip, `札 ${i + 1} の字がはみ出した`).toBe(false);
    for (let j = i + 1; j < chips.length; j++) {
      const b = chips[j]!;
      const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
      expect(overlap, `札 ${i + 1} と ${j + 1} が重なった`).toBe(false);
    }
  }
  const out = await w.getByTestId("ws-data-chart").evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('circle:not([fill="transparent"])')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5;
    }).length;
  });
  expect(out, "図の外にはみ出した点").toBe(0);
  // 点が重なるほど詰めたので、積み上げの上に個数を添える（A-02）
  await expect(w.getByTestId("ws-data-stack-count").filter({ hasText: "×15" })).toHaveCount(1);
  // 個数の字も図の中に収まる（上の端からはみ出して、凡例の行に掛かっていた。自己レビュー 2026-12-08）
  const labelOut = await w.getByTestId("ws-data-chart").evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('[data-testid="ws-data-stack-count"]')].filter((t) => {
      const r = t.getBoundingClientRect();
      return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5;
    }).length;
  });
  expect(labelOut, "図の外にはみ出した個数の字").toBe(0);
});
