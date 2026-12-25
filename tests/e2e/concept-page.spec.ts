// 概念のページ（stats2-course #188 R1c：概要・つながりを実験室と同じ質に）。スマホの幅（390px）で見る。
import { test, expect, type Page } from "@playwright/test";
import { openTab } from "./sheet";
import { modelPmf } from "../../math-lab/packages/engine/src";

const URL = "./?src=sample/stats2.json&c=stats2%3ATERM-binom";
const noErrors = (page: Page) => {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  return errs;
};

// 確かめる対象：概要の最初の画面の情報階層（問い → つまり → 図 → 定義）と、原理・条件・例と反例が「開いて読む段」にあること。
// 想定する故障：並びが崩れる（定義が先に来て教本の平らな並びに戻る）・開いて読む段が最初から全部開いている。
// 見つけ方：各ブロックの画面上の縦の位置を比べ、開いて読む段が閉じていることを見る。既存との違い：既存の 380px のテストは崩れと式の表示だけを見る
test("概要は 問い → つまり → 図 → 定義 の順で、原理・条件・例と反例は開いて読む", async ({ page }) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(page, "概要"); // 問いはフル（ふだんの形）で出す（面の段1・段2には出さない）
  await expect(d.getByTestId("concept-question")).toBeVisible();
  // 開いた直後は面が動いていて位置が入れ替わって見えることがある（CI で一度落ちた）。並びが落ち着くまで待ち、ずっと崩れていれば落とす
  const order = async () => {
    const ys: number[] = [];
    for (const id of ["concept-question", "concept-gist", "concept-chart", "concept-def-tex"])
      ys.push((await d.getByTestId(id).boundingBox())!.y);
    return ys.every((y, i) => i === 0 || ys[i - 1]! < y);
  };
  await expect.poll(order, { message: "問い → つまり → 図 → 定義 の順でない" }).toBe(true);
  for (const t of ["なぜその形か", "成立条件", "例と反例"])
    await expect(d.locator("details", { hasText: t }), `${t} が最初から開いている`).not.toHaveAttribute("open", "");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errs).toEqual([]);
});

// 確かめる対象：図は画像ではなく engine の値から描く（01b）。想定する故障：図の数が設定（n・p）とずれる・画像のまま。
// 見つけ方：棒の高さの比を modelPmf（engine）と照らし、いちばん高い棒が最頻値 3 回であることを見る（独立性：期待値は engine の関数を直接呼んで作り、画面の数は描かれた矩形から読む）
test("概要の図は engine の値から描き、棒の高さが二項分布の確率の比になる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const rects = page.getByTestId("concept-chart").locator("svg rect");
  await expect(rects.first()).toBeVisible();
  const hs = await rects.evaluateAll((es) => es.map((e) => Number(e.getAttribute("height"))));
  const pmf = modelPmf({ kind: "binom", n: 10, p: 0.3 }).filter((v) => v > 0);
  const shown = pmf.slice(0, hs.length);
  const ratio = (a: number[]) => a.map((v) => v / Math.max(...a));
  ratio(hs).forEach((v, i) => expect(v, `棒 ${i} の高さの比が確率の比と違う`).toBeCloseTo(ratio(shown)[i]!, 1));
  expect(hs.indexOf(Math.max(...hs)), "いちばん高い棒が 3 回でない").toBe(3);
  // 図は静止図と同じ関数で描く（stats2-course の issue 582 の D0）。縮んで描かれても、字は実寸で 11px 以上（画面の原則 6）
  const tiny = await page
    .getByTestId("concept-chart")
    .locator("svg")
    .evaluate((s) => {
      const k = s.getBoundingClientRect().width / Number(s.getAttribute("viewBox")!.split(" ")[2]);
      return [...s.querySelectorAll("text")]
        .map((t) => ({ t: t.textContent, px: parseFloat(getComputedStyle(t).fontSize) * k }))
        .filter((x) => x.px < 11);
    });
  expect(tiny, "実寸 11px 未満の字").toEqual([]);
});

// 確かめる対象：D1（stats2-course #577）で足した離散の分布の概要の図（超幾何・負の二項）。想定する故障：kind ごとの設定の読み違い
// （超幾何の K と N の取り違え・負の二項の r の使い忘れで横軸が1から始まる）・見出しの設定の文字が別の分布のまま。
// 見つけ方：見本のデータに chart を書き足して開き、棒の数・横軸の始まり・見出しの文字を見る（確率の比は math-lab の draw.test で見る）
test("離散の分布の概要の図：超幾何と負の二項", async ({ page }) => {
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    for (const c of net.concepts) {
      if (c.id === "stats2:TERM-hyper") c.chart = { kind: "hyper", N: 20, K: 6, n: 5, unit: "個" };
      if (c.id === "stats2:TERM-negbinom") c.chart = { kind: "geom", p: 0.3, r: 3, kmax: 20, unit: "回目" };
    }
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, bars, first, params] of [
    ["TERM-hyper", 6, "0個", "N＝20・M＝6・n＝5"], // 記号は概念の式（M）に合わせる
    ["TERM-negbinom", 18, "3回目", "r＝3・p＝30%"],
  ] as const) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    const ch = page.getByTestId("concept-chart");
    await expect(ch).toContainText(params);
    await expect(ch.locator("svg rect[rx='3']")).toHaveCount(bars);
    await expect(ch.locator("svg text").filter({ hasText: new RegExp(`^${first}$`) })).toHaveCount(1);
  }
});

// 確かめる対象：D2（stats2-course #577）の連続の分布の概要の図。想定する故障：連続の kind を読めず図が出ない・横軸（ticks）を使わない・
// 塗る範囲や重ねる正規分布を落とす・見出しが別の分布のまま。見つけ方：見本のデータに chart を書き足して開き、曲線・塗り・点線・横軸の端・見出しを見る
// （密度の形は math-lab の draw.test で見る）
test("連続の分布の概要の図：正規（塗る範囲）と t（標準正規を重ねる）", async ({ page }) => {
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    for (const c of net.concepts) {
      if (c.id === "stats2:TERM-normal")
        c.chart = {
          kind: "normal",
          mu: 500,
          sigma: 4,
          ticks: [488, 512, 4],
          unit: "g",
          shade: [{ from: 496, to: 504, label: "約68%" }],
        };
      if (c.id === "stats2:TERM-t")
        c.chart = { kind: "t", df: 5, ticks: [-4, 4, 1], overlay: { mu: 0, sigma: 1, label: "標準正規分布" } };
    }
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, params, ends, extra] of [
    ["TERM-normal", "μ＝500・σ＝4", ["488", "512"], "約68%"],
    ["TERM-t", "自由度 5", ["−4", "4"], "標準正規分布"], // 負の印は本文と同じ「−」（stats2-course の issue 868 の R9C-10）
  ] as const) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    const ch = page.getByTestId("concept-chart");
    await expect(ch).toContainText(params);
    await expect(ch.locator('svg path[stroke-width="2.2"]')).toHaveCount(1); // 曲線
    for (const e of ends) await expect(ch.locator("svg text").filter({ hasText: new RegExp(`^${e}$`) })).toHaveCount(1);
    await expect(ch).toContainText(extra);
  }
  await expect(page.getByTestId("concept-chart").locator('svg path[stroke-dasharray="4 3"]')).toHaveCount(1); // t に重ねた正規
});

