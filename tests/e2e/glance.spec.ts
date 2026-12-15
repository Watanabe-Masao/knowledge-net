// 語のひと目（stats2-course #592 の段 1・#593）：文の下の語の札を押すと、その語の定義1文と式を下から出す。スマホの幅（390px）で見る。
import { test, expect } from "@playwright/test";
import { openTab } from "./sheet";

const at = (id: string) => `./?src=sample/stats2.json&c=${encodeURIComponent(id)}`;

// 確かめる対象：ひと目を開いて閉じても、読んでいた所（概念・送った位置）が替わらない（画面の原則 1・3）。
// 想定する故障：札を押すと前のとおりページが替わる・閉じると上へ戻る・ひと目に定義1文と式が出ない・札が 44px 未満。
// 見つけ方：分散のページ（全画面）で定義の下の「期待値」の札まで送り、押す。ひと目に期待値の定義1文と式。閉じたあと URL の c と送った位置が同じ。
// 既存との違い：成立条件・主張のテストは、札からひと目を経てページへ行けることだけを見る
// 検出の確かめ（2026-11-24）：ひと目を開く関数（GlanceRoot の open）を何もしないものにすると、ひと目が出ずに落ちることを見た
test("文の下の語の札でひと目が出て、閉じると読んでいた所のまま", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-var"));
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  const word = d.getByTestId("word-stats2:TERM-expect").first();
  await word.scrollIntoViewIfNeeded();
  expect((await word.boundingBox())!.height, "札が 44px より小さい").toBeGreaterThanOrEqual(44);
  const scroller = async () =>
    word.evaluate((el) => {
      let p: HTMLElement | null = el.parentElement;
      while (p && p.scrollHeight <= p.clientHeight) p = p.parentElement;
      return p ? p.scrollTop : 0;
    });
  const y0 = await scroller();
  await word.click();
  const g = page.getByTestId("glance");
  await expect(g).toBeVisible();
  await expect(g.getByTestId("glance-text")).toContainText("重み付けした平均");
  await expect(g.getByTestId("glance-tex")).toBeVisible();
  await expect(page).toHaveURL(/c=stats2%3ATERM-var/);
  await g.getByRole("button", { name: "閉じる" }).click();
  await expect(g).toHaveCount(0);
  await expect(page).toHaveURL(/c=stats2%3ATERM-var/);
  await expect(d.locator("h2")).toHaveText("分散");
  expect(await scroller(), "閉じたら送った位置が替わった").toBe(y0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

// 確かめる対象：ひと目の中の語から次のひと目へ、来た道を上に出し、‹ で1つ戻る。「ページを開く」で初めてページが替わる（原則 11）。
// 想定する故障：次の語でひと目が閉じる・来た道が出ない・‹ で閉じてしまう・「ページを開く」がない、または別の概念へ行く。
// 見つけ方：分散 → 期待値 のひと目で「確率変数」を押すと、来た道「期待値 › 確率変数」。‹ で期待値に戻り、「ページを開く」で期待値のページ。
// 既存との違い：上はひと目を1つ開いて閉じるだけ
test("ひと目の中の語で次のひと目、‹ で戻り、「ページを開く」でその概念へ", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-var"));
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  await d.getByTestId("word-stats2:TERM-expect").first().click();
  const g = page.getByTestId("glance");
  await g.getByTestId("glance-term-stats2:TERM-rv").click();
  await expect(g.getByTestId("glance-trail")).toContainText("期待値");
  await expect(g.getByTestId("glance-trail")).toContainText("確率変数");
  await expect(g.getByTestId("glance-text")).not.toContainText("重み付けした平均");
  const back = g.getByTestId("glance-back");
  expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(g.getByTestId("glance-text")).toContainText("重み付けした平均");
  await expect(g.getByTestId("glance-trail")).toHaveCount(0);
  await g.getByTestId("glance-open").click();
  await expect(g).toHaveCount(0);
  await expect(page).toHaveURL(/c=stats2%3ATERM-expect/);
  await expect(page.getByTestId("detail").locator("h2")).toHaveText("期待値");
});

// 確かめる対象：ひと目の「開く」で入ったページから、さらにひと目の「開く」で進んでも、戻る1回で1つずつ前のページへ戻る。
// 想定する故障：ひと目の「開く」がひと目の項目をページで置き換えるとき、層の印と積んだ数（depth）を項目に残し、次の「開く」が
//   層がもう1段あると数えて2段戻り、1つ前のページの項目を消す（stats2-course の issue 817 の G7R2-02。PR 491 で入った後戻り）。
// 見つけ方：分散 → 期待値（ひと目の「開く」）→ 確率変数（そのページのひと目の「開く」）→ 戻る1回で期待値、もう1回で分散。
// 既存との違い：上はひと目の「開く」を1回だけ。viewer-lab の「層の上のひと目」は、下に本当の層（基本と用語）があるときの1段を見る
// 検出の確かめ（2026-12-15）：release で項目から自分の層の印と数を外す処理を外すと、戻る1回目で分散へ飛んで落ちることを見た
test("ひと目の「開く」を続けても、戻るで1つずつ前のページへ（層の数を項目に残さない）", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-var"));
  const d = page.getByTestId("detail");
  const g = page.getByTestId("glance");
  await openTab(d, "概要");
  await d.getByTestId("word-stats2:TERM-expect").first().click();
  await g.getByTestId("glance-open").click();
  await expect(d.locator("h2")).toHaveText("期待値");
  await openTab(d, "概要");
  await d.getByTestId("word-stats2:TERM-rv").first().click();
  await g.getByTestId("glance-open").click();
  await expect(d.locator("h2")).toHaveText("確率変数");
  await page.goBack();
  await expect(d.locator("h2")).toHaveText("期待値");
  await page.goBack();
  await expect(d.locator("h2")).toHaveText("分散");
});

