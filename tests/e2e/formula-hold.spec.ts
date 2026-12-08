// 式の長押しの見張り（FormulaHold。stats2-course の issue 751、渡辺さん 2026-12-08：全部の式に書かなくていいように、構造で）。
import { test, expect, type Page, type Locator } from "@playwright/test";
import { openTab } from "./sheet";
import { readFileSync } from "node:fs";

const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url).pathname, "utf8"));

const SRC = "src=sample/stats2.json";

/** 画面に出ている式（入れ子の内側を除く）の数と、元の TeX（annotation）を持たない式の数 */
const formulasOn = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll(".katex")].filter((k) => !k.parentElement?.closest(".katex"));
    const bad = all.filter((k) => !k.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim());
    // 見えない MathML が選択・押す対象になっていないか（iPhone の長押しで文字の選択が出た。2026-12-08 の実機確認）
    const off = (e: Element) => (getComputedStyle(e).userSelect || getComputedStyle(e).webkitUserSelect) === "none";
    const pick = all.filter((k) => {
      const m = k.querySelector(".katex-mathml");
      return !off(k) || (m && (getComputedStyle(m).pointerEvents !== "none" || !off(m)));
    });
    return {
      n: all.length,
      bad: bad.map((k) => (k.textContent ?? "").slice(0, 30)),
      pick: pick.map((k) => (k.textContent ?? "").slice(0, 30)),
    };
  });

const hold = async (page: Page, el: Locator) => {
  await el.scrollIntoViewIfNeeded();
  const b = (await el.boundingBox())!;
  await page.mouse.move(b.x + Math.min(12, b.width / 2), b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
};

// 確かめる対象：どの画面の式も、長押しで写せる元の TeX を持っている（式を出す側が何もしなくても）。
// 想定する故障：ある部品が KaTeX を HTML だけで描き（output: "html"）、元の TeX が式の中に無い → その画面の式だけ長押しで何も出ない。
//   新しい画面で式を増やしたときの取りこぼしも、ここで止まる。
// 見つけ方：教科書・概念のページ（概要・式・作業台・1段ずつの計算）・実験室（考察まで）を開き、出ている全部の式に annotation があるか。
// 既存との違い：下のテストは長押しの働きを代表の式で見る。ここは画面の全部の式を数で見る
// 検出の確かめ（2026-12-08）：math-lab の Formula と作業台の render を output: "html" に戻すと、概念のページの式で落ちた。
//   この確かめを足したとき、公開版で式の文字の選択を止める規則（FormulaHold の CSS）が組み立てで捨てられていたことが分かった（CSS モジュールで
//   クラス名を使っていなかった）。iPhone の実機で長押しに文字の選択が出た件。ふつうの CSS にすると通り、.katex-mathml の規則を外すと落ちる
test("どの画面の式も、長押しで写す元の TeX を持っている", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const seen: string[] = [];
  const check = async (where: string) => {
    const r = await formulasOn(page);
    expect(r.bad, `${where}：元の TeX を持たない式`).toEqual([]);
    expect(r.pick, `${where}：文字を選べる式（.katex か、見えない MathML を選べる・押せる）`).toEqual([]);
    seen.push(`${where} ${r.n}`);
  };
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: BOOK }));
  await page.route("**/stats2-labs/fig/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
    }),
  );
  await page.goto(`./?${SRC}&b=CH-08`);
  await expect(page.getByTestId("book-s-mean")).toBeVisible();
  await check("教科書 第8章");

  await page.goto(`./?${SRC}&c=stats2:TERM-binom`);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  await check("二項分布 概要");
  await openTab(d, "式");
  await check("二項分布 式（作業台）");

  await page.goto(`./?${SRC}&c=stats2:TERM-expo`);
  await openTab(d, "式");
  await d.getByTestId("more-formulas").locator("summary").click();
  const f = d.getByTestId("formula").filter({ hasText: "E(X)" }).first();
  await f.getByRole("button", { name: "値を入れて計算する" }).click();
  await f.getByRole("spinbutton", { name: /^λ/ }).fill("0.25");
  await expect(f.getByTestId("expansion")).toBeVisible();
  await check("指数分布 式の一覧と1段ずつの計算");

  await page.goto(`./?${SRC}&x=stats2:EXP-binom-p&q=stats2:binom-B-01`);
  const x = page.getByTestId("experiment");
  await expect(x.getByRole("radiogroup").first()).toBeVisible();
  for (const g of await x.getByRole("radiogroup").all()) await g.getByRole("radio").first().click({ timeout: 5000 });
  await x.getByRole("button", { name: "この予測で実験する" }).click();
  await x.getByTestId((await x.getByTestId("exp-run-100").count()) ? "exp-run-100" : "exp-run-big").click();
  await expect(x.getByTestId("exp-to-observe")).toBeEnabled({ timeout: 15000 });
  await x.getByTestId("exp-to-observe").click();
  await x.getByRole("button", { name: /理由を考える/ }).click();
  await check("実験室 考察");
  await x.getByRole("button", { name: "応用の課題へ" }).click();
  await check("実験室 応用");
  // 式が1つも出ない画面ばかりでは、確かめたことにならない
  expect(seen.filter((s) => !s.endsWith(" 0")).length, seen.join("、")).toBeGreaterThanOrEqual(4);
});