// 確かめる対象：D3a（stats2-course #577）のデータの図の概要の図。想定する故障：データの kind を読めず図が出ない・設定（階級・柵・平均）を落とす。
// 見つけ方：見本のデータに chart を書き足して開き、図の中の数（度数・外れ値候補・代表値）を見る（数の求め方は math-lab の draw.test で見る）
test("データの図の概要の図：ヒストグラム・箱ひげ図・代表値の位置", async ({ page }) => {
  const data = [12, 15, 18, 19, 21, 22, 22, 24, 25, 26, 27, 28, 29, 30, 31, 33, 35, 38, 42, 55];
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    for (const c of net.concepts) {
      if (c.id === "stats2:TERM-hist")
        c.chart = { kind: "hist", data, start: 10, width: 10, axis_label: "売上（万円）" };
      if (c.id === "stats2:TERM-boxplot")
        c.chart = { kind: "boxplot", rows: [{ data }], fence: true, mean: true, step: 10 };
      if (c.id === "stats2:TERM-median") c.chart = { kind: "centers", data: [1, 2, 2, 3, 4, 4, 9], ticks: [0, 5, 10] };
    }
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, has] of [
    ["TERM-hist", ["20個", "売上（万円）", "9"]],
    ["TERM-boxplot", ["外れ値候補：55", "平均 27.6"]],
    ["TERM-median", ["中央値 3", "平均 3.57"]],
  ] as const) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    const ch = page.getByTestId("concept-chart");
    for (const t of has) await expect(ch).toContainText(t);
  }
});

// 確かめる対象：D3b（stats2-course #577）の散布図・折れ線の概要の図。想定する故障：kind を読めず図が出ない・軸や表示の設定（show・geom）を落とす。
// 見つけ方：見本に chart を書き足して開き、図の中の数（共分散・幾何平均の率）を見る（数の求め方は math-lab の draw.test で見る）
test("散布図と折れ線の概要の図", async ({ page }) => {
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    for (const c of net.concepts) {
      if (c.id === "stats2:TERM-scatter")
        c.chart = {
          kind: "scatter",
          show: "cov",
          unbiased: true,
          points: [
            [1, 3],
            [2, 5],
            [3, 4],
            [4, 6],
            [5, 7],
          ],
          x: { label: "広告回数 x", lo: 1, hi: 5, step: 1 },
          y: { label: "来店者数 y（百人）", lo: 3, hi: 7, step: 1 },
        };
      if (c.id === "stats2:TERM-geomean")
        c.chart = {
          kind: "line",
          series: [{ label: "実際", values: [80, 100, 90] }],
          labels: ["先々週", "先週", "今週"],
          geom: true,
        };
    }
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, has] of [
    ["TERM-scatter", ["5点", "共分散（n−1 で割る）2.25"]],
    ["TERM-geomean", ["3期", "＋6.07%"]],
  ] as const) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    const ch = page.getByTestId("concept-chart");
    for (const t of has) await expect(ch).toContainText(t);
  }
});

// 確かめる対象：分類ごとの量と割合の概要の図（型の改訂21。stats2-course の issue 696）。想定する故障：bars・bands・pie を読めず図が出ない・
//   帯の行（[名前, [度数]]）を箱ひげ図の行と取り違える・割合を合計で割らない。見つけ方：見本に chart を書き足して開き、
//   図の中の割合と凡例を見る（中心角・幅の求め方は math-lab の draw.test で見る）。360px で横にはみ出さないことも見る
test("分類ごとの量と割合の概要の図：棒グラフ・円グラフ・帯グラフ", async ({ page }) => {
  const parts = [
    ["食品", 45],
    ["日用品", 25],
    ["衣料", 15],
    ["家電", 10],
    ["その他", 5],
  ];
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    for (const c of net.concepts) {
      if (c.id === "stats2:TERM-qual") c.chart = { kind: "bars", bars: parts, unit: "人" };
      if (c.id === "stats2:TERM-ratio") c.chart = { kind: "pie", parts, unit: "人" };
      if (c.id === "stats2:TERM-crosstab")
        c.chart = {
          kind: "bands",
          rows: [
            ["今年", [45, 25, 15, 10, 5]],
            ["去年", [30, 30, 20, 10, 10]],
          ],
          cats: parts.map(([n]) => n),
          total: false,
        };
    }
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [id, has] of [
    ["TERM-qual", ["5分類", "45人", "日用品"]],
    ["TERM-ratio", ["5分類", "食品 45人（45%）", "全体 100人"]],
    ["TERM-crosstab", ["2つの全体", "45%", "30%"]],
  ] as const) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    const ch = page.getByTestId("concept-chart");
    for (const t of has) await expect(ch).toContainText(t);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

// 確かめる対象：概念から実験室へ（05）・読むときは全画面（02）。概念のページから実験室への入口は下の主ボタン1つ（渡辺さん 2026-11-04：入口が重複）。
// 想定する故障：主ボタンが「試す」の段へ送らない・段がこの概念の問いに絞られていない・概要の中に問いの札（2つ目の入口）が戻る。
// 見つけ方：概要の中に実験室を開く札がないこと、主ボタンで同じページの「試す」の段（この概念が主の問い・関連の問い）が見えるかを見る（issue 599 で一覧のページを段にした）
test("実験室への入口は下の主ボタン1つで、この概念の「試す」の段へ送る", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await expect(d.locator("[data-testid^=concept-q-]"), "概要の中に実験室への2つ目の入口がある").toHaveCount(0);
  await openTab(d, "概要"); // 少しの段で中身に触れる
  await expect(d.getByTestId("detail-to-map"), "読んでも全画面にならない").toBeVisible();
  await d.locator("summary", { hasText: "なぜその形か" }).click();
  await expect(d.locator("details", { hasText: "なぜその形か" })).toHaveAttribute("open", "");
  await expect(d.getByTestId("page-cta")).toHaveText(/実験室で検証/);
  await d.getByTestId("page-cta").click();
  // 押すと同じページの「試す」の段へ送る（別のページを積まない。issue 599）。この概念が主の問いと関連の問いに分けて並ぶ
  await expect(page).not.toHaveURL(/t=lab/);
  await expect(d.getByTestId("page-lab")).toBeInViewport();
  await expect(d.getByTestId("lab-q-stats2:EXP-binom-p-main-head")).toContainText("主となる問い");
});

