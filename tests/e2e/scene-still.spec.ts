// ラボの「触る」で、値を変えても押している物が動かないこと（stats2-course の issue 1075。渡辺さん 2026-12-29 の iPhone の録画）。
import { test, expect } from "@playwright/test";
import { openTab } from "./sheet";

// 確かめる対象：全画面のページの「触る」で、図の長さが大きく変わっても（並べ方の一覧。選ぶ人数 1 → 4）、値の札・つまみ・切り替えの場所が変わらないこと。
// 想定する故障：操作が図の下へ流れに戻る（公開中の 15.4 で 369px 動いた）・つまみを開くと札が下がる（76px）・低い画面で図が短くなったとき、送った位置が引き戻される。
// 見つけ方：高い画面（固定する形）と 低い画面（1本で送る形。Notion の埋め込みと同じ形）で、画面の上の位置を動かす前後で比べる。
for (const [name, size, sent] of [
  ["iPhone の高さ", { width: 393, height: 660 }, 0],
  ["低い画面", { width: 360, height: 480 }, 110],
] as const)
  test(`触る：値を変えても、札・つまみ・切り替えが動かない（${name}）`, async ({ page }) => {
    await page.route("**/sample/stats2.json", async (r) => {
      const net = await (await r.fetch()).json();
      const rel = net.relations.find((x: { id: string }) => x.id === "stats2:REL-pie-band");
      rel.labs = [
        {
          id: "LAB-count",
          url: "https://watanabe-masao.github.io/stats2-labs/count/",
          title: "数え方ラボ",
          kind: "check",
          purpose: "選ぶ人数を動かし、並べ方の数を見る",
          play: { mode: "list", set: { n: 5, r: 4 } },
        },
      ];
      await r.fulfill({ json: net });
    });
    await page.setViewportSize(size);
    await page.goto("./?src=sample/stats2.json&c=stats2%3ATERM-pie");
    await openTab(page, "関係");
    await page
      .getByTestId("edge-list")
      .getByRole("button", { name: /と 帯グラフ を比べる/ })
      .click();
    await page.getByTestId("edge-panel").getByRole("radio", { name: /触る/ }).click();
    const chip = page.getByTestId("q-chip-r"),
      range = page.getByTestId("scene-r"),
      kind = page.getByTestId("explore").getByRole("radio").first();
    const y = async (l: typeof chip) => (await l.boundingBox())!.y;
    await expect(chip).toBeVisible();
    await page.waitForTimeout(400); // ページが開く動きのあと
    const shut = await y(chip);
    await chip.click();
    await expect(range).toBeVisible();
    await page.waitForTimeout(400); // つまみが出る動きのあと
    expect(Math.abs((await y(chip)) - shut), "つまみを開いて札が動いた").toBeLessThan(1);
    // 少し送ってから動かす（送るのは、いちばん近い送る欄）
    await page.getByTestId("scene").evaluate((el, by) => {
      let box: HTMLElement | null = el as HTMLElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      box!.scrollTop = by;
    }, sent);
    const at = async () => [await y(chip), await y(range), await y(kind)];
    // 落ちたときに原因が分かるように、送った位置と中身の高さも言う（WebKit は手元で開けない）
    const state = () =>
      page.getByTestId("explore").evaluate((el) => {
        const flow = el.querySelector<HTMLElement>("[data-testid=scene-mid]")!.firstElementChild as HTMLElement;
        return `送り ${el.scrollTop}／中身 ${el.scrollHeight}／枠 ${el.clientHeight}／下限 ${flow.style.minHeight || "なし"}／今 ${flow.offsetHeight}`;
      });
    const log = [`初め ${await state()}`];
    await range.focus();
    log.push(`焦点 ${await state()}`);
    const before = await at();
    for (const v of ["1", "4", "1"]) {
      const tall = (await page.getByTestId("scene").boundingBox())!.height;
      await range.fill(v);
      // 図の長さが本当に変わっていること（変わらない図では、この試験は何も確かめない）
      await expect.poll(async () => (await page.getByTestId("scene").boundingBox())!.height).not.toBe(tall);
      log.push(`r=${v} ${await state()}`);
      (await at()).forEach((now, i) =>
        expect(
          Math.abs(now - before[i]!),
          `r=${v} で ${["札", "つまみ", "切り替え"][i]} が動いた\n${log.join("\n")}`,
        ).toBeLessThan(1),
      );
    }
  });