// 確かめる対象：概念のページの定義の式と作業台の式を長押しすると、カードが出て、見えている式の TeX を写せる。
//   作業台では、長押しを放した押しで記号・かたまりを選ばない（押す＝意味・選ぶ、長押し＝コピー・保存）。ふつうに押せば今までどおり選べる。
// 想定する故障：見張りが式の上の長押しを拾わない・写した TeX に記号の印（\htmlData）が残る・長押しのあとの click でかたまりが選ばれて帯が替わる。
// 見つけ方：二項分布のページで長押しし、クリップボードの中身（印が無いこと）と、帯（ws-strip）の文が長押しの前後で同じか。
// 既存との違い：book.spec は本の式、glance.spec はひと目の式。押して使う式（作業台）と、印の付いた TeX は見ていなかった
//   コピーのあとに閉じる待ち（0.9 秒）が、Esc で閉じたあとも残り、続けて開いた次の式のカードを閉じる。
// 検出の確かめ（2026-12-08）：見張りの click を止める所を外したとき、作業台の data-tex（式の木から作る印のない TeX）を外したとき、どちらもこのテストが落ちた。
//   FormulaMenu の待ちを捨てる所を外すと、「0.9 秒を過ぎても開いたまま」で落ちた（それまで 8 回に 1 回ほどの揺れとして出ていた）
test("概念のページ：定義の式と作業台の式を長押しして TeX をコピー、長押しではかたまりを選ばない", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&c=stats2:TERM-binom`);
  const d = page.getByTestId("detail");
  const peek = page.getByTestId("peek-formula");
  const copied = async () => {
    await peek.getByTestId("formula-copy").click();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await openTab(d, "概要");
  await hold(page, d.getByTestId("concept-def-tex"));
  await expect(peek).toBeVisible();
  expect(await copied()).toContain("\\mathrm{C}_{k}");
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);

  await openTab(d, "式");
  const ws = d.getByTestId("ws-formula");
  const strip = d.getByTestId("ws-strip");
  const before = await strip.innerText();
  await hold(page, ws.locator('[data-part="2"]').first());
  await expect(peek).toBeVisible();
  // 前のカードのコピーから 0.9 秒を過ぎても、今のカードは開いたまま（前のカードの「コピーのあとに閉じる」待ちが残っていない）
  await page.waitForTimeout(900);
  await expect(peek, "前のカードのコピーのあとの待ちが、次のカードを閉じた").toBeVisible();
  const t = await copied();
  expect(t).toContain("\\mathrm{C}_{k}");
  expect(t, "記号・かたまりの印が残った").not.toContain("htmlData");
  // 二項分布の作業台の式で、data-tex（木から作った TeX）が読まれずに「印を外す」道に落ちたことを見つける印。一般に {{ を含む TeX が誤りという意味ではない
  expect(t, "式の木から作った印のない TeX でない（印を外した括弧が残った）").not.toContain("{{");
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  expect(await strip.innerText(), "長押しでかたまりが選ばれた").toBe(before);
  await ws.locator('[data-part="2"]').first().click(); // ふつうに押せば選べる
  await expect(strip).toContainText("失敗");
});

// 確かめる対象：2本の指（関係図のつまむ操作など）では長押しにしない。1本目が式の外・2本目が式の上でも同じ。
//   長押しのあとに2本目の指が触れて離れても、1本目を放した押しで中のかたまりを選ばない。
// 想定する故障：長押しの候補になった指だけを覚えていて、式の外から触れた1本目を数えない（独立レビュー 2026-12-08 の A-01）。
//   2本目の指の触れ始めで、長押しのあとの押しを止める印が消える。
//   離れの知らせが来ないまま新しい主の指が触れたとき、前の指の長押しの待ちが残り、触れていない式のカードがあとから開く（A-01a）。
// 見つけ方：指の番号（pointerId）と isPrimary を付けた PointerEvent を順に送る（Playwright のマウスは1本なので）。カードが出るか・帯の文が変わるか。
// 既存との違い：上の2つは1本の指だけ
// 検出の確かめ（2026-12-08）：触れている指の記録（touching）を使わない前の形に戻すと、1つ目の確かめでカードが出て落ちた。
//   主の指の触れ始めで前の待ちを消す所（cancel）を外すと、「離れの知らせが来なかった」の確かめで落ちた
test("2本の指では長押しにしない・長押しのあとの2本目で、放した押しが選んだことにならない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&c=stats2:TERM-binom`);
  const d = page.getByTestId("detail");
  await openTab(d, "式");
  const ws = d.getByTestId("ws-formula");
  const part = ws.locator('[data-part="2"]').first();
  await part.scrollIntoViewIfNeeded();
  const send = (sel: "part" | "out", type: string, id: number, primary: boolean) =>
    page.evaluate(
      ([sel, type, id, primary]) => {
        const el =
          sel === "part"
            ? document.querySelector('[data-testid="ws-formula"] [data-part="2"]')!
            : document.querySelector('[data-testid="detail"] h2')!;
        const r = el.getBoundingClientRect();
        el.dispatchEvent(
          new PointerEvent(type as string, {
            bubbles: true,
            cancelable: true,
            pointerId: id as number,
            isPrimary: primary as boolean,
            pointerType: "touch",
            clientX: r.x + 4,
            clientY: r.y + r.height / 2,
          }),
        );
      },
      [sel, type, id, primary] as const,
    );
  const peek = page.getByTestId("peek-formula");
  // 1本目が式の外、2本目が式の上：長押しにしない
  await send("out", "pointerdown", 1, true);
  await send("part", "pointerdown", 2, false);
  await page.waitForTimeout(700);
  await expect(peek).toHaveCount(0);
  await send("part", "pointerup", 2, false);
  await send("out", "pointerup", 1, true);
  // 1本で長押し → カード。2本目が触れて離れ、1本目を放した押しは選んだことにしない
  const strip = d.getByTestId("ws-strip");
  const before = await strip.innerText();
  await send("part", "pointerdown", 3, true);
  await page.waitForTimeout(700);
  await expect(peek).toBeVisible();
  await send("out", "pointerdown", 4, false);
  await send("out", "pointerup", 4, false);
  await send("part", "pointerup", 3, true);
  await part.dispatchEvent("click");
  expect(await strip.innerText(), "長押しのあとの押しで、かたまりが選ばれた").toBe(before);
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  // 離れの知らせが来なかった（A-01a）：式で触れ始めた指の離れが来ないまま、新しい主の指が式の外に触れる → 前の式のカードを開かない
  await send("part", "pointerdown", 5, true);
  await send("out", "pointerdown", 6, true);
  await page.waitForTimeout(700);
  await expect(peek, "離れの知らせが来なかった前の指の長押しが、あとから開いた").toHaveCount(0);
  await send("out", "pointerup", 6, true);
  // 同じく、新しい主の指が式に触れてすぐ離れる → 前の指のカードも、新しい指のカードも開かない
  await send("part", "pointerdown", 7, true);
  await send("part", "pointerdown", 8, true);
  await send("part", "pointerup", 8, true);
  await page.waitForTimeout(700);
  await expect(peek, "すぐ離した押しのあとに、前の指のカードが開いた").toHaveCount(0);
  // 主でない指だけで触れても、長押しは始めない
  await send("part", "pointerdown", 9, false);
  await page.waitForTimeout(700);
  await expect(peek).toHaveCount(0);
  await send("part", "pointerup", 9, false);
  // 知らせが欠けたあとでも、ふつうの長押しはまた使える（記録が詰まらない）
  await send("part", "pointerdown", 10, true);
  await page.waitForTimeout(700);
  await expect(peek, "知らせが欠けたあと、長押しが二度と始まらなくなった").toBeVisible();
  await send("part", "pointerup", 10, true);
});