// 確かめる対象：つながりは種類ごとのまとまり（04）と、新しい呼び名と向き（stats2-course #249 ④）。
// 想定する故障：変換・対比が前に混ざる・前提の行に理由がない・定義に使う概念と前提知識が「前提」に混ざる・
// 使われる側のページで見出しが「定義に使う概念」のまま（向きが逆に読める）。
// 見つけ方：二項分布のページで、組合せが「定義に使う概念」、独立が「前提知識」、変換・対比がそれぞれの見出しにあり、組合せの行に説明が出るかを見る。
// 組合せのページでは、二項分布が「これを定義に使う概念」の見出しの下にあるかを見る（同じ関係を両端から）。
// 検出の確かめ（2026-11-08）：groupsOf の材料の振り分けで into の向きを逆にすると、両方のページで落ちることを見た
test("つながりは 定義に使う概念・前提知識・変換・対比 に分かれ、使われる側は「これを定義に使う概念」", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  await openTab(page.getByTestId("detail"), "関係");
  const g = (k: string) => page.getByTestId(`rel-group-${k}`);
  await expect(g("def").locator("h3")).toHaveText("定義に使う概念");
  await expect(g("def")).toContainText("組合せ");
  await expect(g("def")).toContainText("同じ確率");
  await expect(g("know").locator("h3")).toHaveText("前提知識");
  await expect(g("know")).toContainText("独立");
  await expect(g("change")).toContainText("ポアソン分布");
  await expect(g("change")).toContainText("正規分布");
  await expect(g("contrast")).toContainText("幾何分布");
  await expect(g("def")).not.toContainText("正規分布");
  await expect(page.getByTestId("rel-map")).toBeVisible();
  await page.goto(URL.replace("TERM-binom", "TERM-comb"));
  await openTab(page.getByTestId("detail"), "関係");
  await expect(g("used").locator("h3")).toHaveText("これを定義に使う概念");
  await expect(g("used")).toContainText("二項分布");
  await expect(g("def")).toHaveCount(0);
});

// 確かめる対象：読むときの骨組みを実験室にそろえる（#188 07a・#194）。想定する故障：全画面にしても面が重なったまま（下のタブが押せる・地図が透ける）・
// 試すの段から実験室を開いて戻ると概念のページでない・つながりを開くと面が重なり、戻ると地図まで戻ってしまう。
// 見つけ方：下のタブの中心の点がページの中か・試すの段から実験室を開き、戻ると概念のページか・つながりのページの ← で概念のページ（全画面）に戻るか。
// 既存との違い：上の「問いの札」のテストは札から開く。ここはページの骨組み（重ならない・次の1手・戻り先）
test("読むときは全画面のページ：画面の下まで覆い、次の1手で実験室へ、つながりも全画面で ← で概念へ", async ({
  page,
}) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  await expect(d).toHaveAttribute("data-detent", "full");
  // 画面の下の端まで覆う（下のタブはなくした。後ろの地図に指が届かない）
  expect(
    await page.evaluate(
      () => !!document.elementFromPoint(innerWidth / 2, innerHeight - 10)?.closest("[data-testid=detail]"),
    ),
  ).toBe(true);
  await openTab(d, "関係");
  await d
    .getByTestId("edge-list")
    .getByRole("button", { name: /と 超幾何分布 を比べる/ })
    .click();
  const rel = page.getByTestId("edge-panel");
  await expect(rel).toHaveAttribute("data-detent", "full");
  await rel.getByTestId("edge-back").click();
  await expect(rel).toHaveCount(0);
  await expect(d).toHaveAttribute("data-detent", "full"); // 地図ではなく概念のページへ戻る
  // 試すの段から実験室を開き、戻ると概念のページ（ページを積む。issue 599）
  await d.getByTestId("page-cta").click();
  await d.getByTestId("open-stats2:EXP-binom-p").click();
  await expect(page.getByTestId("experiment")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("experiment")).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(page).toHaveURL(/c=stats2%3ATERM-binom/);
  expect(errs).toEqual([]);
});

// 確かめる対象：概念のページから開いた関係の面（全画面のページの形）は、ブラウザの戻るでその面だけを閉じる。面から別の概念へ進むと、
//   面の項目は進む先のページで置き換わり、戻ると面を開く前の概念のページ（stats2-course の issue 868。独立審査 2026-12-14 の S2-05 の残り）。
// 想定する故障：面が履歴を積まず、ブラウザの戻るで概念のページごと離れる（前の形）。進んだあとに面の項目が残り、戻ると同じ URL のまま
//   何も変わらない1段ができる。
// 見つけ方：二項分布の関係の面を開いて history.length が1つ増え、戻るで面だけが消えて二項分布のまま。もう一度開いて超幾何分布へ進み、
//   history.length が増えず、戻ると二項分布の概念のページ（面は閉じている）。
// 既存との違い：上の試験は面の ← の戻り先。ここはブラウザの戻ると、面から進んだあとの戻る
// 検出の確かめ（2026-12-14）：Panel の履歴の層を外すと、履歴が増えずに落ちることを見た
test("関係の面：ブラウザの戻るで面だけを閉じ、面から進んだあとの戻るは面を開く前の概念のページ", async ({ page }) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  await openTab(d, "関係");
  const open = () =>
    d
      .getByTestId("edge-list")
      .getByRole("button", { name: /と 超幾何分布 を比べる/ })
      .click();
  const rel = page.getByTestId("edge-panel");
  const len = await page.evaluate(() => history.length);
  await open();
  await expect(rel).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(len + 1);
  await page.goBack();
  await expect(rel).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(page).toHaveURL(/c=stats2%3ATERM-binom/);
  await open();
  await expect(rel).toBeVisible();
  const at = await page.evaluate(() => history.length);
  await rel.getByTestId("edge-ends").getByRole("button", { name: "超幾何分布" }).click();
  await expect(page).toHaveURL(/c=stats2%3ATERM-hyper&/);
  await expect(rel).toHaveCount(0);
  expect(await page.evaluate(() => history.length), "面の項目を進む先で置き換える").toBe(at);
  await page.goBack();
  await expect(page).toHaveURL(/c=stats2%3ATERM-binom/);
  await expect(rel).toHaveCount(0);
  await expect(d).toBeVisible();
  expect(errs).toEqual([]);
});

