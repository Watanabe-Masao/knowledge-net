// 教科書（読む入口。stats2-course の issue 717。渡辺さん 2026-12-05「教科書は読んで筋道をつかむ入口」）。
// 見本：fixtures/book-stats2.json は教材の公開版（stats2-labs の book/stats2.json）の写しで、版を sample.lock.json に固定する
//   （npm run sample がずれを止める。取り込みは node scripts/sync-sample.mjs --update。stats2-course の issue 850）。
//   前は第8章が下書きのころの手の写しで、版の固定がなかった。章の状態（準備中・下書き）に頼る試験は、下の withStatus で読み込みを書き換える。
//   型は schema/kn-book-v1.json（照らすのは tests/unit/book-schema.test.ts）。
import { test, expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const SRC = "src=sample/stats2.json";
/** 読む人が指で送ったように、その物まで送る（指の動き touchmove を先に起こす）。読む面は、触っていないのに大きく飛んだ送りを
 *  読んでいた所へ戻すので（BookPage の見張り）、送る操作のない scrollIntoView だけでは戻されることがある（CI で、答えを押した
 *  あとの送りが戻された。押しただけは送る操作に数えない。stats2-course の issue 901） */
const readTo = (l: Locator, block: ScrollLogicalPosition) =>
  l.evaluate((e, b) => (window.dispatchEvent(new Event("touchmove")), e.scrollIntoView({ block: b })), block);
const BOOK = JSON.parse(readFileSync(new URL("./fixtures/book-stats2.json", import.meta.url), "utf8"));
const LAB = "<!doctype html><title>lab</title><p data-testid='stub-lab'>ラボ</p>";

/** 見本の章の状態だけを書き換えた教科書（準備中の章・下書きの章を見る試験のため。公開が進んでも試験の前提が変わらない） */
const withStatus = (st: Record<string, "planned" | "draft" | "published">) => {
  const b = JSON.parse(JSON.stringify(BOOK));
  for (const c of b.chapters) if (st[c.id]) c.status = st[c.id];
  return b;
};

// 写した中身を読むための差し替え（クリップボードの許可は WebKit の Playwright にないので、許可の要る確かめをやめ、
// writeText に渡した文字を覚えて読む。どちらのブラウザでも同じ確かめが走る。stats2-course の issue 868 の S2-03）
async function stubClipboard(page: Page) {
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => void copied.push(t), readText: async () => copied.at(-1) ?? "" },
    });
  });
}

async function serve(page: Page, book: unknown = BOOK) {
  await page.route("**/stats2-labs/book/stats2.json", (r) =>
    book ? r.fulfill({ json: book }) : r.fulfill({ status: 404, body: "" }),
  );
  await page.route("**/stats2-labs/center/**", (r) => r.fulfill({ contentType: "text/html", body: LAB }));
  // 図は少し遅れて届く（実機と同じく、本文を送ったあとに図が読み込まれる。図の大きさ w・h で場所をとっていれば、本文はずれない）。
  // 返す図の大きさは書き出しの w・h と違ってよい（場所は w・h で決まる）
  await page.route("**/stats2-labs/fig/**", async (r) => {
    await new Promise((ok) => setTimeout(ok, 250));
    return r.fulfill({
      contentType: "image/svg+xml",
      body: "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200'/>",
    });
  });
}