// 確かめる対象：カードのコピー・画像の保存の結果や、コピーのあとに閉じる待ちが、そのカードが生きている間だけ効く。
// 想定する故障（独立レビュー 2026-12-08 の A-03）：コピーの完了より先にカードを閉じると、完了のあとに閉じる待ちが入って次のカードを閉じる。
//   続けて2回コピーを押すと、1回目の待ちが捨てられずに残り、2回目の押しから 0.9 秒たつ前にカードが閉じる。
//   画像の保存（共有の画面）が終わる前にカードを閉じると、保存のあとの「閉じる」が次のカードを閉じる。
// 見つけ方：クリップボードと共有を、遅れて終わる仮の関数に替え、閉じたあとに同じ式を長押しして開いた次のカードが開いたままか。
// 既存との違い：上のテストは、コピーが済んでから Esc で閉じた場合だけ
// 検出の確かめ（2026-12-08）：カードの寿命（alive）を見る所を外すと、コピー・保存の確かめで落ちた。前の待ちを捨てる所（closeSoon の clearTimeout）を外すと、2回押しの確かめで落ちた
test("カードを閉じたあとに届いたコピー・保存の結果で、次のカードを閉じない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&c=stats2:TERM-binom`);
  const d = page.getByTestId("detail");
  await openTab(d, "概要");
  const f = d.getByTestId("concept-def-tex");
  const peek = page.getByTestId("peek-formula");
  // 600ms 遅れて終わるクリップボードと共有（iPhone の共有の画面を開いている間の代わり）
  await page.evaluate(() => {
    const slow = () => new Promise<void>((r) => setTimeout(r, 600));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: slow } });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: slow });
  });
  const again = async (why: string) => {
    await page.keyboard.press("Escape");
    await expect(peek).toHaveCount(0);
    await hold(page, f);
    await expect(peek).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(peek, why).toBeVisible();
  };
  // コピーの完了より先に閉じる
  await hold(page, f);
  await peek.getByTestId("formula-copy").click();
  await again("閉じたあとに終わったコピーの待ちが、次のカードを閉じた");
  // 画像の保存が終わる前に閉じる
  await expect(peek.getByTestId("formula-save")).toBeEnabled({ timeout: 10000 });
  await peek.getByTestId("formula-save").click();
  await again("閉じたあとに終わった保存が、次のカードを閉じた");
  // 続けて2回コピー：閉じるのは2回目の押しから 0.9 秒後（1回目の待ちが残らない）
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } }),
  );
  await peek.getByTestId("formula-copy").click();
  await page.waitForTimeout(500);
  await peek.getByTestId("formula-copy").click();
  await page.waitForTimeout(600);
  await expect(peek, "1回目のコピーの待ちが残り、2回目から 0.9 秒たつ前に閉じた").toBeVisible();
  await expect(peek).toHaveCount(0, { timeout: 3000 });
});