// 確かめる対象：関係のページの次の1手（UI レビュー「動線設計」1。stats2-course #224 U5）。
// 想定する故障：関係のページが行き止まり（下に次の1手がない）・関係が主の問いでなく別の問いを開く・使わない問い（retired）や作成中を出す・
//   つながる2つの概念へ移れない。
// 見つけ方：二項分布と超幾何分布の対比（主の問い E-03「戻さずに抽出するとどうなる？」がある）を開き、題の下の名前の行と下の帯を見て、
//   帯を押すと E-03 の問い（?q=）が開くか。関係が主の問いのない関係（正規分布への変換）では帯を出さないか。
//   （ポアソン分布への変換は、ポアソン分布の実験室の A-02 が主にしたので帯が出る。2026-12-02、stats2-course の issue 609）
// 既存との違い：上のテストは関係のページの ← の戻り先だけを見る
test("関係のページは、つながる2つの概念を題の下に、関係を確かめる問いを下の帯に出す", async ({ page }) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  await openTab(d, "関係");
  const list = d.getByTestId("edge-list");
  const rel = page.getByTestId("edge-panel");
  await list
    .getByRole("button", { name: /正規分布/ })
    .first()
    .click();
  await expect(rel.getByTestId("edge-ends")).toBeVisible();
  await expect(rel.getByTestId("edge-next")).toHaveCount(0); // 関係が主・関連の問いがない
  await rel.getByTestId("edge-back").click();
  await list.getByRole("button", { name: /と 超幾何分布 を比べる/ }).click();
  await expect(rel.getByTestId("edge-ends").getByRole("button")).toHaveText(["二項分布", "超幾何分布"]);
  await expect(rel.getByTestId("edge-next")).toBeVisible();
  await expect(rel).toContainText("戻さずに抽出するとどうなる？");
  await rel.getByTestId("edge-next").click();
  await expect(page).toHaveURL(/q=stats2%3Abinom-E-03/);
  await expect(page.getByTestId("experiment")).toBeVisible();
  expect(errs).toEqual([]);
});

// 確かめる対象：式の読み方（意味・構造・計算。#188 07b・03）。部品の分け方と意味は原本の式の parts、値は engine の式の木の部分の計算。
// 想定する故障：部品の木の位置（path）がずれて違う部分を計算する（成功の部品に失敗の確率が出る）・つまみを動かしても部品の値が追わない・
// 記号の一覧が今の値を出さない。見つけ方：n＝10・p＝0.3・k＝3 の部品の値を手の値（₁₀C₃＝120・0.3³＝0.027・0.7⁷＝0.0823543）と照らし、
// k を 4 にすると ₁₀C₄＝210・0.3⁴＝0.0081 に変わることを見る。既存の作業台のテストは式全体の値（26.68%）と計算の段だけを見る
test("式の読み方：意味は記号と今の値、構造は部品と意味、計算は部品ごとの値（手の値と照らす）", async ({ page }) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  const r = d.getByTestId("ws-read");
  await expect(r.getByTestId("ws-read-sym-k")).toContainText("3");
  await expect(r.getByTestId("ws-read-sym-n")).toContainText("10");
  // 値は意味の行と帯の札の2か所。つまみはふだん出さず、意味の行（か札）を押すとその記号で開き、同じ札をもう一度押すと閉じる
  // （UI レビュー「操作と入力」・帯の決まり 2026-11-03。2026-12-04 に時間でたたむのをやめた：読んでいる間に消さない。
  //  故障：行を押しても動かせない・触らないまま閉じる・同じ札で閉じない）
  const band = d.getByTestId("ws-band");
  await expect(band.locator("input[type=range]")).toHaveCount(0);
  await r.getByTestId("ws-read-sym-n").click();
  await expect(d.getByTestId("ws-slider-n")).toBeVisible();
  await expect(d.getByTestId("ws-chip-n")).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2600);
  await expect(d.getByTestId("ws-slider-n")).toBeVisible(); // 触らないまま待っても閉じない
  await d.getByTestId("ws-chip-n").click(); // 同じ札で閉じる
  await expect(band.locator("input[type=range]")).toHaveCount(0);
  await r.getByRole("radio", { name: "構造" }).click();
  // 部品の名前と意味は式の真下の帯1か所だけ（構造に部品の札を重ねて置かない。渡辺さん 2026-11-04）
  await expect(r.locator("[data-testid^=ws-read-part-]"), "構造に部品の説明が重なっている").toHaveCount(0);
  await d.getByTestId("ws-formula").locator('[data-part="2"]').first().click();
  await expect(d.getByTestId("ws-strip")).toContainText("失敗");
  await r.getByRole("radio", { name: "計算" }).click();
  const val = async (i: number) => Number(await r.getByTestId(`ws-read-val-${i}`).getAttribute("data-value"));
  expect(await val(0)).toBe(120);
  expect(await val(1)).toBeCloseTo(0.027, 10);
  expect(await val(2)).toBeCloseTo(0.0823543, 7);
  await d.getByTestId("ws-chip-k").click();
  await d.getByTestId("ws-slider-k").fill("4");
  await expect.poll(() => val(0)).toBe(210);
  expect(await val(1)).toBeCloseTo(0.0081, 10);
  expect(errs).toEqual([]);
});

// 確かめる対象：構造の補助「並びを作ってみる」（#188 07b。開いて試す）。想定する故障：成功と失敗の確率の取り違え（p と 1−p）・並びの数を n で数え直さない。
// 見つけ方：n＝10・p＝0.3・k＝3 の初めの並び（成功 3 回）の確率が手の値 0.3³×0.7⁷＝0.0022235、並びの数が 120。1つを失敗にすると
// 成功 2 回・0.3²×0.7⁸＝0.0051883・45 通りに変わる。既存の「式の読み方」は部品の値だけを見る
test("並びを作ってみる：札を押すと成功の回数・1通りの確率・並びの数が変わる（手の値と照らす）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  await d.getByTestId("ws-read").getByRole("radio", { name: "構造" }).click();
  await d.getByTestId("ws-seq-more").locator("summary").click(); // 補助なので、初めはたたんである
  const q = d.getByTestId("ws-seq");
  const num = async (id: string) => Number(await q.getByTestId(id).getAttribute("data-value"));
  await expect(q.getByTestId("ws-seq-count")).toHaveText("成功 3 回");
  expect(await num("ws-seq-one")).toBeCloseTo(0.3 ** 3 * 0.7 ** 7, 10);
  expect(await num("ws-seq-ways")).toBe(120);
  await q.getByTestId("ws-seq-0").click();
  await expect(q.getByTestId("ws-seq-count")).toHaveText("成功 2 回");
  expect(await num("ws-seq-one")).toBeCloseTo(0.3 ** 2 * 0.7 ** 8, 10);
  expect(await num("ws-seq-ways")).toBe(45);
});

