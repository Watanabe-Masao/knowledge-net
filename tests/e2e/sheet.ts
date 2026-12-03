// 概念のページの中身の段（概要・式・関係）へ送る：上の切り替え（目次）を押す。どのテストも同じ開き方にする
// （前は地図の上の下からの面の段1・段2の札もあった。issue 599 でページを積む形にして外した）
import type { Locator, Page } from "@playwright/test";

export async function openTab(scope: Page | Locator, name: string | RegExp) {
  const opt = typeof name === "string" ? { name, exact: true } : { name };
  await scope.getByRole("radio", opt).click();
}

/** 押す語が入れ物の外にあれば、指で地図を引いて見える所へ持ってくる（人がするのと同じ。入れ物はブラウザがずらせない〔overflow: clip〕ので、
 *  Playwright の「見える所へ寄せる」は効かない。stats2-course の issue 541） */
export async function revealTerm(page: Page, id: string) {
  const m = page.getByTestId("relation-map");
  await m.locator(`[data-testid="${id}"]`).waitFor();
  await page.waitForTimeout(400); // 開いた直後の寄る動きが終わるまで
  const d = await m.evaluate((el, id) => {
    const t = el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.getBoundingClientRect();
    // 見えている所＝入れ物と画面の重なり（入れ物は画面より大きいことがある）
    const r = el.getBoundingClientRect();
    const b = {
      left: Math.max(r.left, 0),
      top: Math.max(r.top, 0),
      right: Math.min(r.right, innerWidth),
      bottom: Math.min(r.bottom, innerHeight),
      width: 0,
      height: 0,
    };
    b.width = b.right - b.left;
    b.height = b.bottom - b.top;
    const inside = t.left >= b.left && t.right <= b.right && t.top >= b.top && t.bottom <= b.bottom;
    // 外にあれば、語の真ん中を入れ物の真ん中へ（縁には上の帯・下のタブが重なるので、縁に寄せただけでは押せない）
    const x = b.left + b.width / 2,
      y = b.top + b.height / 2;
    return { inside, dx: x - (t.left + t.right) / 2, dy: y - (t.top + t.bottom) / 2, x, y };
  }, id);
  if (d.inside) return;
  await page.mouse.move(d.x, d.y);
  await page.mouse.down();
  await page.mouse.move(d.x + d.dx, d.y + d.dy, { steps: 20 });
  await page.waitForTimeout(250); // 止めてから離す（離した瞬間の速さで地図が流れ続けない）
  await page.mouse.up();
  await page.waitForTimeout(400); // 指を離したあとの戻り（端の引き戻し）が終わるまで
}

/** 範囲の中の図（svg）の字で、画面の上の実寸が 11px に届かないものと、図の左右の端で切れるもの（画面の原則 6。stats2-course の issue 664）。
 *  字の大きさ（計算した font-size）に、図を描く倍率（描いた幅 ÷ viewBox の幅）を掛けて測る。字を大きくすると凡例が右端で切れるので、一緒に見る。
 *  見えていない字・空の字は見ない */
export async function smallChartText(scope: Locator, min = 11) {
  return scope.evaluate((root, min) => {
    const out = new Set<string>();
    for (const t of root.querySelectorAll<SVGTextElement>("svg text")) {
      const svg = t.ownerSVGElement;
      const txt = (t.textContent ?? "").trim();
      if (!svg || !txt || !t.getBoundingClientRect().width) continue;
      const vb = svg.viewBox.baseVal;
      const k = vb && vb.width ? svg.getBoundingClientRect().width / vb.width : 1;
      const px = parseFloat(getComputedStyle(t).fontSize) * k;
      if (px < min - 0.05) out.add(`${px.toFixed(1)}px ${t.getAttribute("class") ?? ""} 「${txt.slice(0, 12)}」`);
      const r = t.getBoundingClientRect(),
        b = svg.getBoundingClientRect();
      if (r.left < b.left - 0.5 || r.right > b.right + 0.5) out.add(`端で切れる 「${txt.slice(0, 12)}」`);
    }
    return [...out];
  }, min);
}