// 確かめる対象：路線図 → 教科書の目次 → 第8章。ゴール・節・図が、ラボを開かずに読める。ラボは押したときだけ読み込み、閉じると同じ節に戻る。
// 想定する故障：入口がない・準備中の章が押せる・ラボを最初から読み込む（本文を待たせる）・閉じると上に戻る（画面の原則 3）・スマホで横にはみ出す。
// 見つけ方：390px で、本文の中の iframe の数（開く前 0）、閉じたあとの節の位置、ページの横幅と押す所の高さ。
// 検出の確かめ（2026-12-05）：ラボの部品が最初から iframe を出す形にすると「開く前 0」で落ちることを見た
test("教科書：路線図から目次 → 第8章。ラボなしで読め、ラボは押したときだけ開き、閉じると同じ所", async ({ page }) => {
  await serve(page, withStatus({ "CH-07": "planned" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  const toc = page.getByTestId("book-toc");
  await expect(toc).toBeVisible();
  await expect(toc.getByTestId("book-ch-CH-07")).toContainText("準備中");
  await expect(toc.getByTestId("book-ch-CH-07").locator("button")).toHaveCount(0);
  await toc.getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  await expect(ch.getByTestId("book-goal")).toContainText("中央値");
  await expect(ch.getByTestId("book-goal")).toContainText("平均");
  await expect(ch.locator("section[data-testid^=book-s-]")).toHaveCount(11);
  await expect(ch.getByTestId("book-s-mean").locator("h2")).toContainText("8.2");
  // 節の終わりの「次：」で次の節へ（読む流れ。stats2-course の issue 719）
  await ch.getByTestId("book-next-s-summary").click();
  await expect(ch.getByTestId("book-s-mean")).toBeInViewport();
  await expect(ch.getByTestId("book-fig-FIG-U06-concept")).toBeVisible();
  await expect(ch.locator(".katex").first()).toBeAttached();
  expect(await page.locator("iframe").count()).toBe(0); // ラボは押すまで読み込まない
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(390);
  // 読む面（FullView の本文）も横にはみ出さない。式を長押しの部品で包んだら、式の幅で本文の段が 522px に広がった（2026-12-07。ページ全体の幅だけ見ていて見逃した）
  expect(await ch.evaluate((e) => e.parentElement!.scrollWidth - e.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  // 表は原稿の列の数のまま（本文の語をつないでも、語の中の | で列が増えない。stats2-course の issue 723）
  for (const t of await ch.locator("table").all()) {
    const head = await t.locator("thead th").count();
    for (const n of await t.locator("tbody tr").evaluateAll((rs) => rs.map((r) => r.children.length)))
      expect(n).toBe(head);
    expect(head).toBeLessThanOrEqual(3); // スマホ前提：表は3列まで
  }
  // 中央値の節へ進み、ラボ（任意）を開いて閉じる
  const s4 = ch.getByTestId("book-s-median");
  await readTo(s4, "center");
  const lab = s4.getByTestId("book-lab");
  const open = lab.getByRole("button");
  await readTo(open, "center");
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const before = await lab.evaluate((e) => e.getBoundingClientRect().top);
  await open.click();
  await expect(page.frameLocator("iframe").getByTestId("stub-lab")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("iframe")).toHaveCount(0);
  const after = await lab.evaluate((e) => e.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(2);
});

// 確かめる対象：動く図の欄に部品で描ける play があれば「触る」で全画面のページ（知識ネットワークと同じ ScenePage）を開き、HTML のラボを読み込まない。
//   ← で閉じると同じ節の位置に戻る。play のない欄は今までどおり HTML のラボを開く（上のテスト）。stats2-course の issue 792。
// 想定する故障：書き出しの play を読まない（iframe のまま）・ページが面の中で切れる・閉じると上に戻る（画面の原則 3）。
// 検出の確かめ（2026-12-11）：欄がいつも HTML のラボを開く形にすると落ちることを見た。
// 見つけ方：見本の中央値の節の欄に、見本の関係が持つ pmf の play を差し込み（page.route）、開いた後の iframe の数・ページの大きさ・閉じた後の位置を測る。
/** 第8章の最初の動く図の欄に、画面の部品で描ける play（見本の知識ネットワークにある pmf）を入れた教科書（「触る」の道を見る） */
function withPlay(base: unknown) {
  const book = structuredClone(base) as { chapters: { id: string }[] };
  const net = JSON.parse(readFileSync(new URL("../../public/sample/stats2.json", import.meta.url), "utf8"));
  const play = (function find(o: unknown): unknown {
    if (Array.isArray(o))
      for (const v of o) {
        const r = find(v);
        if (r) return r;
      }
    else if (o && typeof o === "object") {
      const p = (o as { play?: { mode?: string } }).play;
      if (p?.mode === "pmf") return p;
      for (const v of Object.values(o)) {
        const r = find(v);
        if (r) return r;
      }
    }
    return undefined;
  })(net);
  expect(play).toBeTruthy();
  let put = 0;
  (function walk(o: unknown) {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      const b = o as { t?: string; play?: unknown };
      if (b.t === "lab" && !put) {
        b.play = play;
        put++;
      }
      Object.values(o).forEach(walk);
    }
  })(book.chapters.find((c) => c.id === "CH-08"));
  expect(put).toBe(1);
  return book;
}

// 確かめる対象：章を開いたとき、本文の図が、送って近づく前から全部読み込まれている（画面の上で、図の画像が届いているか）。
// 想定する故障：図を lazy で読む形に戻す。送るまで白い枠のまま見え、届いた所で図が出る（触っていない間に画面が変わる。画面の原則 1）。
//   Safari の「PDF で保存」には図が1枚も写らない（stats2-course の issue 901。2026-12-17 の iPhone の録画で見つけた）。
// 見つけ方：390px で第8章を開き、送らずに、章の中の全部の図の img が届き終わる（complete で naturalWidth > 0）のを待つ。
//   一番下の図は画面のずっと下にあることも確かめる（画面に入っている図だけを見る形にならないように）。
// 既存のテストとの違い：上のテストは、送ったあとに図が見えることを見ている。こちらは、送る前に画面の外の図が届いているかを見る。
// 検出の確かめ（2026-12-17）：BookPage の図に loading="lazy" を戻すと、画面の外の図が届かず、この待ちで落ちることを見た
test("教科書：章を開くと、画面の外の図も送る前から読み込まれている（lazy にしない）", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-toc").getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  const imgs = ch.locator("figure[data-testid^=book-fig-] img");
  expect(await imgs.count()).toBeGreaterThan(1);
  const lastTop = await imgs.last().evaluate((el) => el.getBoundingClientRect().top);
  expect(lastTop).toBeGreaterThan(844 * 2);
  await expect
    .poll(
      () =>
        imgs.evaluateAll(
          (els) => (els as HTMLImageElement[]).filter((e) => !(e.complete && e.naturalWidth > 0)).length,
        ),
      {
        timeout: 5000,
      },
    )
    .toBe(0);
});

test("教科書：動く図の欄は play があれば「触る」で部品のページを開き、閉じると同じ所", async ({ page }) => {
  await serve(page, withPlay(BOOK));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  const lab = page.getByTestId("book-lab").first();
  await readTo(lab, "center");
  const touch = lab.getByTestId("book-lab-touch");
  await expect(touch).toHaveText("触る");
  expect((await touch.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const before = await lab.evaluate((e) => e.getBoundingClientRect().top);
  await touch.click();
  const pg = page.getByTestId("book-scene");
  await expect(pg).toBeVisible();
  const b = (await pg.boundingBox())!;
  expect(b.width).toBeGreaterThanOrEqual(389);
  expect(b.height).toBeGreaterThanOrEqual(843);
  await expect(pg.locator(".pageTitle, [class*=pageTitle]").first()).toContainText("触る");
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.getByTestId("media-back").click();
  await expect(pg).toHaveCount(0);
  const after = await lab.evaluate((e) => e.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(2);
});

// 確かめる対象：節の印つきの URL で開くとその節から読め、前に公開した印（s-4）も章の moved で今の節へ送られる。単元のページから章へ行き来できる。
// 想定する故障：?bs を読まない・節を名前の印に替えて前の URL が切れる（stats2-course の issue 719 の R-01）・単元のページに章への入口がない・章から戻ると単元のページを失う。
test("教科書：節の URL で直接開き、単元 U06 のページから章へ行き、戻ると単元のページ", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-quantile`);
  await expect(page.getByTestId("book-s-quantile")).toBeInViewport();
  await page.goto(`./?${SRC}&b=CH-08&bs=s-4`);
  await expect(page.getByTestId("book-s-median")).toBeInViewport();
  await page.goto(`./?${SRC}&u=stats2:U06`);
  await page.getByTestId("unit-book").click();
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("unit-page")).toBeVisible();
});

// 確かめる対象：離れたあとに章が更新されて節の印が移っても（章の moved）、読み込み直すと移った先の節の読んでいた所へ戻る（stats2-course の issue 868 の S2-06）。
// 想定する故障：URL の節は moved を通すが、覚えた節は通さないので、読み込み直すと節が見つからず章の頭のまま。
// 見つけ方：8.3 を読んで位置を残し、読み込み直す前に s-median の印を s-med2 に替え moved に s-median: s-med2 を書いた教科書を返す。
// 既存との違い：上の「節の URL で直接開き…」は URL の印の moved。ここは覚えた位置の印の moved。
// 検出の確かめ（2026-12-14）：覚えた節に moved を通さない形に戻すと、s-med2 が画面に入らずに落ちることを見た
test("教科書：読み込み直す前に節の印が移っても、移った先の節へ戻る（覚えた節も moved を通す）", async ({ page }) => {
  const moved = JSON.parse(JSON.stringify(BOOK));
  const ch = moved.chapters.find((c: { id: string }) => c.id === "CH-08");
  ch.sections.find((x: { id: string }) => x.id === "s-median").id = "s-med2";
  ch.moved = { ...(ch.moved ?? {}), "s-median": "s-med2" };
  let served = BOOK;
  await serve(page);
  await page.unroute("**/stats2-labs/book/stats2.json");
  await page.route("**/stats2-labs/book/stats2.json", (rt) => rt.fulfill({ json: served }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  await expect(page.getByTestId("book-s-median")).toBeInViewport();
  await readTo(page.getByTestId("book-s-median"), "start");
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => Object.values(sessionStorage).join(""))).toContain("s-median");
  served = moved;
  await page.reload();
  await expect(page.getByTestId("book-s-med2")).toBeInViewport();
});

// 確かめる対象：上の帯に今読んでいる節が出て、スクロールでついてくる。受け身のスクロールでは履歴を積まない（stats2-course の issue 721 の QD-02）。
// 想定する故障：帯が章名のままで今の節を見失う・スクロールのたびに URL や履歴を書く・最後の節まで来ても最後の節にならない。
// 見つけ方：390px で節を順に送り、帯の文字と history.length を見る。検出の確かめ（2026-12-05）：節を決める線の比べを逆にすると、帯の節がずれて落ちた
// 読む人の送りは指で起こす（指で動かした印の touchmove を先に出す）。印のない大きな送りは、画面が「触っていないのに飛んだ」として戻す（book-resize.spec の3つ目）
test("教科書：上の帯に今の節が出てスクロールについてくる。受け身のスクロールで履歴を積まない", async ({ page }) => {
  await serve(page, withStatus({ "CH-08": "draft" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08`);
  const head = page.getByTestId("book-head");
  await expect(head).toContainText("第8章 代表値");
  await expect(head).toContainText("見本"); // 下書きの章は見本と分かる（T-03）
  const len = await page.evaluate(() => history.length);
  const url = page.url();
  for (const [id, no] of [
    ["s-mean", "8.2"],
    ["s-median", "8.3"],
    ["s-loss", "8.8"],
  ] as const) {
    await page
      .getByTestId(`book-${id}`)
      .evaluate((e) => (window.dispatchEvent(new Event("touchmove")), e.scrollIntoView({ block: "start" })));
    await expect(page.getByTestId("book-head-sec")).toContainText(no);
  }
  await page
    .getByTestId("book-s-mean")
    .evaluate((e) => (window.dispatchEvent(new Event("touchmove")), e.scrollIntoView({ block: "start" }))); // 上へ戻っても
  await expect(page.getByTestId("book-head-sec")).toContainText("8.2");
  await page
    .getByTestId("book-chapter-CH-08")
    .evaluate(
      (e) => (
        window.dispatchEvent(new Event("touchmove")),
        e.parentElement!.scrollTo(0, e.parentElement!.scrollHeight)
      ),
    );
  await expect(page.getByTestId("book-head-sec")).toContainText("8.11"); // 最後まで送れば最後の節
  expect(await page.evaluate(() => history.length)).toBe(len);
  expect(page.url()).toBe(url);
  // 目次から開いて最後の節まで読み、← で目次へ戻って開き直すと、頭から読むので帯に前の節を残さない（録画 2026-12-06）
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  await page
    .getByTestId("book-chapter-CH-08")
    .evaluate(
      (e) => (
        window.dispatchEvent(new Event("touchmove")),
        e.parentElement!.scrollTo(0, e.parentElement!.scrollHeight)
      ),
    );
  await expect(page.getByTestId("book-head-sec")).toContainText("8.11");
  await page.getByTestId("fullview").getByRole("button").first().click();
  await page.getByTestId("book-ch-CH-08").click();
  await expect(page.getByTestId("book-goal")).toBeInViewport();
  await expect(page.getByTestId("book-head")).not.toContainText("8.11");
});

// 確かめる対象：章の終わりの概念へ寄り道して ← で戻ると、離れた所から読める（QD-03）。
// 想定する故障：戻ると章の頭（または URL の古い節）に戻り、読んでいた所を探し直す。
test("教科書：概念へ寄り道して戻ると、離れたときの所に戻る", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-summary`);
  const chips = page.getByTestId("book-concepts");
  await readTo(chips, "center");
  const before = await chips.evaluate((e) => e.getBoundingClientRect().top);
  await chips.getByRole("button").first().click();
  await expect(page.getByTestId("book-chapter-CH-08")).toHaveCount(0);
  await page.goBack();
  await expect(chips).toBeVisible();
  const after = await chips.evaluate((e) => e.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(4);
  // 戻ったあとも読む面が指で動き、後ろのページは送られていない（iOS で「戻ると画面が固まる」。issue 721。
  // 前は節へ送るのに scrollIntoView を使い、読む面の先祖とページ全体まで送っていた）
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const body = page.getByTestId("book-chapter-CH-08");
  const top0 = await body.evaluate((e) => e.parentElement!.scrollTop);
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, -300);
  await expect.poll(() => body.evaluate((e) => e.parentElement!.scrollTop)).toBeLessThan(top0 - 100);
});

// 確かめる対象：章から離れて戻る道（概念のカードへの寄り道・別の章へ移る・別の章からさらに寄り道・目次から同じ章を開き直す）の
//   どれでも、開いていた答えは開いたまま、開いていない答えは閉じたまま、読んでいた所に戻る（画面の原則 3）。戻る道を1つの共通の
//   確かめで見る（G7 の審査の試験案 CH01-return.spec.ts を元にした：答えの開閉を全部で照らす・開く組を2つ・字の読み込みを待つ・
//   離れた所の印が画面の中で4px 未満）。
// 想定する故障：残した位置を1つの欄で持ち、別の章を開いた時点で消す・別の章の位置で上書きする（stats2-course の issue 817 の
//   G7-01：第1章から第5章へ移って戻ると、開いていた答えと読む位置が消えた）。章を作り直さず、前の章の開いた答えが次の章の同じ順番の
//   答えに持ち越される。同じ章を目次から開き直すと、前の項目の位置を消す・前の項目の位置を新しい項目に持ち込む。開閉を残さない（issue 839 の3）。
// 見つけ方：第8章の 8.11 で答えを開き、離れる所の印を真ん中に出してから離れ、ブラウザで戻る。見本に第9章の原稿がないので、
//   第8章の節を写して書いた章にする（読み込みの書き換え）。移った先の章・開き直した章では答えが1つも開いていないことも見る。
// 既存との違い：「概念へ寄り道して戻ると」は開閉のない所で、戻ったあとの面の動き（iOS）を見る。ここは戻る道を並べて開閉と位置を見る。
// 検出の確かめ（2026-12-13）：戻ったときに開き直す処理を外すと7つ全部で落ち、章の作り直し（key）を外すと「別の章へ移る」
//   「別の章から寄り道」の4つで落ち、残した位置を章ごとの欄にすると「目次から開き直す」で落ち、1つの欄で別の章を開いた時点で消す
//   元の形（G7-01）にすると「別の章から寄り道」の2つと「目次から開き直す」で落ちることを見た。どの壊し方も、どれかの道で落ちる
// issue 850 で、練習・ひと目・図の拡大・HTML のラボ・進んでから戻る・読み込み直すの道を足した。検出の確かめ（2026-12-13）：pagehide と
//   visibilitychange で残す処理を外すと「読み込み直す」の2つで落ちることを見た
const WITH_CH9 = (() => {
  const b = JSON.parse(JSON.stringify(BOOK));
  const c8 = b.chapters.find((c: { id: string }) => c.id === "CH-08");
  const c9 = b.chapters.find((c: { id: string }) => c.id === "CH-09");
  Object.assign(c9, {
    status: "draft",
    goal: c8.goal,
    teaches: c8.teaches,
    sections: JSON.parse(JSON.stringify(c8.sections)),
  });
  return b;
})();
/** その章で開いている答え（details）が1つもない（前の章・前の項目の開閉を持ち越さない） */
const noneOpen = async (p: Page, id: string) =>
  expect(
    await p
      .getByTestId(`book-chapter-${id}`)
      .locator("details")
      .evaluateAll((ds) => ds.filter((d) => (d as HTMLDetailsElement).open).length),
    `${id} で開いている答え`,
  ).toBe(0);
/** 第8章 8.11 で答え（ids の順番）を開き、印を真ん中に出して、離れる前の様子を返す。back() で戻ったあとを照らす */
async function leaveAndBack(
  page: Page,
  ids: number[],
  mark: Locator,
  go: () => Promise<void>,
  back: () => Promise<void>,
  opt: { close?: number[]; reload?: boolean; fromToc?: boolean } = {},
) {
  if (opt.fromToc) {
    // 目次から開いた章（アプリの中の履歴の項目。ブラウザの戻る・章の ← で目次へ出られる）
    await page.goto(`./?${SRC}`);
    await page.getByTestId("route-book").click();
    await page.getByTestId("book-ch-CH-08").click();
  } else await page.goto(`./?${SRC}&b=CH-08&bs=s-review`);
  const answers = page.getByTestId("book-chapter-CH-08").getByTestId("book-s-review").locator("details");
  const read = () => answers.evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open));
  await expect(answers).toHaveCount(11);
  await page.evaluate(() => document.fonts.ready);
  for (const i of ids) await answers.nth(i).locator("summary").click();
  for (const i of opt.close ?? []) await answers.nth(i).locator("summary").click(); // 開いてから閉じた答えは、閉じたまま戻る
  const wanted = [...Array(11)].map((_, i) => ids.includes(i) && !(opt.close ?? []).includes(i));
  await expect.poll(read).toEqual(wanted);
  await readTo(mark, "center");
  await expect(mark).toBeInViewport();
  const y = () => mark.evaluate((e) => e.getBoundingClientRect().top);
  const before = await y();
  if (opt.reload) {
    // 状態の出どころ：読み込み直して、画面が開き直した答えと位置（利用者は何も触らずに次の道で離れる。G7R2-01）
    await page.reload();
    await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
    await expect.poll(read).toEqual(wanted);
    await expect.poll(async () => Math.abs((await y()) - before)).toBeLessThan(4);
  }
  await go();
  await back();
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  await expect.poll(read).toEqual(wanted); // 開いた答えは開いたまま、開いていない答え（1つ目・2つ目など）は閉じたまま
  await expect(mark).toBeInViewport();
  await expect.poll(async () => Math.abs((await y()) - before)).toBeLessThan(4);
  // 印のない残り（「章|」）を残さない（あとで同じ章を開いた別の項目が拾う。G7R2 の2件目の候補2）
  await expect
    .poll(() => page.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem("kn:book-pos") ?? "{}"))))
    .not.toContain("CH-08|");
}
/** 移った先・開き直した章は、章の頭から（前の章の送り量を持ち越さない。G7R2-03） */
const atTop = async (p: Page, id: string) =>
  expect
    .poll(
      () => p.getByTestId(`book-chapter-${id}`).evaluate((e) => e.parentElement!.scrollTop),
      `${id} の読む面の送り量`,
    )
    .toBe(0);
const ch8 = (p: Page) => p.getByTestId("book-chapter-CH-08");
const ROUTES: {
  name: string;
  mark: (p: Page) => Locator;
  go: (p: Page) => Promise<void>;
  backs: number;
  back?: (p: Page) => Promise<void>;
  book?: unknown;
  from?: "toc";
}[] = [
  {
    name: "概念のカードへ寄り道",
    mark: (p) => ch8(p).getByTestId("book-concepts"),
    go: async (p) => {
      await ch8(p).getByTestId("book-concepts").getByRole("button").first().click();
      await expect(ch8(p)).toHaveCount(0);
    },
    backs: 1,
  },
  {
    name: "別の章へ移る",
    mark: (p) => ch8(p).getByTestId("ref-CH-09").first(),
    go: async (p) => {
      await ch8(p).getByTestId("ref-CH-09").first().click();
      await expect(p.getByTestId("book-chapter-CH-09")).toBeVisible();
      await noneOpen(p, "CH-09");
      await atTop(p, "CH-09");
    },
    backs: 1,
  },
  {
    name: "別の章からさらに寄り道",
    mark: (p) => ch8(p).getByTestId("ref-CH-09").first(),
    go: async (p) => {
      await ch8(p).getByTestId("ref-CH-09").first().click();
      const c9 = p.getByTestId("book-chapter-CH-09");
      await expect(c9).toBeVisible();
      await noneOpen(p, "CH-09");
      await atTop(p, "CH-09");
      await readTo(c9.getByTestId("book-concepts"), "center");
      await c9.getByTestId("book-concepts").getByRole("button").first().click();
      await expect(c9).toHaveCount(0);
    },
    backs: 2,
  },
  // ここから下は issue 850 の 5（照らし表の I の空き：一覧に入っていなかった移り方）
  {
    name: "練習（単元のページ）へ行って戻る",
    mark: (p) => ch8(p).getByTestId("book-practice"),
    go: async (p) => {
      await ch8(p).getByTestId("book-practice").click();
      await expect(p.getByTestId("unit-page")).toBeVisible();
    },
    backs: 1,
  },
  {
    name: "語のひと目を開いて戻る",
    mark: (p) => ch8(p).getByTestId("book-s-quantile").getByTestId("term-stats2:TERM-quartile").first(),
    go: async (p) => {
      await ch8(p).getByTestId("book-s-quantile").getByTestId("term-stats2:TERM-quartile").first().click();
      await expect(p.getByTestId("glance")).toBeVisible();
    },
    backs: 1,
  },
  {
    name: "語のひと目から「開く」で概念のページへ行って戻る",
    mark: (p) => ch8(p).getByTestId("book-s-quantile").getByTestId("term-stats2:TERM-quartile").first(),
    go: async (p) => {
      await ch8(p).getByTestId("book-s-quantile").getByTestId("term-stats2:TERM-quartile").first().click();
      await p.getByTestId("glance").getByTestId("glance-open").click();
      await expect(ch8(p)).toHaveCount(0);
    },
    backs: 1,
  },
  {
    name: "ブラウザの戻るで目次へ出て、進む",
    from: "toc",
    mark: (p) => ch8(p).getByTestId("book-s-review").locator("h2"),
    go: async (p) => {
      await p.goBack();
      await expect(p.getByTestId("book-toc")).toBeVisible();
    },
    backs: 0,
    back: async (p) => {
      await p.goForward();
    },
  },
  {
    name: "章の ← で目次へ出て、進む",
    from: "toc",
    mark: (p) => ch8(p).getByTestId("book-s-review").locator("h2"),
    go: async (p) => {
      await p.getByTestId("fullview").getByRole("button").first().click();
      await expect(p.getByTestId("book-toc")).toBeVisible();
    },
    backs: 0,
    back: async (p) => {
      await p.goForward();
    },
  },
  {
    name: "図を大きくして戻る",
    mark: (p) => ch8(p).getByTestId("book-fig-FIG-U06-concept").getByRole("button"),
    go: async (p) => {
      await ch8(p).getByTestId("book-fig-FIG-U06-concept").getByRole("button").click();
      await expect(p.getByRole("dialog")).toHaveCount(2);
    },
    backs: 1,
  },
  {
    name: "HTML のラボを開いて戻る",
    mark: (p) => ch8(p).getByTestId("book-s-median").getByTestId("book-lab"),
    go: async (p) => {
      await ch8(p).getByTestId("book-s-median").getByTestId("book-lab").getByRole("button").first().click();
      await expect(p.locator("iframe")).toHaveCount(1);
    },
    backs: 1,
  },
  {
    name: "動く図の「触る」を開いてブラウザで戻る",
    book: withPlay(WITH_CH9),
    mark: (p) => ch8(p).getByTestId("book-lab-touch").first(),
    go: async (p) => {
      await ch8(p).getByTestId("book-lab-touch").first().click();
      await expect(p.getByTestId("book-scene")).toBeVisible();
    },
    backs: 1,
  },
  // 同じ章の中の節の移動（目次・次の節）は履歴を積まない（目次の試験が history.length で見る）ので、同じ章の戻る・進むの道はない。
  // 進むは、寄り道の先へ進み直してから戻る道で見る
  {
    name: "概念のカードへ寄り道し、戻る・進む・戻る",
    mark: (p) => ch8(p).getByTestId("book-concepts"),
    go: async (p) => {
      await ch8(p).getByTestId("book-concepts").getByRole("button").first().click();
      await expect(ch8(p)).toHaveCount(0);
    },
    backs: 0,
    back: async (p) => {
      await p.goBack();
      await expect(ch8(p)).toBeVisible();
      await p.goForward();
      await expect(ch8(p)).toHaveCount(0);
      await p.goBack();
    },
  },
  {
    name: "読み込み直す（裏に回したタブを Safari が読み込み直すのと同じ）",
    mark: (p) => ch8(p).getByTestId("book-s-review").locator("h2"),
    go: async (p) => {
      await p.reload();
    },
    backs: 0,
  },
];
// 掛け合わせ（stats2-course の issue 817 の G7R2。渡辺さん 2026-12-15）：状態の出どころ（新しく開いた／読み込み直した）×
// 離れ方（上の ROUTES の全部）× 開閉（2つ開く／2つ開いて1つ閉じる）。たまたま見つかった道を足すのでなく、組を全部当てる。
// 検出の確かめ（2026-12-15。chromium）：開き直した答えを、離れるときに残す一覧に入れる直し（G7R2-01）を外すと、「読み込み直した」×
//   「ひと目の『開く』」「戻るで目次→進む」「章の ← →進む」の6つ（審査で見つかった3つの道 × 開閉2つ）だけが落ちる。移った先を章の頭に
//   する直し（G7R2-03）を外すと「別の章へ移る」「別の章からさらに寄り道」の8つが落ちる。印なしの残りを印つきに移す直しを外すと
//   「新しく開いた」の4つが落ちる（印なしの残りの確かめ）
const STARTS = [
  { name: "新しく開いた", reload: false },
  { name: "読み込み直した", reload: true },
];
const OPENS = [
  { name: "問3と問4", ids: [2, 3], close: [] as number[] },
  { name: "問3と問4を開いて問3を閉じた", ids: [2, 3], close: [2] },
];
for (const r of ROUTES)
  for (const st of STARTS)
    for (const o of OPENS)
      test(`教科書：答えを開いたまま離れて戻ると、開いたままで読んでいた所に戻る（${st.name}・${r.name}・${o.name}）`, async ({
        page,
      }) => {
        await serve(page, r.book ?? WITH_CH9);
        await page.setViewportSize({ width: 390, height: 844 });
        await leaveAndBack(
          page,
          o.ids,
          r.mark(page),
          () => r.go(page),
          async () => {
            for (let i = 0; i < r.backs; i++) await page.goBack();
            if (r.back) await r.back(page);
          },
          { close: o.close, reload: st.reload, fromToc: r.from === "toc" },
        );
      });

// 確かめる対象：開いた直後（履歴の項目に印を付ける前）に別の章へ移っても、その項目の印で残し、戻ると開いた答えが残る（G7R2 の2件目の候補1）。
// 想定する故障：印を付ける前に離れると印なし（「章|」）で残り、あとで同じ章を開いた別の項目がその開閉・位置を拾う。
// 見つけ方：時計を止めて（印を付ける setTimeout を走らせずに）節の URL で章を開き、答えを開いて第9章へ移る。離れた時点で印なしの残りがなく、
//   時計を進めて戻ると答えが残る。
// 既存との違い：上の掛け合わせは、開いてから人が操作する（印はもう付いている）
// 検出の確かめ（2026-12-15）：離れるときに印を付ける処理（leave の ownKey）を外すと、離れた時点の印なしの残りの確かめで落ちることを見た
test("教科書：章を開いた直後（印を付ける前）に別の章へ移っても、戻ると答えが残り、印なしの残りがない", async ({
  page,
}) => {
  await serve(page, WITH_CH9);
  await page.setViewportSize({ width: 390, height: 844 });
  // 印を付ける setTimeout を止めておく（時計を止めてから、節の URL で章を開く。節へ送って読んでいる所を覚えるのは時計によらない）
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000)); // install だけでは時間が流れる
  await page.goto(`./?${SRC}&b=CH-08&bs=s-review`);
  await expect(ch8(page)).toBeVisible();
  await ch8(page).getByTestId("book-s-review").locator("details").nth(3).locator("summary").click();
  await ch8(page).getByTestId("ref-CH-09").first().click();
  await expect(page.getByTestId("book-chapter-CH-09")).toBeVisible();
  // 離れた時点で、第8章はこの項目の印で残っている（印なしで残すと、戻る前に同じ章を開いた別の項目が拾える）
  expect(
    await page.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem("kn:book-pos") ?? "{}"))),
  ).not.toContain("CH-08|");
  await page.clock.runFor(1000);
  await expect(page.getByTestId("book-chapter-CH-09")).toBeVisible();
  await page.goBack();

  await expect(ch8(page)).toBeVisible();
  await expect
    .poll(() =>
      ch8(page)
        .getByTestId("book-s-review")
        .locator("details")
        .evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open)),
    )
    .toEqual([...Array(11)].map((_, i) => i === 3));
  const keys = await page.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem("kn:book-pos") ?? "{}")));
  expect(keys).not.toContain("CH-08|");
});
// 目次から同じ章を開き直す：新しく開いた章には前の項目の開閉・位置を持ち込まない。戻ると前の項目は離れたときのまま
// 確かめる対象：開いた答えを、本文の並びの番号でなく答えの印（節・すぐ前の問い・題）で覚える（stats2-course の issue 850 の 3）。
// 想定する故障：章が更新されて、開いた答えより前に折りたたみ（答え・コードの塊）が1つ増えると、読み込み直したときに隣の答えが開く。
// 見つけ方：1回目は見本のまま第8章 8.11 の問3 の答えを開き、読み込み直す前に、8.11 の頭へ折りたたみを1つ足した教科書を返す。
//   読み込み直したあと、問3 の答えだけが開いていて、足した折りたたみと問2・問4 の答えは閉じていることを見る。
// 既存との違い：上の ROUTES の「読み込み直す」は同じ教科書のままで、開閉と位置が残ることを見る。ここは章が変わったときの開閉。
// 検出の確かめ（2026-12-13）：覚える印を本文の並びの番号に戻すと、問3 の答えが開かずに落ちることを見た。開け閉めのときに残す処理
//   （saveLive）を外すと、読み込み直す前の残した記録の確かめで落ちることを見た
test("教科書：章が更新されて前に折りたたみが増えても、読み込み直すと同じ問いの答えが開く", async ({ page }) => {
  const grown = JSON.parse(JSON.stringify(BOOK));
  const rev = grown.chapters
    .find((c: { id: string }) => c.id === "CH-08")
    .sections.find((x: { id: string }) => x.id === "s-review");
  rev.blocks.unshift({ t: "box", kind: "toggle", title: "足した補足", blocks: [{ t: "md", md: "足した。" }] });
  let served = BOOK;
  await serve(page);
  await page.unroute("**/stats2-labs/book/stats2.json");
  await page.route("**/stats2-labs/book/stats2.json", (r) => r.fulfill({ json: served }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-review`);
  const sec = page.getByTestId("book-chapter-CH-08").getByTestId("book-s-review");
  const ans = (q: string) => sec.locator(`[data-testid=book-box-check]:has-text("${q}") + details`);
  await expect(ans("問3（計算）")).toHaveCount(1);
  await ans("問3（計算）").locator(":scope > summary").click();
  await expect(ans("問3（計算）")).toHaveJSProperty("open", true);
  // 離れる知らせ（pagehide）を待たずに、開け閉めのときに残している（iPhone の Safari は裏のタブを知らせなしに捨てて読み込み直す。
  // WebKit の試験で、離れるときだけ残す形では読み込み直しで答えが閉じた）
  await expect.poll(() => page.evaluate(() => Object.values(sessionStorage).join(""))).toContain("問3（計算）");
  served = grown;
  await page.reload();
  await expect(sec.locator("details").first().locator(":scope > summary")).toHaveText("足した補足");
  await expect(ans("問3（計算）")).toHaveJSProperty("open", true);
  for (const q of ["問2（計算）", "問4（説明）"]) await expect(ans(q)).toHaveJSProperty("open", false);
  await expect(sec.locator("details").first()).toHaveJSProperty("open", false);
});

// 確かめる対象：問いに変わらない id があるとき、開いた答えを id で覚える（stats2-course の issue 868 の S2-01）。
// 想定する故障：題（問2（計算））だけで覚えると、問いを前に足して番号を振り直したとき、新しい問2 が前の題を受け継ぎ、
//   読者が開いていない答えが開く（独立審査 2026-12-14 で、第8章 8.11 で起きた）。
// 見つけ方：見本の 8.11 の問いに id を付けた教科書で問2・問3 の答えを開き、読み込み直す前に、前に新しい問い（新しい id・題は問2（計算））を足して
//   元の問いの番号を1つずつ送った教科書を返す。読み込み直したあと、新しい問2 の答えは閉じている。番号が変わった元の問いは題が変わったので
//   閉じる（閉じるのは安全な側）。題も id も同じ問い（問4 の前の位置が動いただけの問い）は開いたまま。
// 既存との違い：上の試験は id のない形で、前に折りたたみが増えたとき。ここは id のある形で番号を振り直したとき。
// 検出の確かめ（2026-12-14）：印から id を外すと、新しい問2 の答えが開いて落ちることを見た
test("教科書：問いを前に足して番号を振り直しても、開いていない新しい問いの答えは開かない（問いの id で覚える）", async ({
  page,
}) => {
  const withIds = JSON.parse(JSON.stringify(BOOK));
  const rev = (b: typeof BOOK) =>
    b.chapters.find((c: { id: string }) => c.id === "CH-08").sections.find((x: { id: string }) => x.id === "s-review");
  let n = 0;
  for (const b of rev(withIds).blocks) if (b.kind === "check") b.id = `q${++n}`;
  const grown = JSON.parse(JSON.stringify(withIds));
  const r = rev(grown);
  for (const b of r.blocks) {
    const m = b.kind === "check" && /^問(\d+)(.*)$/.exec(b.title);
    if (m && Number(m[1]) >= 2 && Number(m[1]) <= 3) b.title = `問${Number(m[1]) + 1}${m[2]}`;
  }
  const at = r.blocks.findIndex((b: { kind?: string; id?: string }) => b.kind === "check" && b.id === "q2");
  r.blocks.splice(
    at,
    0,
    { t: "box", kind: "check", id: "q99", title: "問2（計算）", blocks: [{ t: "md", md: "新しく足した問い。" }] },
    { t: "box", kind: "toggle", title: "答え", blocks: [{ t: "md", md: "新しい問いの答え。" }] },
  );
  let served = withIds;
  await serve(page);
  await page.unroute("**/stats2-labs/book/stats2.json");
  await page.route("**/stats2-labs/book/stats2.json", (rt) => rt.fulfill({ json: served }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-review`);
  const sec = page.getByTestId("book-chapter-CH-08").getByTestId("book-s-review");
  const ans = (qid: string) => sec.locator(`[data-qid="${qid}"] + details`);
  for (const q of ["q2", "q4"]) {
    await ans(q).locator(":scope > summary").click();
    await expect(ans(q)).toHaveJSProperty("open", true);
  }
  await expect.poll(() => page.evaluate(() => Object.values(sessionStorage).join(""))).toContain("問4（説明）");
  served = grown;
  await page.reload();
  await expect(ans("q99")).toHaveCount(1);
  await expect(ans("q99")).toHaveJSProperty("open", false); // 開いていない新しい問いは開かない
  await expect(ans("q2")).toHaveJSProperty("open", false); // 題が変わった（問2→問3）ので閉じる
  await expect(ans("q4")).toHaveJSProperty("open", true); // 題も id も同じ
});

test("教科書：答えを開いたまま離れて戻ると、開いたままで読んでいた所に戻る（目次から同じ章を開き直す）", async ({
  page,
}) => {
  await serve(page, WITH_CH9);
  await page.setViewportSize({ width: 390, height: 844 });
  let first = "";
  await leaveAndBack(
    page,
    [2, 3],
    ch8(page).getByTestId("ref-CH-09").first(),
    async () => {
      first = await page.evaluate(() => (history.state as { k?: string } | null)?.k ?? "");
      expect(first).not.toBe("");
      await ch8(page).getByTestId("ref-CH-09").first().click();
      await expect(page.getByTestId("book-chapter-CH-09")).toBeVisible();
      await page.getByTestId("book-toc-open").click();
      await page.getByTestId("book-toc-panel").getByTestId("book-toc-chapters").click();
      await page.getByTestId("book-toc").getByTestId("book-ch-CH-08").click();
      await expect(ch8(page)).toBeVisible();
      await noneOpen(page, "CH-08"); // 前の項目の開閉を持ち込まない
      await atTop(page, "CH-08"); // 前の項目の位置も持ち込まない（目次から開くと章の頭）
    },
    async () => {
      // 前の項目（最初に開いた第8章）まで戻る
      for (let i = 0; i < 5; i++) {
        await page.goBack();
        if ((await page.evaluate(() => (history.state as { k?: string } | null)?.k)) === first) break;
      }
      expect(await page.evaluate(() => (history.state as { k?: string } | null)?.k)).toBe(first);
    },
  );
});

// 確かめる対象：章の ← で目次へ、目次の ← で路線図へ戻り、もう一度「教科書で読む」で開ける。どの段でも画面が押せる。
// 想定する故障：← の閉じる動きのあとも同じ面が残る（章 → 目次）と、透明になった面が画面を覆って何も押せない
//   （iPhone で「戻ると画面が固まります」。stats2-course の issue 721。渡辺さん 2026-12-05）。
// 見つけ方：各段で次の物を押す（覆われていれば押せずに落ちる）。章の ← の直後に面が消えかけていないか。検出の確かめ（2026-12-05）：FullView で閉じる形を戻さないと、目次の章を押せずに落ちた
test("教科書：章の ← で目次、目次の ← で路線図。もう一度開ける（透明の面が残らない）", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  const back = page.getByTestId("fullview").getByRole("button").first();
  await expect(page.getByTestId("fullview")).toHaveCSS("opacity", "1"); // 開く動きが済んでから
  await back.click();
  // 章の ← は面を閉じずに目次へ（閉じる動きで後ろの路線図が一瞬見えない。原則 11）
  expect(await page.getByTestId("fullview").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  await page.getByTestId("book-ch-CH-08").click({ timeout: 3000 });
  await back.click();
  await page.getByTestId("book-ch-CH-08").click({ timeout: 3000 }); // 目次からもう一度
  await back.click();
  await back.click();
  await expect(page.getByTestId("fullview")).toHaveCount(0);
  await page.getByTestId("route-book").click({ timeout: 3000 });
  await expect(page.getByTestId("book-toc")).toBeVisible();
});

// 確かめる対象：章の上に開いたもの（練習＝単元のページ・ラボ・図の拡大）は、画面の ← でもブラウザの戻るでも、それだけを閉じて章の読んでいた所へ戻る。
//   戻ったあとのブラウザの戻る1回で目次へ（履歴に章が余分に残らない）。
// 想定する故障：練習を閉じるときに章を履歴に積み直し、ブラウザの戻るが1回空振りする（2026-12-05、公開版の Chrome で再現。issue 721）・
//   ラボや図の拡大を開いたままブラウザの戻るで章ごと閉じる。
// 見つけ方：390px で、それぞれ開いて閉じ、次の戻る1回で目次になるか・読んでいた所が 4px 以内か。
// 検出の確かめ（2026-12-05）：単元のページを閉じる形を前の（置き換えて閉じる）に戻すと、練習から戻った所が読んでいた所からずれて落ちた
test("教科書：練習・ラボ・図の拡大は、← でもブラウザの戻るでも、それだけを閉じる。次の戻る1回で目次", async ({
  page,
}) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  const back = page.getByTestId("fullview").getByRole("button").first();
  // 練習：画面の ← で閉じる
  const practice = page.getByTestId("book-practice");
  await readTo(practice, "center");
  const top = await practice.evaluate((e) => e.getBoundingClientRect().top);
  await practice.click();
  await expect(page.getByTestId("unit-page")).toBeVisible();
  await back.click();
  await expect(practice).toBeVisible();
  // 戻ったときは開く動きを出さない（後ろの路線図が透けて開き直したように見えない。録画 2026-12-06）
  expect(await page.getByTestId("fullview").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect(Math.abs((await practice.evaluate((e) => e.getBoundingClientRect().top)) - top)).toBeLessThan(4);
  // 練習：ブラウザの戻るで閉じる
  await practice.click();
  await expect(page.getByTestId("unit-page")).toBeVisible();
  await page.goBack();
  await expect(practice).toBeVisible();
  // ラボ：ブラウザの戻るでラボだけを閉じ、章は同じ所
  const lab = ch.getByTestId("book-s-median").getByTestId("book-lab");
  await readTo(lab, "center");
  const labTop = await lab.evaluate((e) => e.getBoundingClientRect().top);
  await lab.getByRole("button").click();
  await expect(page.locator("iframe")).toHaveCount(1);
  await page.goBack();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(ch).toBeVisible();
  expect(Math.abs((await lab.evaluate((e) => e.getBoundingClientRect().top)) - labTop)).toBeLessThan(4);
  // ラボ：画面の ← で閉じても、履歴に残らない
  await lab.getByRole("button").click();
  await expect(page.locator("iframe")).toHaveCount(1);
  await page.getByTestId("fullview").last().getByRole("button").first().click();
  await expect(page.locator("iframe")).toHaveCount(0);
  // 図の拡大：ブラウザの戻るで拡大だけを閉じる
  const fig = ch.getByTestId("book-fig-FIG-U06-concept").getByRole("button");
  await readTo(fig, "center");
  await fig.click();
  await expect(page.getByRole("dialog")).toHaveCount(2); // 教科書の面と拡大
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(ch).toBeVisible();
  // 次の戻る1回で目次
  await page.goBack();
  await expect(page.getByTestId("book-toc")).toBeVisible();
});

// 確かめる対象：節の目次（横から開く試作。QD-04 の UX-T06・07・11・12）。読んでいる所から開き、選ばずに閉じると本文はそのまま、選べばその節へ。
// 想定する故障：閉じると本文が描き直されて位置を失う・目次を送ると後ろの本文も動く・閉じても履歴に目次が残る（戻るが空振り）・
//   ブラウザの戻るで章ごと閉じる・320px で目次が読めない・閉じたあとに焦点が迷子になる。
// 見つけ方：本文の要素に印を付けて描き直しを見る。scrollTop・history.length・焦点・320px の幅と押す所の高さ。
test("教科書：節の目次は読んでいる所から開き、選ばずに閉じると本文はそのまま、選べばその節へ", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  await readTo(ch.getByTestId("book-s-loss"), "start");
  await readTo(ch.getByTestId("book-s-loss"), "center"); // 8.8 の途中
  await expect(page.getByTestId("book-head-sec")).toContainText("8.8");
  await ch.evaluate((e) => ((e as HTMLElement & { mark?: number }).mark = 1)); // 描き直されたら消える印
  const scroll = () => ch.evaluate((e) => e.parentElement!.scrollTop);
  // 字体（KaTeX）が届いて式の高さが変わり終えてから測る（届く前に測ると、CI で 151px ずれて落ちた。2026-12-06）
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  const y0 = await scroll();
  const len = await page.evaluate(() => history.length);
  const open = page.getByTestId("book-toc-open");
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const panel = page.getByTestId("book-toc-panel");
  // 選ばずに閉じる：×・Esc・ブラウザの戻る
  for (const how of ["x", "esc", "back"] as const) {
    await open.click();
    await expect(panel.getByTestId("book-toc-s-loss")).toHaveAttribute("aria-current", "true"); // 今の節から
    await expect(panel.getByTestId("book-toc-s-loss")).toBeFocused();
    if (how === "x") await panel.getByRole("button", { name: "目次を閉じる" }).last().click();
    if (how === "esc") await page.keyboard.press("Escape");
    if (how === "back") await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(ch).toBeVisible(); // 戻るで章ごと閉じない
    expect(Math.abs((await scroll()) - y0)).toBeLessThan(2);
    await expect(open).toBeFocused();
  }
  expect(await ch.evaluate((e) => (e as HTMLElement & { mark?: number }).mark)).toBe(1);
  expect(await page.evaluate(() => history.length)).toBe(len + 1); // 目次の層は1つ積んで戻した分だけ（増え続けない）
  // 目次を送っても後ろの本文は動かない。節を選べばその節へ（明示の移動なので URL に節）
  await open.click();
  await panel
    .locator("nav > div")
    .last()
    .evaluate((e) => e.scrollBy(0, 400));
  expect(Math.abs((await scroll()) - y0)).toBeLessThan(2);
  await panel.getByTestId("book-toc-s-median").click();
  await expect(panel).toHaveCount(0);
  await expect(ch.getByTestId("book-s-median")).toBeInViewport();
  await expect(page.getByTestId("book-head-sec")).toContainText("8.3");
  await expect(page).toHaveURL(/bs=s-median/);
  // 戻る1回で目次の層ではなく章の一覧へ（層が残っていない）
  await page.goBack();
  await expect(page.getByTestId("book-toc")).toBeVisible();
  // 章の一覧へ（目次の中から）
  await page.getByTestId("book-ch-CH-08").click();
  await open.click();
  await panel.getByTestId("book-toc-chapters").click();
  await expect(page.getByTestId("book-toc")).toBeVisible();
  await expect(panel).toHaveCount(0);
  // 320px・動きを減らす設定でも、目次が読めて押せる
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByTestId("book-ch-CH-08").click();
  await open.click();
  const item = panel.getByTestId("book-toc-s-kinds");
  const box = (await item.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // 背景をなぞっても後ろの本文が動かないこと（iPhone の指の送り）は、chromium のホイールでは起こせない（目次を本文の面の中に置いても通った）。
  // 実機で確かめる。ここは左へ払うと閉じることだけを見る
  // 左へ払うと閉じる（指の払い）
  const t0 = { identifier: 1, clientX: 250, clientY: 300 },
    t1 = { identifier: 1, clientX: 120, clientY: 310 };
  await panel.dispatchEvent("touchstart", { touches: [t0], changedTouches: [t0] });
  await panel.dispatchEvent("touchend", { touches: [], changedTouches: [t1] });
  await expect(panel).toHaveCount(0);
  await open.click();
  await page.mouse.click(310, 320); // 本文の残り（背景）を押すと閉じる
  await expect(panel).toHaveCount(0);
});

// 確かめる対象：教科書の初めての案内の1行（stats2-course の包括レビュー ST-07。2026-12-10）。
// 想定する故障：flex の中で見本の語と文が別の列になり、語が細い列に折れて（「波線／の語」）、文が2段に割れる。
// 見つけ方：埋め込みの幅 360 と 390 で、見本の語が1行に収まり、語と続きの文が同じ行から始まるかを測る。
//   既存の本文の語のテストは案内が出ることしか見ていない。
for (const width of [360, 390]) {
  test(`教科書：初めての案内は、見本の語を折らずに1つの文として流れる（幅 ${width}）`, async ({ page }) => {
    await serve(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`./?${SRC}&b=CH-08`);
    const hint = page.getByTestId("peek-hint");
    await expect(hint).toBeVisible();
    const m = await hint.evaluate((p) => {
      const w = p.querySelector("span span") as HTMLElement;
      const rects = w.getClientRects();
      const r = document.createRange();
      r.setStart(w.nextSibling!, 0);
      r.setEnd(w.nextSibling!, 1);
      const next = r.getBoundingClientRect();
      return { lines: rects.length, wordTop: rects[0].top, nextTop: next.top };
    });
    expect(m.lines).toBe(1); // 見本の語が折れない
    expect(Math.abs(m.nextTop - m.wordTop)).toBeLessThan(2); // 続きの文が同じ行から始まる
  });
}

// 確かめる対象：本文の語（stats2-course の issue 723）。長押しでちょっと見る（図・名前・定義1文）、押すとひと目。
//   その語を定める定義の箱の中では結ばない。初めての案内は長押しを一度使うと消える。
// 想定する故障：長押しのあとの指を放した押し上げでひと目も開く（2つ同時に出る）・送る指の動きで長押しになる・
//   カードが本文を覆ったまま消えない・カードが画面の外にはみ出す・定義の箱の中で自分自身に結ぶ。
// 見つけ方：390px で、マウスの押したまま 700ms を長押しとして使い、カード・ひと目の数・位置・案内を見る
test("教科書：本文の語は、長押しでちょっと見る・押すとひと目。定める箱の中では結ばない", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08`);
  await expect(page.getByTestId("peek-hint")).toBeVisible();
  const sec = page.getByTestId("book-s-median");
  await readTo(sec, "start");
  const defBox = sec.locator("section, div").filter({ hasText: "（メディアン）という" }).last();
  await expect(defBox.getByTestId("term-stats2:TERM-median")).toHaveCount(0); // 定める箱の中では自分に結ばない
  const word = sec.getByTestId("term-stats2:TERM-mean").first();
  const b = (await word.boundingBox())!;
  // 長押し：ちょっと見るだけ（ひと目は開かない）
  await page.mouse.move(b.x + 4, b.y + 4);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const peek = page.getByTestId("peek-stats2:TERM-mean");
  await expect(peek).toBeVisible();
  await expect(peek).toContainText("平均");
  await expect(page.getByTestId("glance")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kn:peek-hint"))).toBe("1"); // 一度使えば次から案内を出さない（今はずらさない）
  const pb = (await peek.boundingBox())!;
  expect(pb.x).toBeGreaterThanOrEqual(16);
  expect(pb.x + pb.width).toBeLessThanOrEqual(390 - 16 + 1);
  // 外を押すと消える
  await page.mouse.click(195, 800);
  await expect(peek).toHaveCount(0);
  // 押す：ひと目
  await word.click();
  await expect(page.getByTestId("glance")).toBeVisible();
  await expect(page.getByTestId("glance")).toContainText("平均");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("glance")).toHaveCount(0);
  // 指を動かしながら押さえても長押しにしない（送る操作）
  await page.mouse.move(b.x + 4, b.y + 4);
  await page.mouse.down();
  await page.mouse.move(b.x + 4, b.y + 40, { steps: 4 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByTestId("peek-stats2:TERM-mean")).toHaveCount(0);
});

// 確かめる対象：本文の章の参照（「第7章」。stats2-course の issue 723）。準備中の章は、押すと目次、長押しで「準備中」と今学べる単元。
//   単元へ行って戻ると、読んでいた所に戻る。
// 想定する故障：準備中の章を押すと空の章が開く・長押しで単元の案内が出ない・寄り道から戻ると章の頭に戻る。
test("教科書：本文の章の参照は、押すとその章（準備中は目次）、長押しで今学べる単元", async ({ page }) => {
  await serve(page, withStatus({ "CH-07": "planned" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  const ref = page.getByTestId("ref-CH-07").first();
  await readTo(ref, "center");
  const top = await ref.evaluate((e) => e.getBoundingClientRect().top);
  await ref.hover({ position: { x: 4, y: 4 } }); // 位置が落ち着くのを待ってから押さえる（図の読み込みで本文がずれる）
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const peek = page.getByTestId("peek-CH-07");
  await expect(peek).toContainText("準備中");
  await peek.getByRole("button").first().click(); // 今学べる単元へ
  await expect(page.getByTestId("unit-page")).toBeVisible();
  await page.goBack();
  await expect(ref).toBeVisible();
  expect(Math.abs((await ref.evaluate((e) => e.getBoundingClientRect().top)) - top)).toBeLessThan(4);
  await ref.click(); // 準備中の章は目次へ
  await expect(page.getByTestId("book-toc")).toBeVisible();
});

// 確かめる対象：節の番号まで書いた章の参照（「第7章7.2」。stats2-course の issue 507）。番号まで1つの参照で、押すとその節が帯のすぐ下に出る。
//   戻ると読んでいた所。その番号の節が章にないときは、番号は字のまま、章だけをつなぐ。
// 想定する故障：章の先頭が開く（前の動き。渡辺さん 2026-12-25 の録画）・番号だけ参照の外に残る・ない節の番号を押せる見た目にする。
// 既存との違い：上の章の参照の試験は、章へ行く・準備中・戻るだけを見て、どの節が開いたかは見ていない。
// 検出の確かめ（2026-12-25）：参照から節を渡す所を外すと、節の位置で落ちることを見た。
test("教科書：節の番号まで書いた参照は、押すとその節が開く", async ({ page }) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mode`);
  const ref = page.getByTestId("book-s-mode").getByTestId("ref-CH-07").first();
  await expect(ref).toHaveText("第7章7.2");
  await readTo(ref, "center");
  const top = await ref.evaluate((e) => e.getBoundingClientRect().top);
  await ref.click();
  await expect(page.getByTestId("book-head-sec")).toContainText("7.2");
  const gap = () =>
    page
      .locator("#book-s-freq")
      .evaluate(
        (e) => e.getBoundingClientRect().top - e.closest("article")!.parentElement!.getBoundingClientRect().top,
      );
  await expect.poll(async () => Math.abs((await gap()) - 8)).toBeLessThan(4);
  await page.goBack();
  await expect(ref).toBeVisible();
  await expect
    .poll(async () => Math.abs((await ref.evaluate((e) => e.getBoundingClientRect().top)) - top))
    .toBeLessThan(4);
});

// 確かめる対象：同じ章の中の節の番号だけの参照（「7.7」。教材の build が [[book:CH-07|7.7]] と印を付ける。stats2-course の issue 1042）。
//   押すとその節が帯のすぐ下に出る。戻ると、2つ続けて移ったあとでも、押した所へ1つずつ戻る。
// 想定する故障：URL だけ変わって動かない（離れる所を残してから移るので、同じ章だと「残した所へ戻る」が勝つ。試作で起きた）・
//   URL に前から書いてある節へ移ると何も起きない・2つ目の移りが1つ目の所を上書きし、戻る先がずれる。
// 既存との違い：上の試験は別の章へ移る（章が作り直される）。同じ章の中の移りは目次だけを見ていて、履歴に積む移りはない。
// 検出の確かめ（2026-12-25）：hopping を立てないと、最初の節の位置で落ちることを見た。
test("教科書：同じ章の中の節の番号は、押すとその節へ、戻ると押した所へ", async ({ page }) => {
  const own = structuredClone(BOOK);
  const ch = own.chapters.find((c: { id: string }) => c.id === "CH-07");
  const add = (sec: string, no: string) =>
    ch.sections
      .find((s: { id: string }) => s.id === sec)
      .blocks.push({ t: "md", md: `ここから（[[book:CH-07|${no}]]）を見る。` });
  add("s-choose", "7.7");
  add("s-qual", "7.1"); // 開いたときの URL の節（s-choose）と同じ行き先
  await serve(page, own);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-07&bs=s-choose`);
  const y = (l: import("@playwright/test").Locator) => l.evaluate((e) => e.getBoundingClientRect().top);
  const gap = (id: string) =>
    page
      .locator(`#book-${id}`)
      .evaluate(
        (e) => e.getBoundingClientRect().top - e.closest("article")!.parentElement!.getBoundingClientRect().top,
      );
  const a = page.getByTestId("book-s-choose").getByTestId("ref-CH-07").last();
  const b = page.getByTestId("book-s-qual").getByTestId("ref-CH-07").last();
  await expect(a).toHaveText("7.7");
  await readTo(a, "center");
  const ya = await y(a);
  await a.click();
  await expect.poll(async () => Math.abs((await gap("s-qual")) - 8)).toBeLessThan(4);
  await expect(page.getByTestId("book-head-sec")).toContainText("7.7");
  await readTo(b, "center");
  const yb = await y(b);
  await b.click();
  await expect.poll(async () => Math.abs((await gap("s-choose")) - 8)).toBeLessThan(4);
  await page.goBack();
  await expect.poll(async () => Math.abs((await y(b)) - yb)).toBeLessThan(4);
  await page.goBack();
  await expect.poll(async () => Math.abs((await y(a)) - ya)).toBeLessThan(4);
});
// 確かめる対象：同じ所から同じ章の別の節を続けて開いても、押した節に着く（第8章の参照 → 戻る → 別の節の参照）。戻ると押した所。
// 想定する故障：1回目に着いた所を、押した元の履歴の項目の印で残し、2回目に「戻ってきた」と取り違えて1回目の節へ送る
//   （公開中の画面で、第11章の 7.2 → 戻る → 7.7 が 7.2 に着いた。渡辺さん 2026-12-29 の録画）。
// 既存との違い：上の参照の試験は、どれも1つの章を1回しか開かない
test("教科書：同じ章の別の節の参照を続けて押しても、それぞれ押した節に着く", async ({ page }) => {
  const two = structuredClone(BOOK);
  two.chapters
    .find((c: { id: string }) => c.id === "CH-08")
    .sections.find((s: { id: string }) => s.id === "s-mode")
    .blocks.push(
      { t: "md", md: "[[book:CH-07|第7章]]7.2を見る。" },
      { t: "md", md: "[[book:CH-07|第7章]]7.7を見る。" },
    );
  await serve(page, two);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mode`);
  const refs = page.getByTestId("book-s-mode").getByTestId("ref-CH-07");
  for (const [no, id] of [
    ["7.2", "s-freq"],
    ["7.7", "s-qual"],
    ["7.2", "s-freq"],
  ] as const) {
    const a = refs.filter({ hasText: no }).last();
    await readTo(a, "center");
    const y = () => a.evaluate((e) => e.getBoundingClientRect().top);
    const ya = await y();
    await a.click();
    await expect(page.getByTestId("book-head-sec")).toContainText(no);
    await expect
      .poll(() => page.locator(`#book-${id}`).evaluate((e) => Math.abs(e.getBoundingClientRect().top - 65)))
      .toBeLessThan(12);
    await page.goBack();
    await expect.poll(async () => Math.abs((await y()) - ya)).toBeLessThan(4);
  }
});
// 確かめる対象：同じ章の番号を押したあと、「次：」で元の節へ進んでから戻っても押した所へ。戻る → 進む → 戻るでも、それぞれ読んでいた所へ。
// 想定する故障：2つの履歴の項目の URL が同じ節になり、戻っても画面が動かない（PR 509 の独立の確かめの P2）・2回目の戻るで節の頭に着く（同 P3）。
// 既存との違い：上の試験は、移った先で節を進まずに1回ずつ戻るだけなので、2つの項目の URL がいつも違う
test("教科書：同じ章の番号で移り、次の節へ進んでから戻っても、押した所へ", async ({ page }) => {
  const own = structuredClone(BOOK);
  own.chapters
    .find((c: { id: string }) => c.id === "CH-07")
    .sections.find((s: { id: string }) => s.id === "s-bins")
    .blocks.push({ t: "md", md: "ここから（[[book:CH-07|7.3]]）を見る。" });
  await serve(page, own);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-07&bs=s-bins`);
  const a = page.getByTestId("book-s-bins").getByTestId("ref-CH-07").last();
  await readTo(a, "center");
  const y = () => a.evaluate((e) => e.getBoundingClientRect().top);
  const ya = await y();
  await a.click();
  await expect(page.getByTestId("book-head-sec")).toContainText("7.3");
  await page.getByTestId("book-next-s-hist").click();
  await expect(page.getByTestId("book-head-sec")).toContainText("7.4");
  await expect(page).toHaveURL(/bs=s-bins/);
  const yb = await y();
  expect(Math.abs(yb - ya)).toBeGreaterThan(100);
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect.poll(async () => Math.abs((await y()) - ya)).toBeLessThan(4);
    await page.goForward();
    await expect.poll(async () => Math.abs((await y()) - yb)).toBeLessThan(4);
  }
  await page.goBack();
  await expect.poll(async () => Math.abs((await y()) - ya)).toBeLessThan(4);
});
// 確かめる対象：章の頭（最初の節の見出しが帯まで来る前）で押した参照からも、戻ると押した所へ。別の章の節と、同じ章の節。
// 想定する故障：章の頭では読んでいる所を覚えず、戻ると章の一番上か、移った先の節のままになる（全部の参照を続けて押す確かめで見つかった。2026-12-29）。
// 既存との違い：ほかの戻る試験は、どれも節の見出しを越えて読み進めた所から押す
test("教科書：章の頭で押した参照からも、戻ると押した所へ", async ({ page }) => {
  const top = structuredClone(BOOK);
  top.chapters
    .find((c: { id: string }) => c.id === "CH-08")
    .sections[0].blocks.unshift({ t: "md", md: "[[book:CH-07|第7章]]7.2と[[book:CH-08|8.2]]を見る。" });
  await serve(page, top);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08`);
  const first = page.locator("#book-s-summary");
  const y = () => first.evaluate((e) => e.getBoundingClientRect().top);
  for (const [ref, no] of [
    ["ref-CH-07", "7.2"],
    ["ref-CH-08", "8.2"],
  ] as const) {
    const a = first.getByTestId(ref).first();
    await readTo(a, "center");
    const ya = await y();
    expect(ya).toBeGreaterThan(100); // 見出しはまだ帯の下（章の頭）
    await a.click();
    await expect(page.getByTestId("book-head-sec")).toContainText(no);
    await page.goBack();
    await expect.poll(async () => Math.abs((await y()) - ya)).toBeLessThan(4);
  }
});
// 確かめる対象：節の境目（画面の上端はまだ 7.7、押す参照は 7.8 の頭にある「7.7」）でも、押すと 7.7 の頭へ、戻ると押した所へ。
// 想定する故障：上端の節と行き先が同じなので履歴に積まれず、← で押した所より前へ飛ぶ（全部の参照を押す確かめで見つかった。2026-12-25）。
// 既存との違い：上の試験は、参照を画面の中ほどに置くので、上端の節と参照の節がいつも同じ
test("教科書：節の境目で前の節の番号を押しても、戻ると押した所へ", async ({ page }) => {
  const own = structuredClone(BOOK);
  own.chapters
    .find((c: { id: string }) => c.id === "CH-07")
    .sections.find((s: { id: string }) => s.id === "s-review")
    .blocks.unshift({ t: "md", md: "ここから（[[book:CH-07|7.7]]）を見る。" });
  await serve(page, own);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-07&bs=s-choose`);
  const a = page.getByTestId("book-s-review").getByTestId("ref-CH-07").first();
  await readTo(a, "end");
  await expect(page.getByTestId("book-head-sec")).toContainText("7.7");
  const y = () => a.evaluate((e) => e.getBoundingClientRect().top);
  const ya = await y();
  await a.click();
  await expect.poll(async () => Math.abs((await y()) - ya)).toBeGreaterThan(100);
  await expect(page).toHaveURL(/bs=s-qual/);
  await page.goBack();
  await expect.poll(async () => Math.abs((await y()) - ya)).toBeLessThan(4);
});
test("教科書：参照の節の番号が章にないときは、番号は字のまま、章だけをつなぐ", async ({ page }) => {
  const gone = structuredClone(BOOK);
  for (const s of gone.chapters.find((c: { id: string }) => c.id === "CH-07").sections)
    if (s.no === "7.2") s.no = "7.99";
  await serve(page, gone);
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mode`);
  await expect(page.getByTestId("book-s-mode").getByTestId("ref-CH-07").first()).toHaveText("第7章");
});

// 確かめる対象：式の長押し（stats2-course の issue 724）。「TeX をコピー」は表示に使っている TeX をそのまま写し、
//   「画像で保存」は白い地の PNG を書き出す（パソコンではダウンロード、iPhone では共有の画面）。
// 想定する故障：写した TeX が表示と違う・画像が空・MathJax の読み込みに失敗して保存が押せないまま・式を押しただけでカードが出る。
// 見つけ方：クリップボードの中身・ダウンロードしたファイルの頭（PNG の印）と、白い地に黒い字の画素があるか。
// 検出の確かめ（2026-12-06）：絵の板に式を描かないようにすると（透明の PNG）、黒い字の画素の数で落ちた
test("教科書：式を長押しすると TeX をコピー・画像で保存", async ({ page }) => {
  await stubClipboard(page); // 許可でなく差し替えで写した中身を読む（WebKit でも走る。issue 868 の S2-03）
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mean`);
  const f = page.getByTestId("book-s-mean").getByTestId("formula").first();
  await f.click(); // 押しただけでは出ない
  await expect(page.getByTestId("peek-formula")).toHaveCount(0);
  await f.hover({ position: { x: 20, y: 10 } });
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const peek = page.getByTestId("peek-formula");
  await expect(peek).toBeVisible();
  await peek.getByTestId("formula-copy").click();
  const tex = await page.evaluate(() => navigator.clipboard.readText());
  expect(tex).toContain("\\bar{x}");
  // 文の中の式（$…$）も同じ（渡辺さん 2026-12-07）
  const fi = page.getByTestId("book-s-mean").getByTestId("formula-inline").first();
  await readTo(fi, "center");
  await fi.hover({ position: { x: 4, y: 4 } });
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(peek).toBeVisible();
  await peek.getByTestId("formula-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("\\sum");
  await page.mouse.click(195, 820);
  await expect(peek).toHaveCount(0);
  await readTo(f, "center");
  // もう一度開いて画像で保存
  await f.hover({ position: { x: 20, y: 10 } });
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const save = page.getByTestId("formula-save");
  await expect(save).toBeEnabled({ timeout: 15000 }); // MathJax を読み込んで画像を作り終える
  const [dl] = await Promise.all([page.waitForEvent("download"), save.click()]);
  const buf = await (await dl.createReadStream()).toArray();
  const png = Buffer.concat(buf);
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  // 白い地に黒い字が描かれている（空の画像・透明の画像でない）
  const ink = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    const g = cv.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let dark = 0,
      light = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 200) continue;
      if (d[i]! < 80) dark++;
      else if (d[i]! > 200) light++;
    }
    return { dark, light };
  }, png.toString("base64"));
  expect(ink.dark).toBeGreaterThan(500);
  expect(ink.light).toBeGreaterThan(ink.dark);
});

// 確かめる対象：本文の語のひと目は「いま開いた物」として閉じ、ひと目から詳細へ寄り道して戻ると読んでいた所（レビュー v0.5 の V05-03・V05-04）。
// 想定する故障：ひと目を Esc で閉じると教科書まで閉じる・戻るでひと目と一緒に章も戻る・ひと目から詳細へ行って戻ると章の頭（位置を残す入口を通らない）。
// 見つけ方：語の位置・ひと目と章の有無・次の戻る1回の行き先
test("教科書：本文の語のひと目は、Esc・戻るでひと目だけ閉じる。ひと目から詳細へ行って戻ると読んでいた所", async ({
  page,
}) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  const word = ch.getByTestId("book-s-quantile").getByTestId("term-stats2:TERM-quartile").first();
  await readTo(word, "center");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  const top = await word.evaluate((e) => e.getBoundingClientRect().top);
  const glance = page.getByTestId("glance");
  // Esc：ひと目だけ
  await word.click();
  await expect(glance).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(glance).toHaveCount(0);
  await expect(ch).toBeVisible();
  // ブラウザの戻る：ひと目だけ
  await word.click();
  await expect(glance).toBeVisible();
  await page.goBack();
  await expect(glance).toHaveCount(0);
  await expect(ch).toBeVisible();
  expect(Math.abs((await word.evaluate((e) => e.getBoundingClientRect().top)) - top)).toBeLessThan(4);
  // 重ねて開く：ひと目の上に目次。Esc・戻るで閉じるのは目次だけ、次の1回でひと目（レビュー v0.6：両方が一度に閉じた）
  const panel = page.getByTestId("book-toc-panel");
  await word.click();
  await expect(glance).toBeVisible();
  await page.getByTestId("book-toc-open").click();
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(glance).toBeVisible();
  await page.getByTestId("book-toc-open").click();
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(glance).toBeVisible();
  await page.goBack();
  await expect(glance).toHaveCount(0);
  await expect(ch).toBeVisible();
  // ひと目から詳細へ寄り道して戻る：読んでいた所
  await word.click();
  await page.getByTestId("glance-open").click();
  await expect(ch).toHaveCount(0);
  await page.goBack();
  await expect(ch).toBeVisible();
  await expect(glance).toHaveCount(0);
  expect(Math.abs((await word.evaluate((e) => e.getBoundingClientRect().top)) - top)).toBeLessThan(4);
  // 次の戻る1回で目次（ひと目の項目が残っていない）
  await page.goBack();
  await expect(page.getByTestId("book-toc")).toBeVisible();
});

// 確かめる対象：目次・式の操作の仕上げ（レビュー v0.5 の V05-07・08・09・14 と小さな気配り 1〜3）。
// 想定する故障：単元から入ると「章の一覧へ」で単元へ戻る・開いた目次から Tab で背景の検索へ抜ける・節を選んでも焦点が目次のボタンのまま・
//   式の操作がキーボードで開けない・閉じても焦点が迷子・コピーできないと止まる・保存名がどれも「式.png」。
test("教科書：章の一覧へ・目次の焦点・式のキーボードと保存名・コピーできないときの TeX", async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("拒否")) },
    }); // 写せない端末
  });
  await page.setViewportSize({ width: 390, height: 844 });
  // V05-07：単元 U06 から章へ入り、目次の「章の一覧へ」で章の一覧
  await page.goto(`./?${SRC}&u=stats2:U06`);
  await page.getByTestId("unit-book").click();
  const open = page.getByTestId("book-toc-open");
  await open.click();
  const panel = page.getByTestId("book-toc-panel");
  await panel.getByTestId("book-toc-chapters").click();
  await expect(page.getByTestId("book-toc")).toBeVisible();
  // V05-08：目次を開いている間、Tab は目次の外へ抜けない
  await page.getByTestId("book-ch-CH-08").click();
  await open.click();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    expect(await panel.evaluate((p) => p.contains(document.activeElement))).toBe(true);
  }
  // 小さな気配り 3：節を選ぶと、焦点はその節の見出しへ
  await panel.getByTestId("book-toc-s-mean").click();
  await expect(page.getByTestId("book-s-mean").locator("h2")).toBeFocused();
  // V05-09：式をキーボードで開き、Esc で閉じると式へ焦点が戻る
  const f = page.getByTestId("book-s-mean").getByTestId("formula").first();
  await f.focus();
  await page.keyboard.press("Enter");
  const peek = page.getByTestId("peek-formula");
  await expect(peek.getByTestId("formula-copy")).toBeFocused();
  // 小さな気配り 2：写せないときは、選んで写せる TeX
  await page.keyboard.press("Enter");
  await expect(peek.getByTestId("formula-tex")).toHaveValue(/\\bar\{x\}/);
  // 小さな気配り 1：保存名は章名_節番号_式の番号
  const save = peek.getByTestId("formula-save");
  await expect(save).toBeEnabled({ timeout: 15000 });
  // この環境の chromium は日本語のファイル名を「download」に替えるので、ページが付けた名前（a の download）を見る
  await page.evaluate(() => {
    const w = window as unknown as { names: string[] };
    w.names = [];
    const c = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      w.names.push(this.download);
      c.call(this);
    };
  });
  await Promise.all([page.waitForEvent("download"), save.click()]);
  expect(await page.evaluate(() => (window as unknown as { names: string[] }).names)).toEqual(["代表値_8.2_式1.png"]);
  await f.focus();
  await page.keyboard.press("Enter");
  await expect(peek).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(peek).toHaveCount(0);
  await expect(f).toBeFocused();
  // レビュー v0.6：文の中にだけある式（8.7 の一般化平均）にも、キーボードから同じ操作へ入れる。入口はふだん見えない
  const kinds = page.getByTestId("book-s-kinds");
  const entry = kinds.getByTestId("section-formulas");
  expect((await entry.boundingBox())!.width).toBeLessThan(2); // 見えない（本文をにぎやかにしない）
  // 09 の R-04：入口へは実際の Tab の順で着く（直接 focus しない）。節の中で入口の1つ前に Tab で止まる所から1回
  await kinds.evaluate((sec) => {
    const all = [...sec.querySelectorAll<HTMLElement>("a[href], button, [tabindex='0']")].filter(
      (e) => !e.matches("[disabled]") && e.tabIndex >= 0,
    );
    const i = all.findIndex((e) => e.dataset.testid === "section-formulas");
    all[i - 1]!.focus();
  });
  await page.keyboard.press("Tab");
  await expect(entry).toBeFocused();
  expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44); // 焦点が来たら出て、押せる大きさ
  await page.keyboard.press("Enter");
  const list = page.getByTestId("peek-section-formulas");
  await expect(list.getByTestId("section-formula-item")).toHaveCount(1);
  await expect(list.getByTestId("section-formula-item")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(list.getByTestId("formula-copy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(list.getByTestId("formula-tex")).toHaveValue(/\\sum x_i\^\{\\,r\}/);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(entry).toBeFocused();
  // 同じ入口から画像の保存（R-04）。名前は章名_節番号_文中の式の番号
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const save2 = list.getByTestId("formula-save");
  await expect(save2).toBeEnabled({ timeout: 15000 });
  await Promise.all([page.waitForEvent("download"), save2.click()]);
  expect(await page.evaluate(() => (window as unknown as { names: string[] }).names.at(-1))).toBe(
    "代表値_8.7_文中の式1.png",
  );
  await expect(list).toHaveCount(0); // 保存したら閉じ、焦点は入口へ（キーボードで来た人が迷子にならない）
  await expect(entry).toBeFocused();
});

// 確かめる対象：型に合わない教科書は読まず、路線図などほかの画面は出る（レビュー v0.5 の V05-13）
// 確かめる対象：教科書・単元のページ（全画面の面 FullView）を開いている間、キーボードの焦点が後ろの路線図に入らない。閉じると後ろへ戻れる。
// 想定する故障：面を body の上に重ねるだけで後ろを inert にしない。Tab が後ろの検索の欄・概念のボタンを先に回る
//   （第1章で最初の答えまで 255 回。stats2-course の issue 839）。閉じたあとに inert が残り、路線図が押せなくなる。
// 見つけ方：章を URL で開いて Tab を10回押し、焦点が毎回 fullview の中にあるか。閉じたあと、路線図の検索の欄に焦点を入れられるか。
// 既存との違い：「目次の焦点」の試験は面の中の焦点の行き先だけを見る。ここは面の外へ漏れないことを見る。
// 検出の確かめ（2026-12-13）：FullView の inert の処理を外すと、1回目の Tab で焦点が後ろの検索の欄へ行き、落ちることを見た
test("教科書：全画面の面を開いている間、Tab の焦点は後ろの路線図に入らず、閉じると戻れる", async ({
  page,
  browserName,
}) => {
  // 状態の確かめ（開いている間は後ろが inert・閉じたら残らない）はどちらのブラウザでも見る。鍵の確かめ（Tab の行き先）は chromium だけ：
  // WebKit（Safari）は既定で Tab がボタン・リンクに止まらない（Mac の設定。iPhone には Tab がない）（issue 868 の S2-03）
  const tab = browserName !== "webkit";
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08`);
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  expect(
    await page.evaluate(() =>
      [...document.body.children]
        .filter((e) => !["SCRIPT", "STYLE", "NOSCRIPT"].includes(e.tagName))
        .every((e) => e.closest("[data-testid=fullview]") || (e as HTMLElement).inert),
    ),
    "開いている間、面のほかは inert",
  ).toBe(true);
  for (let i = 0; tab && i < 10; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => !!document.activeElement?.closest("[data-testid=fullview]"));
    expect(inside, `${i + 1} 回目の Tab`).toBe(true);
  }
  // 単元のページ（同じ FullView）も同じ
  await page.goto(`./?${SRC}&u=stats2:U06`);
  await expect(page.getByTestId("fullview")).toBeVisible();
  if (tab) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("[data-testid=fullview]"))).toBe(true);
  }
  // 閉じると、後ろの inert は外れる
  await page.getByTestId("fullview").getByRole("button", { name: "戻る" }).click();
  await expect(page.getByTestId("fullview")).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelectorAll("body [inert]").length)).toBe(0);
});