// 確かめる対象：ひと目が、概念のページ（全画面）の外の、画面いっぱいの固定の層に出て、一番上で押せる（2026-11-25 の実機の録画）。
// 想定する故障：iPhone の実機で、ページの送る面がひと目の上に描かれ、ひと目が見えないまま押せる（2回目に押すと見えない「ページを開く」が押され、別の概念へ移る）。
//   chromium・webkit の見立てでは描かれ方の違いが起きないので、置き場所（ページの外・body の直下の固定の層）と、真ん中の点がひと目であることを見る。
// 検出の確かめ（2026-11-25）：出す先を body でなく #root にすると、置き場所の確かめで落ちることを見た
test("ひと目はページの外の固定の層に出て、一番上で押せる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-binom"));
  const w = page.getByTestId("detail").getByTestId("word-stats2:TERM-indep").first();
  await w.scrollIntoViewIfNeeded();
  await w.click();
  const g = page.getByTestId("glance");
  await expect(g).toBeVisible();
  // 下から出る動きが止まってから測る
  await expect
    .poll(() => g.evaluate((el) => el.getAnimations().filter((a) => a.playState === "running").length))
    .toBe(0);
  const r = await g.evaluate((el) => {
    const layer = el.parentElement!;
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return {
      outsidePage: !el.closest('[data-testid="detail"]') && !el.closest("main"),
      layerOnBody: layer.parentElement === document.body && getComputedStyle(layer).position === "fixed",
      top: el.contains(hit),
    };
  });
  expect(r).toEqual({ outsidePage: true, layerOnBody: true, top: true });
});

// 確かめる対象：ひと目の式も、本の式と同じ長押しで「TeX をコピー」が出る（画面の原則 4。渡辺さん 2026-12-08 の iPhone 実機：
//   ひと目の式は文字の選択にしかならなかった）。カードを閉じても、ひと目は開いたまま（層の重なり）。
// 想定する故障：ひと目の式が長押しの部品で包まれていない・写した TeX が表示の式と違う・カードを閉じるとひと目まで閉じる。
// 見つけ方：分散のひと目で式を長押しし、クリップボードの中身が式の TeX（V(X)）か。Escape でカードだけ閉じるか。
// 既存との違い：本の式の長押し（book.spec）は節の中の式だけを見ていて、ひと目のシートの中は見ていなかった
// 検出の確かめ（2026-12-08）：FormulaPress で包む前の Glance では peek-formula が出ずに落ちた。カードの重なりを 53 のままにすると、ひと目の下に隠れて「TeX をコピー」が押せずに落ちた
test("ひと目の式も長押しで TeX をコピーでき、カードを閉じてもひと目は残る", async ({ page }) => {
  // 写した中身は差し替えたクリップボードで読む（WebKit の Playwright は許可を持たないので、前は WebKit で中身を見ていなかった。
  // どちらのブラウザでも同じ確かめが走る。独立審査その2の S2C-04・book.spec の stubClipboard と同じ形）
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => void copied.push(t), readText: async () => copied.at(-1) ?? "" },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("stats2:TERM-var"));
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  const word = d.getByTestId("word-stats2:TERM-expect").first();
  await word.scrollIntoViewIfNeeded();
  await word.click();
  const g = page.getByTestId("glance");
  const tex = g.getByTestId("glance-tex");
  await expect(tex).toBeVisible();
  await tex.hover({ position: { x: 20, y: 10 } });
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const peek = page.getByTestId("peek-formula");
  await expect(peek).toBeVisible();
  await peek.getByTestId("formula-copy").click(); // ひと目の下に隠れていれば、押せずに落ちる
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/E\(X\)|\\mathrm\{E\}|E\\left/);
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  await expect(g).toBeVisible();
});