// 確かめる対象：構造は「なぜこの式で確率になるか」の段（原本の式の why）で読み、段ごとに効く部品だけを強く見せる（#188。渡辺さん 2026-11-04）。
// 補助として、結果を全部ならべ、事象（成功 k 回）に入る結果の行を強く見せる。
// 想定する故障：段の部品の番号と式の囲みの対応がずれる（掛け算の段で組合せが光る）・段が進まない・前提が崩れたときの一言が出ない・
// 結果の数え方の誤り（行の数が二項係数にならない・強く見せる行が k でない・n が大きいときの小さい例の切り替えの誤り）。
// 見つけ方：式の上の囲みで、段 1（部品なし）は何も薄くない、段 2 は成功・失敗の部品（1・2）だけ濃く組合せ（0）が薄い、段 4（式全体を組み立てる段）は全部濃い。
// 結果の行の数は手の値（n＝4：1・4・6・4・1、n＝5：1・5・10・10・5・1）と照らす。既存の「式の読み方」は部品の名前と値だけを見る
test("構造：なぜこの式で求まるかを段で読み、段ごとに効く部品だけが濃い。結果を全部ならべ、成功 k 回の行を強く見せる", async ({
  page,
}) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  const r = d.getByTestId("ws-read");
  await r.getByRole("radio", { name: "構造" }).click();
  const w = r.getByTestId("ws-why");
  const dim = async () =>
    Promise.all(
      [0, 1, 2].map(async (i) => (await d.locator(`[data-part-tint="${i}"]`).getAttribute("data-dim")) !== null),
    ); // 式の上の囲み
  await expect(w.getByTestId("ws-why-no")).toHaveText("1 / 4");
  await expect(w.getByTestId("ws-why-title")).toContainText("結果の集まり");
  expect(await dim(), "部品を書かない段で部品が薄い").toEqual([false, false, false]);
  await expect(w.getByTestId("ws-why-note")).toHaveCount(0);
  await w.getByTestId("ws-why-next").click();
  await expect(w.getByTestId("ws-why-title")).toContainText("掛け算");
  expect(await dim(), "掛け算の段で成功・失敗の部品だけが濃くない").toEqual([true, false, false]);
  await w.getByTestId("ws-why-next").click();
  await w.getByTestId("ws-why-next").click();
  await expect(w.getByTestId("ws-why-no")).toHaveText("4 / 4");
  expect(await dim(), "式全体を組み立てる段で、どれかの部品が薄い").toEqual([false, false, false]);
  await expect(w.getByTestId("ws-why-note")).toContainText("独立");
  await expect(w.getByTestId("ws-why-next")).toBeDisabled();
  // 結果を全部ならべる：n＝10 は並べきれないので n＝4 の小さい例（k＝3）
  const o = r.getByTestId("ws-outs");
  const rows = async () =>
    Promise.all(
      Array.from({ length: Number(await o.getAttribute("data-n")) + 1 }, async (_, j) =>
        Number(await o.getByTestId(`ws-outs-row-${j}`).getAttribute("data-count")),
      ),
    );
  await expect(o).toHaveAttribute("data-n", "4");
  expect(await rows()).toEqual([1, 4, 6, 4, 1]);
  await expect(o.getByTestId("ws-outs-row-3")).toHaveAttribute("data-on", "true");
  await d.getByTestId("ws-chip-n").click();
  await d.getByTestId("ws-slider-n").fill("5");
  await expect(o).toHaveAttribute("data-n", "5");
  expect(await rows()).toEqual([1, 5, 10, 10, 5, 1]);
  await expect(o.getByTestId("ws-outs-row-3")).toHaveAttribute("data-on", "true");
  await expect(o.getByTestId("ws-outs-row-2")).not.toHaveAttribute("data-on", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errs).toEqual([]);
});

// 確かめる対象：説明（帯）の置き場所と、「なぜ」の段と式の色のつながり（渡辺さん 2026-11-04）。
// 想定する故障：帯が式と見方の切り替えの間に戻る（式 → 切り替え → 説明 の順でない）・計算で部品の説明が札と二重に出る・
// 段の文の部品の札・説明の帯が式の囲みと違う色になる・押しても部品が選ばれない。見つけ方：画面の縦の位置で順を比べ、計算では帯がないこと、
// 段 2 の文の札（成功・失敗の部品）が式の囲みと同じ色の印（tint）を持ち、押すと帯にその部品の名前が出ることを見る。既存の「構造」のテストは段と囲みの濃さだけを見る
test("説明は 式 → 見方の切り替え → 説明 の順。段の文の部品は式と同じ色の札で、押すとその部品を選ぶ", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  const r = d.getByTestId("ws-read");
  const y = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
  const ys = [
    await y(d.getByTestId("ws-formula")),
    await y(r.getByRole("radio", { name: "構造" })),
    await y(d.getByTestId("ws-strip")),
  ];
  expect(ys, "式 → 切り替え → 説明 の順でない").toEqual([...ys].sort((a, b) => a - b));
  await r.getByRole("radio", { name: "構造" }).click();
  await r.getByTestId("ws-why-next").click();
  const chip = r.getByTestId("ws-why-part-1");
  await expect(chip).toBeVisible();
  const tint = async (l: import("@playwright/test").Locator) =>
    (await l.getAttribute("class"))!
      .split(" ")
      .find((c) => /tint\d/.test(c))!
      .replace(/^.*(tint\d).*$/, "$1");
  expect(await tint(chip), "段の札と式の囲みで色が違う").toBe(await tint(d.locator('[data-part-tint="1"]')));
  await chip.click();
  await expect(d.getByTestId("ws-strip")).toContainText("全部成功");
  expect(await tint(d.getByTestId("ws-strip")), "説明の帯が、選んだ部品と同じ色でない").toBe(await tint(chip));
  await r.getByRole("radio", { name: "計算" }).click();
  await expect(d.getByTestId("ws-strip"), "計算で部品の説明が札と二重に出る").toHaveCount(0);
});

