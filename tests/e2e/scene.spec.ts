// 解説・触るを JS の部品で描く（stats2-course #188 04b・#192）。二項分布と超幾何分布の対比から開く。
import { test, expect, type Page } from "@playwright/test";
import { openTab } from "./sheet";

const URL = "./?src=sample/stats2.json&c=stats2%3ATERM-binom";
async function open(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  await openTab(page, "関係");
  await page
    .getByTestId("edge-list")
    .getByRole("button", { name: /と 超幾何分布 を比べる/ })
    .click();
  return page.getByTestId("edge-panel");
}
const stat = (panel: ReturnType<Page["getByTestId"]>, key: string) =>
  panel.page().locator(`[data-testid=scene-stats] [data-key=${key}] dd`);

// 確かめる対象：解説の段の状態（set と frames を重ねたもの）が順に図と数に出て、最後に関係の gist の「つまり」が出ること。
// 解説・触るは全画面のページ（body に出す。#188 07）で開くので、ページ全体から探す。
// 想定する故障：段の中の frames が進まず最初の状態で止まる・前の段の終わりを持ち越さない・注目する数（focus）が光らない・つまりの段が抜ける・iframe のまま。
// 見つけ方：2段目（取る数を 5→10→15 に増やす）の終わりで補正 (N−n)/(N−1) が手の値 (20−15)/19＝0.263 になり、その欄が光る。
// 1段目の平均は手の値 5×6/20＝1.5。4段目は「つまり」で gist の文。
test("解説：段ごとに状態が進み、注目する数が光り、最後はつまり（iframe にしない）", async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole("radio", { name: /解説/ }).click();
  await expect(panel.locator("iframe")).toHaveCount(0);
  await expect(page.getByTestId("tour")).toContainText("1／4");
  await expect(stat(panel, "mean")).toHaveText("1.5");
  await page.getByTestId("tour-next").click();
  await expect(stat(panel, "fpc")).toHaveText("0.263", { timeout: 5000 });
  await expect(page.locator("[data-key=fpc]")).toHaveAttribute("data-focus", "true");
  await page.getByTestId("tour-next").click();
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-text")).toContainText("つまり");
  await expect(page.getByTestId("tour-text")).toContainText("戻さずに取り出すと");
  await expect(page.getByTestId("scene")).toBeVisible(); // つまりの段も前の図を残す
});

// 確かめる対象：触るで帯のつまみが状態を変え、数がその場で計算し直されること。
// 想定する故障：つまみと状態がつながらない・N を変えても上限（K・n ≦ N）が追わない・iframe のまま。
// 見つけ方：N を 20 → 21 にすると補正が手の値 (21−5)/(21−1)＝0.8。N を 5 に下げると当たり K（初めは6）が 5 に下がり、補正は 0。
test("触る：帯で N を変えると数がその場で変わり、上限が追う", async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole("radio", { name: /確かめる/ }).click();
  await expect(panel.locator("iframe")).toHaveCount(0);
  await expect(stat(panel, "fpc")).toHaveText("0.789"); // (20−5)/19
  await page.getByTestId("q-chip-N").click();
  await page.getByTestId("scene-N-plus").click();
  await expect(stat(panel, "fpc")).toHaveText("0.8");
  await page.getByTestId("scene-N").fill("5");
  await expect(stat(panel, "fpc")).toHaveText("0");
  await expect(page.getByTestId("q-chip-K")).toContainText("5");
});

// 確かめる対象：正規分布の確率の「確かめる」（mode norm）。2026-11-29 の iPhone で、b を a より小さくして「外側」にすると確率が 100% を超え、
// 「a 以上」に使わない上の端の札が残り、横軸の印の名前（a・μ・b）が重なって読めなかった。
// 想定する故障：端が入れ替わる・向きで使わない端の札が出る・印の名前の重なり。
// 見つけ方：外側にして b を a より小さい値に入れても、b は a で止まり、確率は 0〜100%。a 以上では b の札がない。
//   a と μ を近づけても、同じ段の印の名前の箱が横に重ならない。
test("正規分布の確かめる：端は入れ替わらず確率は 100% 以下、使わない端の札は出さず、印の名前は重ならない", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-normal");
  await page
    .getByTestId("detail")
    .getByRole("radio", { name: /確かめる/ })
    .click();
  const scene = page.getByTestId("scene");
  await expect(scene).toBeVisible();
  await expect(page.getByTestId("q-chip-a")).toBeVisible();
  await expect(page.getByTestId("q-chip-b")).toHaveCount(0);
  // 向きの切り替えは図と同じ箱の中（式の作業台にも同じ名前の「外側」があるので、図の親に絞る）
  await scene.locator("xpath=..").getByRole("radio", { name: "外側", exact: true }).click();
  await page.getByTestId("q-chip-b").click();
  // b のつまみは a（120）より下に動かない（前は μ−4.5σ まで下げられ、b＜a で外側が 100% を超えた）
  await expect(page.getByTestId("scene-b")).toHaveAttribute("min", "120");
  await page.getByTestId("scene-b").fill("120");
  const p = Number(
    ((await page.locator("[data-testid=scene-stats] [data-key=p] dd").textContent()) ?? "").replace("%", ""),
  );
  expect(p).toBeGreaterThanOrEqual(0);
  expect(p).toBeLessThanOrEqual(100);
  await expect(page.getByTestId("q-chip-b")).toContainText("120");
  expect(p).toBe(100);
  // a を μ の近く（101）にして、印の名前の箱が同じ段で重ならない
  await page.getByTestId("q-chip-a").click();
  await page.getByTestId("scene-a").fill("101");
  const boxes = await page
    .locator("[data-testid=scene-density] text")
    .evaluateAll((ts) => ts.map((t) => ({ ...t.getBoundingClientRect().toJSON(), y: Number(t.getAttribute("y")) })));
  expect(boxes.length, "a と μ の印の名前").toBeGreaterThanOrEqual(2);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (boxes[i]!.y === boxes[j]!.y)
        expect(
          boxes[i]!.right <= boxes[j]!.left || boxes[j]!.right <= boxes[i]!.left,
          `印の名前が重なる：${JSON.stringify([boxes[i], boxes[j]])}`,
        ).toBe(true);
});