// 確かめる対象：画像にする部品（MathJax）を読み込めなかったとき、カードはその理由と次の手を出し、「画像を用意しています…」を出したままにしない。
//   次に長押ししたときは、もう一度読み込んで画像にできる（一度の失敗を覚えない）。
// 想定する故障（渡辺さん 2026-12-08 の iPhone の実機確認）：画面を開いたまま公開が更新され、古い名前の部品を探して失敗した。
//   失敗を覚えたままにして、どの式も画像にできなくなった。カードに「用意しています」と「できなかった」が両方出た。
// 見つけ方：部品の1つ（AmsConfiguration）の読み込みを断ってから長押しし、文と「画像で保存」のボタンを見る。断るのをやめてもう一度長押しする。
// 既存との違い：上のテストは画像の部品が読み込める場合だけ
// 検出の確かめ（2026-12-08）：失敗を覚えない所（conv.catch）を外すと2回目で落ち、ボタンを隠す所（noPng）を外すと1回目で落ちた
test("画像の部品を読み込めなかったときは理由を出し、次の長押しでもう一度読み込む", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/assets/AmsConfiguration-*.js", (r) => r.abort());
  await page.goto(`./?${SRC}&c=stats2:TERM-binom`);
  const d = page.getByTestId("detail");
  const peek = page.getByTestId("peek-formula");
  await openTab(d, "概要");
  const f = d.getByTestId("concept-def-tex");
  await hold(page, f);
  await expect(peek).toBeVisible();
  await expect(peek.getByRole("status")).toContainText("画面を読み込み直すと使える");
  await expect(peek.getByTestId("formula-save"), "「画像を用意しています…」を出したまま").toHaveCount(0);
  await expect(peek.getByTestId("formula-copy")).toBeVisible(); // TeX のコピーは使える
  await page.keyboard.press("Escape");
  await page.unroute("**/assets/AmsConfiguration-*.js");
  await hold(page, f);
  await expect(peek.getByTestId("formula-save"), "一度の失敗を覚えて、もう読み込まない").toBeEnabled({
    timeout: 15000,
  });
});