// 確かめる対象：帯の札（記号と今の値）が1行に収まる（渡辺さんの iPhone で 2 行に割れた）。想定する故障：札の中で記号と値が改行する。
// 見つけ方：いちばん狭い iPhone の幅（320px）で、札の中の記号と値の中心の高さが同じであること。既存のテストは札を押す操作だけを見る
test("帯の札は、狭い幅でも記号と値が1行に並ぶ", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  for (const k of ["n", "p", "k"]) {
    const c = d.getByTestId(`ws-chip-${k}`);
    // 記号（斜体・大きめ）と値は字の高さが違うので、上端ではなく中心の高さで比べる（同じ行なら差は数 px）
    const mids = await c.evaluate((el) => {
      const rg = document.createRange();
      rg.selectNodeContents(el);
      return [...rg.getClientRects()].map((x) => x.top + x.height / 2);
    });
    expect(Math.max(...mids) - Math.min(...mids), `札 ${k} が2行に割れる`).toBeLessThan(6);
  }
});

// 確かめる対象：つながりの地図（#188 07c）。想定する故障：つながりの種類と置き場所が食い違う（変換が上に・対比が右に出る）・
// 選んでも問いと段が出ない・ほかの点が薄くならない（どれを選んだか分からない）・解説の「やめる」で閉じない。
// 見つけ方：点の位置を中心と比べる（前提は上・変換は右・対比は下）。幾何分布との対比を選ぶと問い「何を数えているかが、どう違う？」と解説の1段目、
// ほかの点が薄く、やめるで閉じる。既存の「つながりのまとまり」のテストは一覧の分け方だけを見る
test("つながりの地図：置き場所で種類が分かり、点を選ぶと問いと段がその場に出る", async ({ page }) => {
  const errs = noErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "関係");
  const map = d.getByTestId("rel-map");
  const center = async (id: string) => {
    const b = (await map.getByTestId(`rel-node-stats2:${id}`).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const mb = (await map.boundingBox())!,
    mid = { x: mb.x + mb.width / 2, y: mb.y + mb.height / 2 };
  expect((await center("REL-comb-binom")).y).toBeLessThan(mid.y - 40); // 前提は上
  expect((await center("REL-binom-normal")).x).toBeGreaterThan(mid.x + 60); // 変換は右
  // 対比は下（超幾何分布との対比は、同じ相手の移るの点の札になる：同じ相手の点は1つ。docs/decisions.md）
  expect((await center("REL-binom-geom-contrast")).y).toBeGreaterThan(mid.y + 40);
  await map.getByTestId("rel-node-stats2:REL-binom-geom-contrast").click();
  const dig = d.getByTestId("rel-dig");
  await expect(dig.getByTestId("rel-question")).toHaveText("何を数えているかが、どう違う？");
  await expect(dig.getByTestId("tour")).toContainText("1／4");
  expect(Number(await map.getByTestId("rel-node-stats2:REL-binom-normal").getAttribute("opacity"))).toBeLessThan(1);
  await dig.getByTestId("tour-prev").click(); // 1段目の「やめる」で閉じる
  await expect(dig).toHaveCount(0);
  expect(errs).toEqual([]);
});

// 確かめる対象：前提のつながりが効く式の部品を光らせる（関係の focus。#188 07c）。想定する故障：部品の番号と式の木の位置がずれて、違う部品が光る。
// 見つけ方：組合せを選ぶと、光る部品が ₙCₖ（並び方の数）の1つだけ、独立を選ぶと成功・失敗の2つ。既存の「つながりの地図」のテストは問いと段だけを見る
test("前提のつながりを選ぶと、二項分布の式のどの部品で効くかを光らせる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "関係");
  await d.getByTestId("rel-node-stats2:REL-comb-binom").click();
  const f = d.getByTestId("rel-focus");
  await expect(f.locator('[data-on="1"]')).toHaveCount(1);
  await expect(f.locator('[data-on="1"]')).toHaveAttribute("data-part", "0");
  // 光っている所の字が ₙCₖ（C を含み p を含まない）。番号と木の位置がずれると pᵏ などが光る
  const lit = (await f.locator('[data-on="1"] .katex-html, [data-on="1"]').first().textContent()) ?? "";
  expect(lit).toContain("C");
  expect(lit).not.toContain("p");
  await expect(f).toContainText("並び方の数");
  await d.getByTestId("rel-node-stats2:LRN-indep-binom").click();
  await expect(d.getByTestId("rel-focus").locator('[data-on="1"]')).toHaveCount(2);
});

// 確かめる対象：解説・触るは全画面のページで開く（モック 07-2・07-5）。想定する故障：面の中に入れたまま（面の高さで切れる）・← で閉じない。
// 見つけ方：解説のページの大きさが画面いっぱい、← で閉じる。既存の scene.spec は中身（段と数）を見る
// ブラウザの戻るでも解説のページだけを閉じる（stats2-course の issue 850）。検出の確かめ（2026-12-13）：ScenePage の履歴の層を外すと、
//   ここと教科書の ROUTES の「触る」の2本で落ちることを見た
test("解説・触るは全画面のページで開き、← で閉じる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const m = page.getByTestId("media-concept");
  await m.getByRole("radio", { name: /解説/ }).click();
  const pg = page.getByTestId("labs-concept");
  const b = (await pg.boundingBox())!;
  expect(b.width).toBeGreaterThanOrEqual(389);
  expect(b.height).toBeGreaterThanOrEqual(843);
  await page.getByTestId("media-back").click();
  await expect(pg).toHaveCount(0);
  // ブラウザの戻るでも、解説のページだけを閉じ、概念のページはそのまま（stats2-course の issue 850。前は概念のページごと戻った）
  await m.getByRole("radio", { name: /解説/ }).click();
  await expect(pg).toBeVisible();
  await page.goBack();
  await expect(pg).toHaveCount(0);
  await expect(m).toBeVisible();
  // ← で閉じたあとに、履歴に解説の分が残らない（次の戻るで解説が開き直さない）
  await m.getByRole("radio", { name: /解説/ }).click();
  await page.getByTestId("media-back").click();
  await expect(pg).toHaveCount(0);
  const at = page.url();
  await page.goBack();
  await expect(pg).toHaveCount(0);
  expect(page.url()).not.toBe(at);
});