// 確かめる対象：質的データの図（mode qual。統計図ラボの qual。stats2-course の issue 696）を、関係のページの「確かめる」で部品として描くこと。
// 想定する故障：iframe のまま・図の切り替え（棒・円・帯・パレート）が図に届かない・度数のつまみが割合と中心角に届かない・360px ではみ出す。
// 見つけ方：見本の 円グラフと帯グラフ の比べるに qual の版を書き足して開く。円にして食品の中心角 162°（45÷100×360）、
//   食品の度数を 0 にすると、いちばん多いが日用品に変わる。数の求め方は math-lab の sceneQual.test で見る
test("触る：質的データの図を部品で描き、図の切り替えと度数のつまみが数に届く", async ({ page }) => {
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    const rel = net.relations.find((x: { id: string }) => x.id === "stats2:REL-pie-band");
    rel.labs = [
      {
        id: "LAB-graph",
        url: "https://watanabe-masao.github.io/stats2-labs/graph/?p=u04-band",
        title: "統計図ラボ",
        kind: "check",
        preset: "u04-band",
        purpose: "度数を動かし、帯と円で割合がどう変わるかを見る",
        play: { mode: "qual", set: { kind: "band", n: [45, 25, 15, 10, 5] } },
      },
    ];
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-pie");
  await openTab(page, "関係");
  await page
    .getByTestId("edge-list")
    .getByRole("button", { name: /と 帯グラフ を比べる/ })
    .click();
  const panel = page.getByTestId("edge-panel");
  await panel.getByRole("radio", { name: /確かめる/ }).click();
  await expect(panel.locator("iframe")).toHaveCount(0);
  await expect(page.getByTestId("scene")).toBeVisible();
  await page.getByRole("radio", { name: "円" }).click();
  const qs = (k: string) => page.locator(`[data-testid=scene-stats] [data-key="${k}"] dd`);
  await expect(qs("angle:0")).toHaveText("162°");
  await page.getByTestId("q-chip-n.0").click();
  await page.getByTestId("scene-n-0").fill("0");
  await expect(qs("topName")).toContainText("日用品");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page
    .getByTestId("scene")
    .screenshot({ path: "test-results/qual-scene.png" })
    .catch(() => {});
});

// 確かめる対象：図をつなげる（mode link。統計図ラボの link。stats2-course の issue 696）を、関係のページの「確かめる」で部品として描くこと。
// 想定する故障：iframe のまま・値のつまみが中央値・外れ値に届かない・階級の幅の切り替えが図に届かない・360px ではみ出す。
// 見つけ方：見本の 棒グラフ と ヒストグラム の比べるに link の版を書き足して開く。最大 55 を 40 にすると外れ値候補が 1 → 0。数の求め方は sceneLink.test
test("触る：図をつなげるを部品で描き、値のつまみが外れ値に届く", async ({ page }) => {
  await page.route("**/sample/stats2.json", async (r) => {
    const net = await (await r.fetch()).json();
    const rel = net.relations.find((x: { id: string }) => x.id === "stats2:REL-bar-hist");
    rel.labs = [
      {
        id: "LAB-graph",
        url: "https://watanabe-masao.github.io/stats2-labs/graph/?p=rel-barhist",
        title: "統計図ラボ",
        kind: "check",
        preset: "rel-barhist",
        purpose: "値を動かし、柱と箱がどう変わるかを見る",
        play: { mode: "link", set: { data: "sales", w: 10, pick: 19, value: 55 } },
      },
    ];
    await r.fulfill({ json: net });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-bar");
  await openTab(page, "関係");
  await page
    .getByTestId("edge-list")
    .getByRole("button", { name: /と ヒストグラム を比べる/ })
    .click();
  const panel = page.getByTestId("edge-panel");
  await panel.getByRole("radio", { name: /確かめる/ }).click();
  await expect(panel.locator("iframe")).toHaveCount(0);
  const qs = (k: string) => page.locator(`[data-testid=scene-stats] [data-key="${k}"] dd`);
  await expect(qs("outliers")).toHaveText("1");
  await expect(qs("median")).toHaveText("26.5");
  await page.getByTestId("q-chip-value").click();
  await page.getByTestId("scene-value").fill("40");
  await expect(qs("outliers")).toHaveText("0");
  await page.getByRole("radio", { name: "20" }).click();
  await expect(qs("modeClass")).toHaveText("20〜40");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