test("教科書：型に合わない教科書は入口だけ出ず、路線図はそのまま", async ({ page }) => {
  const bad = JSON.parse(JSON.stringify(BOOK));
  delete bad.chapters[0].title; // 章の題がない
  await serve(page, bad);
  await page.goto(`./?${SRC}`);
  await expect(page.getByTestId("route")).toBeVisible();
  await expect(page.getByTestId("route-book")).toHaveCount(0);
});

// 確かめる対象：教材が教科書を出していない・読めないときも、ほかの画面はそのまま（入口だけ出ない）。
// 想定する故障：教科書を読めないと路線図まで出ない。
test("教科書を読めないときは入口だけ出ず、路線図はそのまま", async ({ page }) => {
  await serve(page, null);
  await page.goto(`./?${SRC}`);
  await expect(page.getByTestId("route")).toBeVisible();
  await expect(page.getByTestId("route-book")).toHaveCount(0);
});

// 確かめる対象：URL が教科書を指しているのに読めなかったとき（通信・形）、知らせと「読み込み直す」が出て、押すと読める。路線図はそのまま。
//   教材が教科書を出していない（courses.json に book がない）ときは、知らせを出さない。
// 想定する故障：読めなかったことを「ない」と同じに扱い、知らせなく路線図になる（stats2-course の issue 839。画面の原則 9）。
//   逆に、教科書を出さない教材でも知らせが出る。読み込み直しても状態が戻らない。
// 見つけ方：本の JSON を 500 にして ?b=CH-08 で開く → 知らせと路線図。JSON を返すようにして「読み込み直す」→ 章。
//   courses.json から book を消して ?b=CH-08 → 知らせなし。
// 既存との違い：すぐ上の2つは URL が教科書を指さないとき（入口だけ出ない）を見る。ここは URL が教科書を指すときを見る。
// 検出の確かめ（2026-12-13）：知らせの表示を外すと1つ目の確かめで落ちることを見た
test("教科書：URL が教科書を指すのに読めないときは、知らせと読み込み直す。教科書のない教材では出さない", async ({
  page,
}) => {
  let ok = false;
  await page.route("**/stats2-labs/book/stats2.json", (r) =>
    ok ? r.fulfill({ json: BOOK }) : r.fulfill({ status: 500, body: "" }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08`);
  const fail = page.getByTestId("book-load-failed");
  await expect(fail).toBeVisible();
  await expect(fail).toContainText("教科書を読み込めなかった");
  await expect(page.getByTestId("route")).toBeVisible();
  ok = true;
  await fail.getByRole("button", { name: "読み込み直す" }).click();
  await expect(page.getByTestId("book-chapter-CH-08")).toBeVisible();
  await expect(fail).toHaveCount(0);
  // 教科書を出していない教材
  await page.route("**/courses.json", async (r) => {
    const res = await r.fetch();
    const j = await res.json();
    for (const c of j.courses) delete c.book;
    return r.fulfill({ json: j });
  });
  await page.goto(`./?${SRC}&b=CH-08`);
  await expect(page.getByTestId("route")).toBeVisible();
  await expect(page.getByTestId("book-load-failed")).toHaveCount(0);
});

// 確かめる対象：コピーを断られて TeX の欄が出て、カードが高くなったときも画面の中に収まる（09 の R-03。制作システム v1.0）。
// 想定する故障：カードの位置を開いたときの高さでだけ決め、あとで伸びた分が画面の下へはみ出す（Peek の位置の計算が at にだけ依存）。
// 見つけ方：式の下にカードがちょうど入る所まで送ってから、写せない端末でコピーを押し、カードの下端を測る。既存の試験は欄の中身だけを見ていた。
test("教科書：コピーできずに TeX の欄が出ても、カードは画面の中", async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("拒否")) },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-ch-CH-08").click();
  const f = page.getByTestId("book-s-mean").getByTestId("formula").first();
  await readTo(f, "center");
  await f.focus();
  await page.keyboard.press("Enter");
  const peek = page.getByTestId("peek-formula");
  await expect(peek.getByTestId("formula-copy")).toBeFocused();
  const h0 = (await peek.boundingBox())!.height;
  await page.keyboard.press("Escape");
  // 式の下にカードがちょうど入る位置（下の余白が開いたときの高さ＋少し）まで送る
  const fb = (await f.boundingBox())!;
  await f.evaluate(
    (el, dy) => {
      let box: HTMLElement | null = el.parentElement;
      while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)))
        box = box.parentElement;
      (box ?? document.scrollingElement!).scrollBy(0, dy);
    },
    fb.y + fb.height + 8 + h0 + 12 - 844,
  );
  await f.focus();
  await page.keyboard.press("Enter");
  await expect(peek.getByTestId("formula-copy")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(peek.getByTestId("formula-tex")).toBeVisible();
  // 置き直しは ResizeObserver の次の描画で起きるので、置き終わるまで待って測る（2026-12-08 の CI：欄が出た直後に測って 949 で落ちた）
  await expect.poll(async () => (await peek.boundingBox())!.height).toBeGreaterThan(h0); // 欄が出て高くなった
  await expect
    .poll(async () => {
      const b = (await peek.boundingBox())!;
      return b.y >= 0 && b.y + b.height <= 844;
    })
    .toBe(true);
});

// 確かめる対象：別行の式の「右に続きがある」印と、閉じた折りたたみの開く印（stats2-course の issue 762。渡辺さん 2026-12-09：
//   8.8 の式の右が切れていて気づけない・8.5 の閉じた折りたたみが見出しに見え、下の段落がその中身に読めた）。
// 想定する故障：収まる式にも印が付く（どの式も薄く見える）・はみ出す式に付かない・端まで送っても消えない・開く印がない・開いても向きが変わらない。
// 見つけ方：390px で、式ごとに scrollWidth と clientWidth を比べ、data-more の有無が合うか。はみ出す式を端まで送ると消えるか。
//   折りたたみの summary の ::before の transform が、開く前と後で違うか（画面の上で測る）。
// 検出の確かめ（2026-12-09）：useOverflowHint の more を常に true にすると「収まる式に印がない」で落ち、scroll の見張りを外すと
//   「端まで送ると消える」で落ちることを見た
test("教科書：はみ出す式だけに右の続きの印が付き、端まで送ると消える。折りたたみに開く印があり、開くと向きが変わる", async ({
  page,
}) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-loss`);
  const texs = page.getByTestId("book-tex-display");
  await expect(texs.first()).toBeAttached();
  const rows = await texs.evaluateAll((els) =>
    els.map((e) => ({ over: e.scrollWidth - e.clientWidth > 1, mark: e.hasAttribute("data-more") })),
  );
  expect(rows.some((r) => r.over)).toBe(true); // 見本の第8章 8.8 の L₁ はこの幅で収まらない
  expect(rows.some((r) => !r.over)).toBe(true);
  for (const r of rows) expect(r.mark).toBe(r.over);
  const i = rows.findIndex((r) => r.over);
  const wide = texs.nth(i);
  await wide.evaluate((e) => e.scrollTo({ left: e.scrollWidth }));
  await expect(wide).not.toHaveAttribute("data-more");

  const tog = page.getByTestId("book-toggle").first();
  const sum = tog.locator(":scope > summary"); // 答えの中にコードの塊（折りたたみ）がある章もある
  const turn = () => sum.evaluate((e) => getComputedStyle(e, "::before").transform);
  const closed = await turn();
  expect(closed).not.toBe("none");
  await sum.click();
  await expect(tog).toHaveAttribute("open", "");
  await expect.poll(turn).not.toBe(closed);
});

// 確かめる対象：下の帯の「語を隠す」（stats2-course の issue 763。渡辺さん 2026-12-09「暗記すべき所に一方的にマーキング、タップで現れる」
//   「語を出す隠すは上か下の帯に」。押すと出て、画面の外へ出たら戻る（「隠れて現れてまた隠れる速度が早すぎる。時間ではなくて
//   画面外から出たら隠れるにしませんか」。前は押している間だけ出した）。
// 想定する故障：ふだんから隠れている（初めて読めない）・隠しても字が見える・同じ節の表に答えが見えたまま・表の語を押すと語の説明が開く・一部の囲みだけ隠れる・押しても出ない・時間で戻る・
//   画面の縁にかかっても戻らない（外へ出てから戻ると、戻るところが見えない）・縁にかかったまま押すとすぐ戻る・もう一度押しても隠れない・
//   読み込み直すと忘れる（原則 3）・押す所が 44px より小さい（原則 6）・帯が本文に重なる（原則 20）。
// 見つけ方：390px で、太字の字の色（透明か）を画面の上で測る。押す前・隠した後・押した後・3秒後・もう一度押した後・
//   ほかの節へ送って戻った後・読み込み直した後。
//   帯の上端が本文の枠の下端より下にあるか。
// 検出の確かめ（2026-12-09）：.recall b:not([data-shown]) の規則を外すと「隠すと字が透明」で落ち、IntersectionObserver で
//   見張らないと「縁に半分かかったら隠す」で落ち、whole（一度全部見えたか）を見ないと「縁にかかったまま押しても」で落ち、sessionStorage に書かないと「読み込み直しても隠れたまま」で落ちることを見た。表のセルを隠さないと
//   「同じ節の表」で、押したときに語の説明より先に受けないと「語の説明は開かない」で落ちることを見た
test("教科書：下の帯の「語を隠す」で章の定義の語が帯になり、押すと出て、送って縁にかかったらすっと戻る。読み込み直しても同じ", async ({
  page,
}) => {
  await serve(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-mean`);
  const words = page.getByTestId("book-box-def").locator("b");
  await expect(words.first()).toBeVisible();
  const clear = "rgba(0, 0, 0, 0)";
  const colors = () => words.evaluateAll((es) => es.map((e) => getComputedStyle(e).color));
  expect((await colors()).every((c) => c !== clear)).toBe(true);
  const btn = page.getByTestId("book-recall");
  const r = await btn.evaluate((e) => e.getBoundingClientRect().height);
  expect(r).toBeGreaterThanOrEqual(44);
  const foot = await page.getByTestId("fullview-foot").evaluate((e) => e.getBoundingClientRect().top);
  const body = await page
    .getByTestId("book-chapter-CH-08")
    .evaluate(
      (e) =>
        e.closest('[data-testid="fullview"]')!.querySelector("footer")!.previousElementSibling!.getBoundingClientRect()
          .bottom,
    );
  expect(foot).toBeGreaterThanOrEqual(body - 1); // 帯は本文の下に並ぶ（重ならない）
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await colors()).every((c) => c === clear)).toBe(true); // 章の全部の囲み
  const w = words.first();
  await readTo(w, "center");
  const color = () => w.evaluate((e) => getComputedStyle(e).color);
  await w.click();
  await expect.poll(color).not.toBe(clear);
  await page.waitForTimeout(3000); // 時間では戻らない（渡辺さん 2026-12-09「隠れて現れてまた隠れる速度が早すぎる」）
  expect(await color()).not.toBe(clear);
  await w.click(); // もう一度押すと、その場で隠す
  await expect.poll(color).toBe(clear);
  await w.click();
  await expect.poll(color).not.toBe(clear);
  // 送って、本文の面の上の縁に語が半分かかったら、まだ見えている所で隠す（「画面の端でスッと隠れる」）
  const edge = (frac: number) =>
    w.evaluate((e, f) => {
      let r = e.parentElement!;
      while (!/(auto|scroll)/.test(getComputedStyle(r).overflowY)) r = r.parentElement!;
      const a = e.getBoundingClientRect(),
        top = r.getBoundingClientRect().top;
      r.scrollTop += a.top - top + a.height * f;
    }, frac);
  await edge(-1); // 縁から語1つ分下（全部見えている）
  await page.waitForTimeout(300);
  expect(await color()).not.toBe(clear);
  await edge(0.5);
  await expect.poll(color).toBe(clear);
  // 縁にかかったまま押して出しても、すぐには隠さない（一度全部見えてから縁にかかったときに隠す）
  await w.click({ position: { x: 4, y: (await w.boundingBox())!.height - 2 } });
  await page.waitForTimeout(500);
  expect(await color()).not.toBe(clear);
  // 戻すときは字と帯が --dur で入れ替わる（動きを減らす設定ではすぐ）
  expect(await w.evaluate((e) => getComputedStyle(e).transitionProperty)).toContain("color");
  // 同じ節の表で、その節で定義される語だけのセルも隠す（答えが近くの表に見えたままにならない。渡辺さん 2026-12-09、5.2 の尺度の表）。
  // 8.3 の表の見出し「中央値」は隠れ、「平均」（8.2 で定義）は見えたまま。押すと出て、語の説明は開かない
  const tbl = page.getByTestId("book-s-median").getByTestId("book-table").first();
  const masked = tbl.locator("[data-word]");
  await expect(masked).toHaveCount(1);
  await expect(masked).toHaveText("中央値");
  await readTo(masked, "center");
  const mcolor = () => masked.evaluate((e) => getComputedStyle(e).color);
  expect(await mcolor()).toBe(clear);
  expect(
    await tbl
      .locator("th")
      .nth(1)
      .evaluate((e) => getComputedStyle(e).color),
  ).not.toBe(clear);
  await masked.click();
  await expect.poll(mcolor).not.toBe(clear);
  await expect(page.getByTestId("glance")).toHaveCount(0);
  // 定義の囲みの題が定義される語そのもの（8.3「中央値」）なら、題も隠れる
  const title = page.getByTestId("book-s-median").getByTestId("book-box-def").locator("b").first();
  await expect(title).toHaveText("中央値");
  expect(await title.evaluate((e) => getComputedStyle(e).color)).toBe(clear);
  await page.reload();
  await expect(page.getByTestId("book-recall")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await colors()).every((c) => c === clear)).toBe(true);
  await page.getByTestId("book-recall").click();
  await expect.poll(async () => (await colors()).every((c) => c !== clear)).toBe(true);
});

// 確かめる対象：コピーして動く式・コード（stats2-course の issue 760。渡辺さん 2026-12-09「コピペで動く数式やコードが参考にあれば助かる」）。
// 想定する故障：初めから開いている（要らない人にもコードが並ぶ）・折りたたみの中で段落と塊がくっつく・写した文字が表示と違う（名前まで写る・空白を足す）・長い行が画面の外へはみ出す（横に送る面が増える）・
//   コピーの押す所が 44px より小さい（原則 6）・押した後の「コピーした」が時間で消える（原則 1）・写せないときに次の手がない。
// 見つけ方：390px で、見本の 8.5 の折りたたみに code の部品を足し（page.route で書き換え）、クリップボードの中身・塊の幅・押す所の大きさを測る。
// 検出の確かめ（2026-12-09）：writeText に別の文字を足すと「写した文字が code と同じ」で落ち、.codeBody の white-space を pre にすると
//   「はみ出さない」で落ち、コピーした後に setTimeout で表示を戻すと「時間がたってもそのまま」で落ち、.toggleBody の gap を外すと「前の段落との間」で落ち、
//   塊を初めから開く（open）と「ふだんは閉じていて」で落ちることを見た
test("教科書：コードの塊はふだん閉じていて、開くと折り返して画面の中に収まり、コピーは code だけを写し、写した印は時間で消えない", async ({
  page,
}) => {
  await stubClipboard(page); // 許可でなく差し替えで写した中身を読む（WebKit でも走る。issue 868 の S2-03）
  const book = structuredClone(BOOK);
  const sec = book.chapters
    .find((c: { id: string }) => c.id === "CH-08")
    .sections.find((s: { id: string }) => s.id === "s-quantile");
  const code =
    "import numpy as np\nbuy = [12, 15, 18, 20, 21, 24, 26, 30, 35, 120, 12, 15, 18, 20, 21, 24, 26, 30, 35, 120]\nprint(np.percentile(buy, 75))";
  sec.blocks.push({
    t: "box",
    kind: "toggle",
    title: "コードで確かめる",
    blocks: [
      { t: "md", md: "前の段落" },
      { t: "code", lang: "python", code },
    ],
  });
  await serve(page, book);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-08&bs=s-quantile`);
  const tog = page.getByTestId("book-s-quantile").getByTestId("book-toggle").last();
  await tog.locator(":scope > summary").click();
  const box = tog.getByTestId("book-code");
  await expect(box).toBeVisible();
  // ふだんは閉じていて、コードは見えない。名前を押すと開く（渡辺さん 2026-12-09「必要な人だけ見れるように隠しておく」）
  await expect(box).not.toHaveAttribute("open", "");
  await expect(box.locator("pre")).toBeHidden();
  const head = (await box.locator(":scope > summary").boundingBox())!;
  expect(head.height).toBeGreaterThanOrEqual(44);
  await box.locator(":scope > summary").click();
  await expect(box.locator("pre")).toBeVisible();
  await expect(box).toContainText("Python");
  const fit = await box.evaluate((e) => {
    const pre = e.querySelector("pre")!;
    return { over: pre.scrollWidth - pre.clientWidth, right: e.getBoundingClientRect().right };
  });
  expect(fit.over).toBeLessThanOrEqual(1);
  // 折りたたみの中でも、前の段落との間は本文の節の間隔（12px）
  const gap = await box.evaluate(
    (e) => e.getBoundingClientRect().top - e.previousElementSibling!.getBoundingClientRect().bottom,
  );
  expect(gap).toBeGreaterThanOrEqual(11.5);
  expect(fit.right).toBeLessThanOrEqual(390);
  const btn = box.getByTestId("book-code-copy");
  const r = (await btn.boundingBox())!;
  expect(r.width).toBeGreaterThanOrEqual(44);
  expect(r.height).toBeGreaterThanOrEqual(44);
  await expect(btn).toHaveAccessibleName("Pythonのコードをコピー"); // 何を写すかまで読み上げる（外部レビュー 2026-12-09）
  await btn.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await expect(btn).toHaveText("コピーした");
  await page.waitForTimeout(3000);
  await expect(btn).toHaveText("コピーした");
});

// 確かめる対象：図の読み上げの代わりの文（alt）。表の図は説明（caption）だけでは数が伝わらないので、教材が alt を書いた図は
// img と拡大の両方の alt に alt を使い、書いていない図は今までどおり caption を使う（stats2-course の issue 945 の R11。kn-book 改訂10）。
// 想定する故障：alt を読まずに caption のまま（読み上げで数が抜ける）・拡大の側だけ caption に戻る・alt のない図で alt が空になる。
// 見つけ方：見本の第8章の1枚目の図に alt を差し込み（page.route）、本文と拡大の img の alt を読む。2枚目は caption のまま。
// 検出の確かめ（2026-12-18）：Figure の alt={said} を alt={caption ?? id} に戻すと、1つ目の確かめで落ちることを見た
test("教科書：図に alt があれば、本文と拡大の読み上げに使う（ない図は説明のまま）", async ({ page }) => {
  const b = JSON.parse(JSON.stringify(BOOK));
  const ch8 = b.chapters.find((c: { id: string }) => c.id === "CH-08");
  const figs = ch8.sections.flatMap((s: { blocks: { t: string; id: string; caption?: string; alt?: string }[] }) =>
    s.blocks.filter((x) => x.t === "fig"),
  );
  expect(figs.length).toBeGreaterThan(1);
  figs[0].alt = "読み上げの代わりの文：20代は弁当2人";
  await serve(page, b);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  await page.getByTestId("book-toc").getByTestId("book-ch-CH-08").click();
  const ch = page.getByTestId("book-chapter-CH-08");
  const img = (f: { id: string }) => ch.getByTestId(`book-fig-${f.id}`).locator("img");
  await expect(img(figs[0])).toHaveAttribute("alt", figs[0].alt);
  await expect(img(figs[1])).toHaveAttribute("alt", figs[1].caption ?? "");
  // 図はボタンの外にあり、代わりの文は拡大する前から読み上げに届く（前はボタンの中で、届かなかった。issue 507）。
  // 検出の確かめ（2026-12-25）：ZoomImage で図をボタンの中に入れると、ここで落ちることを見た
  const fig = ch.getByTestId(`book-fig-${figs[0].id}`);
  await expect(fig).toMatchAriaSnapshot(`
    - img "${figs[0].alt}"
    - button "図を大きく見る"
  `);
  const btn = fig.getByRole("button", { name: "図を大きく見る", exact: true });
  await btn.click();
  await expect(page.locator(`img[alt="${figs[0].alt}"]`)).toHaveCount(2); // 本文と拡大
  // 拡大の面の名前は短い説明（長い文を2度読ませない）。焦点は面の中へ、閉じると元のボタンへ
  const box = page.getByTestId("lightbox");
  await expect(box).toHaveAttribute("aria-label", figs[0].caption ?? figs[0].id);
  await expect(box.getByRole("button", { name: "閉じる" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(btn).toBeFocused();
});

// 確かめる対象：章の一覧から章を開き、← で一覧へ戻ると、一覧は離れたときの所（画面の原則 3）。
// 想定する故障：読む面は一覧と章で同じなので、章の送り量が残り、一覧の一番下で出る（渡辺さんの録画 2026-12-18：第6章 6.5 から ← で第26〜35章の所）。
// 見つけ方：一覧を少し送ってから第8章を開き、章の最後まで読んで ← で戻る。一覧の送り量が離れたときと同じか。新しく開いた一覧は頭から。
// 検出の確かめ（2026-12-18）：Toc の送り量を残す・戻す所を外すと、1つ目の確かめで落ちることを見た
test("教科書：章から ← で一覧へ戻ると、一覧は離れたときの所", async ({ page }) => {
  await serve(page, withStatus({ "CH-08": "draft" }));
  await page.setViewportSize({ width: 390, height: 360 });
  await page.goto(`./?${SRC}`);
  await page.getByTestId("route-book").click();
  const toc = page.getByTestId("book-toc");
  const top = () => toc.evaluate((e) => Math.round(e.parentElement!.scrollTop));
  await expect.poll(top).toBe(0); // 新しく開いた一覧は頭から
  // 一覧の途中（一番下でない所）まで送る。一番下だと、章の送り量が残る故障でも同じ所に見える
  await toc.evaluate(
    (e) =>
      (e.parentElement!.scrollTop = Math.floor((e.parentElement!.scrollHeight - e.parentElement!.clientHeight) / 2)),
  );
  const at = await top();
  expect(at).toBeGreaterThan(30);
  await toc.getByTestId("book-ch-CH-08").click();
  const body = page.getByTestId("book-chapter-CH-08");
  await body.evaluate(
    (e) => (window.dispatchEvent(new Event("touchmove")), e.parentElement!.scrollTo(0, e.parentElement!.scrollHeight)),
  );
  await page.getByTestId("fullview").getByRole("button").first().click(); // ←
  await expect(toc).toBeVisible();
  await expect.poll(top).toBe(at);
});

// 確かめる対象：教科書の字下げの線（docs/decisions.md「教科書の字下げ」）。問いの囲みの中の文・折りたたみの題・開いた答えの左がそろい、
//   小問の番号の右で文の頭がそろい、表の左右の端が本文の端とそろう。
// 想定する故障：開いた答えが囲みの外の左端から始まり、問いとも「答え」の題ともそろわない（渡辺さんの画面写真 2026-12-29、11.1 の答え）・
//   小問が1つの段落に続いて流れる・表だけ字下げして見える・番号と文が重なる。
// 見つけ方：390px で、文の字の左端（Range の箱）を測って比べる（要素の箱は字下げの前の位置を返すことがある）。
// 検出の確かめ（2026-12-29）：.toggleBody の字下げを外すと「答えの1問目」で、.table の端の余白の決まりを外すと表の所で落ちることを見た
test("教科書：問い・答えの題・開いた答えの左がそろい、小問は番号の右でそろい、表の端は本文の端とそろう", async ({
  page,
}) => {
  await serve(page, withStatus({ "CH-07": "published" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-07&bs=s-choose`);
  const sec = page.getByTestId("book-s-choose");
  const ask = sec.getByTestId("book-box-check").first();
  const ans = sec.getByTestId("book-toggle").first();
  await ans.locator("summary").click();
  /** 字の左右の端（中の最初の字の左・行の右） */
  const ink = (l: Locator) =>
    l.evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const b = [...r.getClientRects()].filter((x) => x.width > 0);
      return { left: Math.min(...b.map((x) => x.left)), right: Math.max(...b.map((x) => x.right)) };
    });
  const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(1);
  const line = (await ink(ask.locator("p").nth(1))).left; // 囲みの中の文
  near((await ink(ans.locator("summary"))).left, line, "答えの題");
  const rows = ans.getByTestId("book-asks").locator("p");
  expect(await rows.count()).toBe(3);
  near((await ink(rows.first())).left, line, "答えの1問目");
  near((await ink(ask.getByTestId("book-asks").locator("p").first())).left, line, "問いの1問目");
  // 番号の右：文の頭が3問ともそろい、番号と重ならない
  const heads = await rows.evaluateAll((ps) =>
    ps.map((p) => {
      const no = p.firstElementChild!.getBoundingClientRect();
      const r = document.createRange();
      r.setStartAfter(p.firstElementChild!);
      r.setEnd(p, p.childNodes.length);
      const xs = [...r.getClientRects()].filter((x) => x.width > 0);
      return { gap: Math.min(...xs.map((x) => x.left)) - no.right, text: Math.min(...xs.map((x) => x.left)) };
    }),
  );
  for (const h of heads) {
    near(h.text, heads[0]!.text, "小問の文の頭");
    expect(h.gap).toBeGreaterThan(0);
  }
  // 表：1列目の字の左＝本文の左、罫の右＝本文の右
  const table = sec.getByTestId("book-table").first();
  const para = await sec.locator("p").nth(1).boundingBox();
  near((await ink(table.locator("tbody td").first())).left, para!.x, "表の左");
  // 横にはみ出さない
  expect(
    await page.getByTestId("book-chapter-CH-07").evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(0);
});

// 確かめる対象：例題の問い (1)〜(3) と答え (1)〜(3) が続く段落（5.5）で、問いと答えが別の並びになり、小問の間より広く空く。
// 想定する故障：番号が (1) に戻ったのに1つの並びにつなぎ、どこから答えか分からなくなる（PR 512 の独立の確かめで見つかった）。逆に、
//   1問ずつ段落に分けた章（1.1 の問い）が、番号の続きなのに別々の並びになる。
// 見つけ方：並びの数と番号、並びの間と小問の間の実際の空き。
// 検出の確かめ（2026-12-29）：番号の続きを見る条件（next.from）を外すと、5.5 の並びの数で落ちることを見た
test("教科書：小問の番号が (1) に戻ったら、別の並びとして段落の間を空ける", async ({ page }) => {
  await serve(page, withStatus({ "CH-01": "published", "CH-05": "published" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`./?${SRC}&b=CH-05&bs=s-coding`);
  const lists = page.getByTestId("book-s-coding").getByTestId("book-box-example").getByTestId("book-asks");
  await expect(lists).toHaveCount(2);
  const nos = (l: Locator) => l.locator("p").evaluateAll((ps) => ps.map((p) => p.textContent!.slice(0, 3)));
  expect(await nos(lists.nth(0))).toEqual(["(1)", "(2)", "(3)"]);
  expect(await nos(lists.nth(1))).toEqual(["(1)", "(2)", "(3)"]);
  const box = async (l: Locator) => (await l.boundingBox())!;
  const [q, a, r1, r2] = [
    await box(lists.nth(0)),
    await box(lists.nth(1)),
    await box(lists.nth(0).locator("p").nth(0)),
    await box(lists.nth(0).locator("p").nth(1)),
  ];
  expect(a.y - (q.y + q.height)).toBeGreaterThanOrEqual(2 * (r2.y - (r1.y + r1.height)));
  await page.goto(`./?${SRC}&b=CH-01&bs=s-word`);
  const one = page.getByTestId("book-s-word").getByTestId("book-box-check").getByTestId("book-asks");
  await expect(one).toHaveCount(1);
  expect(await nos(one)).toEqual(["(1)", "(2)", "(3)"]);
});

// 確かめる対象：体験ノート（kn-book の hands）を通して、教科書の節と概念のページを行き来でき、最後まで進むとつまりが出る（stats2-course の issue 1085）。
// 想定する故障：どちらかの道が出ない・違う所へ行く・「戻る」で来た所に戻らない・値を変えるとつまみが動く・離れると進みが消える・横にはみ出す。
// 見つけ方：第8章 8.3 に最小二乗法の体験ノートを足した教科書で、欄 → 体験ノートを最後まで → 数学的な意味 → 同じ体験ノート（済んだまま）→ 使い方 → 戻る・戻る。
// 既存との違い：本文の語から概念へ行く試験は、概念の側から教科書へ戻る道を見ていない。手順の進みの計算は math-lab の hands.test.ts
const HANDS = {
  t: "hands",
  id: "HANDS-ols",
  title: "いちばん合う線を探す",
  goal: "当てはまりの良さ",
  concept: "stats2:TERM-ols",
  scene: "line",
  set: {
    x: [20, 22, 24, 26, 28],
    y: [30, 34, 35, 40, 41],
    m: 1,
    min: 0.8,
    max: 2,
    step: 0.1,
    xlab: "気温（℃）",
    ylab: "アイス（個）",
  },
  task: "気温からアイスの売れる数を見込む線がほしい。5日の点に、いちばん合う線を探す。",
  form: "動かして気づく",
  steps: [
    {
      do: "傾きを上げ、□の合計がいちばん小さい所を通り越す",
      when: [["side", "=", "通り越した"]],
      rec: "傾き{m}で、合計{sum}",
    },
    { do: "□の合計がいちばん小さくなる傾きまで戻す", when: [["side", "=", "ちょうど"]], rec: "傾き{m}で、合計{sum}" },
  ],
  read: "今（傾き{m}） □の合計 **{sum}**\n試した中の最小（傾き{lowM}） **{low}**",
  check: { ask: "別の4日ではどうか。", answer: "合計で選ぶ。" },
  gist: "はじめ10だった合計は、傾きを上げると減り、上げすぎるとまた増えた。いちばん小さい所の線は、どの日の点も通らない。いちばん合う線を決めたのは、通る点の数ではなく、縦のずれの2乗の和の小ささだった。",
};
/** 教科書の「つまり」：親は概念。1つの概念に2つあり、体験ノートがあるのは片方だけ */
const GIST = (title: string, hands?: string) => ({
  t: "box",
  kind: "gist",
  title,
  concept: "stats2:TERM-ols",
  ...(hands ? { hands } : {}),
  blocks: [{ t: "md", md: "使う線は、残差の2乗の和で比べる。" }],
});
test("体験ノート：教科書からも概念からも同じものを開き、つまり・数学的な意味・使い方へ行ける。戻ると来た所", async ({
  page,
}) => {
  const b = JSON.parse(JSON.stringify(BOOK));
  b.chapters
    .find((c: { id: string }) => c.id === "CH-08")
    .sections.find((x: { id: string }) => x.id === "s-median")
    .blocks.unshift(
      { t: "box", kind: "example", title: "例題", blocks: [HANDS] }, // 箱の中に置いても、概念のページに出る
      GIST("当てはまりの良さ", "HANDS-ols"),
      GIST("見込みのずれ"),
    );
  await serve(page, b);
  await page.setViewportSize({ width: 390, height: 664 }); // iPhone の Safari で、上下の帯が出ているときの高さ
  await page.goto(`./?${SRC}&b=CH-08&bs=s-median`);
  const card = page.getByTestId("book-s-median").getByTestId("book-hands");
  await expect(card.locator("b").first()).toHaveText("いちばん合う線を探す"); // 離れた「つまり」の題を出すと、別の話に見える（15.4）
  await expect(card.getByTestId("book-hands-concept")).toHaveText("数学的な意味：最小二乗法");
  await card.getByRole("button", { name: "動かして確かめる" }).click();
  const h = page.getByTestId("hands-page");
  const knob = h.getByRole("slider", { name: "線の傾き" });
  await expect(knob).toBeInViewport({ ratio: 1 }); // 図・数・手順・つまみが、送らずに1画面に入る
  const y0 = (await knob.boundingBox())!.y;
  await expect(h.getByTestId("hands-now")).not.toContainText("予想する"); // 予想を置かない体験は、手順の1番から始まる
  const up = h.getByRole("button", { name: "線の傾きを上げる" });
  for (let i = 0; i < 5; i++) await up.click();
  await expect(h.getByTestId("hands-list")).toContainText("傾き1.5で、合計4");
  // 今の線と、試した中の最小を分けて出す（渡辺さん 2026-12-30）
  await expect(h.getByTestId("hands-read")).toContainText("試した中の最小（傾き1.4） 3.6");
  await expect(h.getByTestId("hands-check")).toHaveCount(0);
  expect((await knob.boundingBox())!.y).toBe(y0);
  // 離さずに引く間も、通った所を「試した中の最小」に入れる（離した所だけだと、通り過ぎた最小が残らない）
  await h.getByRole("button", { name: "はじめからやり直す" }).click();
  await knob.scrollIntoViewIfNeeded();
  const r = (await knob.boundingBox())!;
  const at = (m: number) => r.x + 8 + ((r.width - 16) * (m - 0.8)) / 1.2;
  await page.mouse.move(at(1), r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(at(1.7), r.y + r.height / 2, { steps: 30 });
  await expect(h.getByTestId("hands-read")).toContainText("今（傾き1.7） □の合計 7.2");
  await expect(h.getByTestId("hands-read")).toContainText("試した中の最小（傾き1.4） 3.6");
  await expect(h.getByTestId("hands-now")).toContainText("通り越す"); // 判定は、離した所だけ
  await page.mouse.up();
  await expect(h.getByTestId("hands-read")).toContainText("試した中の最小（傾き1.4） 3.6");
  for (let i = 0; i < 2; i++) await h.getByRole("button", { name: "線の傾きを下げる" }).click();
  await h.getByRole("button", { name: "線の傾きを下げる" }).click();
  await expect(h.getByTestId("hands-gist")).toContainText("縦のずれの2乗の和の小ささ");
  expect((await knob.boundingBox())!.y).toBe(y0);
  expect(await h.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await h.getByRole("button", { name: "数学的な意味：最小二乗法" }).click();
  const d = page.getByTestId("detail");
  await expect(h).toHaveCount(0);
  // 親の「つまり」1つ → その下に、教科書の「つまり」2つと体験ノート1つ
  const y = async (id: string) => (await d.getByTestId(id).boundingBox())!.y;
  await expect
    .poll(
      async () =>
        (await y("concept-question")) < (await y("concept-gist")) &&
        (await y("concept-gist")) < (await y("concept-hands")),
    )
    .toBe(true);
  await expect(d.getByTestId("concept-book")).toHaveCount(2);
  await d
    .getByTestId("concept-hands")
    .getByRole("button", { name: /^動かして確かめる/ })
    .click();
  await expect(h.getByTestId("hands-gist")).toContainText("縦のずれの2乗の和の小ささ");
  await page.goBack();
  await expect(h).toHaveCount(0);
  // 使い方：節の頭でなく、対応する「つまり」の枠へ。そこから体験ノートの欄へも行ける
  await d.getByTestId("concept-book").nth(1).click();
  const gist = page.getByTestId("book-box-gist");
  const top = async () => (await gist.nth(1).boundingBox())!.y;
  await expect.poll(top).toBeLessThan(140);
  await gist.nth(0).getByTestId("book-gist-hands").click();
  await expect(card).toBeInViewport();
  await page.goBack();
  await expect(d.getByTestId("concept-hands")).toBeVisible();
  await page.goBack();
  await expect(card).toBeInViewport();
});