// 確かめる対象：原本の文の「_」の下付き（r_xy・z）を、概念のページで下付きの字として描く（stats2-course #483 の B）。
// 想定する故障：部品の読み方（subText）はあっても、画面の文の所で呼んでいない（下線のまま出る）。
// 見つけ方：偏相関係数の定義の段に <sub> があり、文に「_」が残らないことを見る。既存との違い：tests/unit/subText.test は読み方だけを見て、画面の配線は見ない。
// 検出の確かめ（2026-11-18）：定義の段の subText を外すと落ちることを見た
test("文の中の下付きは、画面では下付きの字で出る（r_xy・z）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-partial-corr");
  const d = page.getByTestId("detail");
  await openTab(page, "概要");
  const def = d.locator("section", { hasText: "定義" }).locator("p").first();
  await expect(def.locator("sub").first()).toHaveText("xy・z");
  await expect(def).not.toContainText("_");
});

// 確かめる対象：全画面の概念のページは、概要 → 式 → 関係を上から1本に並べ、上の切り替えは目次として働く（stats2-course の issue 592 の段 2）。
// 想定する故障：全画面でも1つの中身しか出ない（切り替えないと式・関係が読めない）・並びが崩れる・目次を押しても送られない・
//   送って読んでいる段と目次の選びが食い違う。
// 見つけ方：二項分布の全画面で3つの段がそろって上から並ぶこと。目次の「関係」で関係の段の頭が上の帯の下に来て、目次も「関係」。
//   上へ送り戻すと目次が「概要」に戻る。
// 既存との違い：ほかのテストは openTab で1つの中身を開いて、その中を見る
// 検出の確かめ（2026-11-24）：中身の出し分けを tab === … だけに戻すと、1つ目の確かめで落ちることを見た
test("全画面は概要 → 式 → 関係の1本、切り替えは目次で、読んでいる段に合わせる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  const ys = async () => {
    const out: number[] = [];
    for (const t of ["tab-about", "tab-formula", "tab-rel"]) out.push((await d.getByTestId(t).boundingBox())!.y);
    return out;
  };
  const [a, f, r] = await ys();
  expect(a! < f! && f! < r!, "概要 → 式 → 関係 の順でない").toBe(true);
  const rel = page.getByRole("radio", { name: "関係" });
  await rel.click();
  await expect(rel).toBeChecked();
  // 関係の段の頭が、送る面（ページの中身）の上の端に来る
  const fromTop = () =>
    d.getByTestId("tab-rel").evaluate((el) => {
      let p = el.parentElement;
      while (p && getComputedStyle(p).overflowY !== "auto") p = p.parentElement;
      return el.getBoundingClientRect().top - (p?.getBoundingClientRect().top ?? 0);
    });
  await expect.poll(fromTop, { message: "目次で関係の段へ送られない" }).toBeLessThan(40);
  await d.getByTestId("tab-about").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect(page.getByRole("radio", { name: "概要" }), "送り戻しても目次が替わらない").toBeChecked();
});

// 確かめる対象：関係の段の小さな関係図で、右と左の列の点が中心の箱にかからない（画面の原則 6・12：押せる物と名前が隠れない）。
// 想定する故障：名前の長い相手（パーセントポイント）の点が中心の箱の下に入り、名前が切れて押しにくい（2026-11-24、iPhone の割合のページ）。
// 見つけ方：割合のページの関係図で、点の枠と中心の枠が重ならないこと（画面の上の実寸で測る）。
// 既存との違い：ほかの関係図のテストは関係の行と点の数を見る
// 検出の確かめ（2026-11-24）：右と左の列の幅の上限（SIDE_W）を外すと落ちることを見た
test("関係の段の小さな関係図：右と左の点が中心の箱にかからない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-ratio");
  const d = page.getByTestId("detail");
  await openTab(d, "関係");
  const map = d.getByTestId("rel-map");
  await expect(map).toBeVisible();
  const center = (await map.locator("rect[class*=relMapCenter]").boundingBox())!;
  const nodes = map.locator("[data-testid^=rel-node-] rect");
  expect(await nodes.count()).toBeGreaterThan(0);
  for (const r of await nodes.all()) {
    const b = (await r.boundingBox())!;
    const apart =
      b.x + b.width <= center.x ||
      b.x >= center.x + center.width ||
      b.y + b.height <= center.y ||
      b.y >= center.y + center.height;
    expect(apart, `${await r.locator("xpath=..").getAttribute("aria-label")} が中心の箱にかかる`).toBe(true);
  }
});

// 確かめる対象：概念・関係のページの中身（作業台・長い式・ラボの並べて数える）が、390px の画面から横にはみ出さない。
// 想定する故障：グリッドの欄が中身の幅（長い場面の名前の選び肢・長い式・帯1本の並べ方）まで広がり、ページの本文ごと横に送れてしまう。
//   文書の幅（scrollWidth）は 390 のままなので、文書だけを測るテストでは見つからない（2026-11-25 に期待値・共分散・数え方ラボで起きていた）。
// 見つけ方：本文と、その中の横に送れる箱（式の横送りを除く）の scrollWidth が clientWidth を超えないこと。
// 検出の確かめ（2026-11-25）：作業台・段のグリッドの列の指定と、並べて数える帯の折り返しを外すと、それぞれ落ちることを見た
test("概念・関係のページの中身が 390px から横にはみ出さない（作業台・長い式・ラボ）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const over = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("*")]
        .filter(
          (e) =>
            ["auto", "scroll"].includes(getComputedStyle(e).overflowX) &&
            !e.closest(".katex-display") &&
            !e.classList.contains("katex-display") &&
            e.scrollWidth > e.clientWidth + 1,
        )
        .map((e) => `${e.className} ${e.scrollWidth}/${e.clientWidth}`),
    );
  for (const id of ["TERM-expect", "TERM-cov"]) {
    await page.goto(`./?src=sample/stats2.json&c=stats2%3A${id}`);
    await expect(page.getByTestId("detail")).toBeVisible();
    await expect.poll(over, `${id} の本文が横にはみ出す`).toEqual([]);
  }
  // 数え方ラボ（並べて数える）：6人から3人で、帯1本に並べ方が6つ並ぶ
  // 関係のページ（順列 → 組合せ）の「確かめる」から開く
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-comb");
  const d = page.getByTestId("detail");
  await openTab(d, "関係");
  await d.getByTestId("rel-stats2:REL-perm-to-comb").click();
  await page.locator("[data-testid^=media-panel-]").getByRole("radio", { name: "触る" }).click();
  await expect(page.locator("[class*=_paths_]").first()).toBeVisible(); // 帯の並べ方が出た
  await expect.poll(over, "ラボが横にはみ出す").toEqual([]);
});

// 確かめる対象：ラボの下の帯の札は、何の値かが分かる短い名前（標準化ラボの σ が「Aの」だけになっていた。2026-11-25）。
// 想定する故障：札の名前を長い名前の最初の語から作るので、「Aの σ」が「Aの」になる・長い名前が iPhone の幅で2行に折れる。
// 見つけ方：データの標準化のラボ（確かめる）の札が、平均A・σA・値A・平均B・σB・値B と値。chromium では折れが再現しないので、名前で見る
test("ラボの札は短い名前：標準化ラボは 平均・σ・値 と A・B", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-data-std");
  await page.getByTestId("media-concept").getByRole("radio", { name: "触る" }).click();
  await expect(page.locator("[data-testid^=q-chip-]")).toHaveText([
    /^平均A \d/,
    /^σA \d/,
    /^値A \d/,
    /^平均B \d/,
    /^σB \d/,
    /^値B \d/,
  ]);
});

// 確かめる対象：指で触る端末では、入力欄・選び肢の字が 16px 以上（iPhone の Safari が触れたときに画面を拡大しない）。
// 想定する故障：入力欄の字が 16px 未満（検索欄 14.5px・作業台の場面の選び肢 12.5px）で、iPhone で触れると画面が拡大したまま戻らず、
//   ほかのページへ進んでも右の端が切れる（2026-11-25 の実機の録画。chromium・webkit の画面のテストでは拡大が起きないので、字の大きさで見る）。
// 見つけ方：触る指の端末（hasTouch。pointer: coarse）で、路線図の検索欄と、分散の作業台（式のタブ）の入力欄・選び肢の字の大きさを測る。
// 検出の確かめ（2026-11-25）：base.css の 16px の指定を外すと、検索欄の 14.5px で落ちることを見た（分散の選び肢は指定がないと 12.5px）
test.describe("触る指の端末", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("入力欄・選び肢の字は 16px 以上（iPhone で触れても拡大しない）", async ({ page }) => {
    const small = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("input, select, textarea")]
          .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16)
          .map((e) => `${e.tagName}[${(e as HTMLInputElement).type}] ${getComputedStyle(e).fontSize}`),
      );
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await page.goto("./?src=sample/stats2.json");
    await expect(page.getByRole("combobox", { name: "概念を検索" })).toBeVisible();
    expect(await small()).toEqual([]);
    await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-var");
    const d = page.getByTestId("detail");
    await openTab(d, "式");
    await expect(d.locator("select, input").first()).toBeVisible();
    expect(await small()).toEqual([]);
  });
});

// 確かめる対象：成立条件の欄から、仮定（保証の条件）を持つ主張の欄への入口（stats2-course issue 532 C のあと。渡辺さん 2026-11-26）。
// 想定する故障：入口が出ない（仮定が見つからない）・押しても主張の欄が開かない／見える所へ来ない・仮定を持つ主張のない概念にも出る・数が違う。
// 見つけ方：信頼区間（仮定のある主張 3）で入口の数と、押したあと主張の欄が開いて画面の中にあることを測る。平均（主張なし）では入口がない。
// 既存との違い：claims.spec.ts は主張の欄の中身を見る。ここは成立条件からの行き来だけを見る。
// 検出の確かめ（2026-11-26）：入口の条件を外す形・押しても open にしない形で、それぞれ落ちることを見た
test("成立条件から、仮定を持つ主張の欄を開ける（平均には出ない）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-ci");
  const d = page.getByTestId("detail");
  await d.locator("details", { hasText: "成立条件" }).first().locator("summary").click();
  const go = d.getByTestId("cond-to-claims");
  await expect(go).toContainText("（3）");
  await go.click();
  const box = d.getByTestId("concept-claims");
  await expect(box).toHaveAttribute("open", "");
  await expect(box.locator("summary")).toBeInViewport();
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-mean");
  await page.getByTestId("detail").locator("details", { hasText: "成立条件" }).first().locator("summary").click();
  await expect(page.getByTestId("cond-to-claims")).toHaveCount(0);
});

// 確かめる対象：二項分布ラボの「並びを書き出す」の成功・失敗の印（issue 609 の前の画面の見直し。2026-11-27）。
// 想定する故障：絵文字（🛒❌）に戻る（画面の原則 18）・印が 20px より小さい（原則 6）・凡例が消える（原則 7）・札ごとの確率が消える。
// 見つけ方：概念のページの「確かめる」から開き、並びの中の文字と印の実寸・凡例・札の数を測る。既存のテストは並べて数える（数え方ラボ）だけを見ていた。
test("並びを書き出す：成功・失敗は線の印で、凡例と札ごとの確率がある", async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId("media-concept").getByRole("radio", { name: "触る" }).click();
  const v = page.getByTestId("scene-paths");
  await expect(v).toBeVisible();
  expect(await v.innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
  await expect(v.getByText("成功", { exact: false }).first()).toBeVisible();
  const sizes = await v
    .locator("i")
    .evaluateAll((es) => es.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(20);
  // B(4, 0.25) で 1 回：4 通り、どの札も 0.105
  await expect(v.locator("small")).toHaveText(["0.105", "0.105", "0.105", "0.105"]);
});

// 確かめる対象：概念のページに、中身のない見出しを出さない（式・図は、教材にある概念だけ。渡辺さん 2026-12-25）。
// 想定する故障：段の見出しを条件なしで出し、式や図のない概念で見出しだけが残る（公開中の 161 概念のうち 117 で「式」が空だった）。
// 見つけ方：式も図もない概念（クロス集計表）と、両方ある概念（二項分布）で、見出しの入る段に見出しのほかの中身があること。二項分布では式の段が出ること。
// 既存との違い：上の「1本」のテストは、式のある概念の並びだけを見る
// 検出の確かめ（2026-12-25）：式の段の hasFormula の条件を外すと、クロス集計表で落ちることを見た
test("中身のない見出しを出さない", async ({ page }) => {
  const empty = () =>
    page.getByTestId("detail").evaluate((el) =>
      [...el.querySelectorAll("h3, h4, section > span:first-child")]
        .filter((h) => {
          const box = h.closest("section, [data-testid^=tab-]") ?? h.parentElement!;
          return !box.querySelector("svg, img") && box.textContent!.trim() === h.textContent!.trim();
        })
        .map((h) => h.textContent!.trim()),
    );
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-crosstab");
  await expect(page.getByTestId("tab-rel")).toBeAttached();
  await expect(page.getByTestId("concept-chart")).toHaveCount(0);
  expect(await empty()).toEqual([]);
  await expect(page.getByTestId("tab-formula")).toHaveCount(0);
  await page.goto(URL);
  await expect(page.getByTestId("tab-formula")).toHaveCount(1);
  expect(await empty()).toEqual([]);
});
