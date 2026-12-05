// 確かめる対象：URL に持つ状態の保存（toUrl）と復元（fromUrl）が同じ定義で往復すること（stats2-course #142：保存と復元を同じ状態の定義から作る）。
// 想定する故障：書く項目と戻す項目がずれる（前は「戻る」で g・cmp を戻していなかった）・項目を足したのに片方だけ直す・ほかの項目（src・embed）を消す。
// 見つけ方：項目の組み合わせを広く作り、保存 → 復元で、意味のある状態（正規形）が同じに戻るか。正規形は「見方は概念を選んでいるとき、
// カードは実験室のとき、実験室を開いていればタブは実験室」。既存との違い：e2e の「戻る」は分類の1つの流れだけを見る
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { TAB_IDS, fromUrl, toUrl, type UrlState } from "../../src/urlState";

const id = fc.constantFrom("stats2:TERM-binom", "stats2:TERM-poisson", "stats2:TERM-std", "stats2:EXP-binom-p");
const state: fc.Arbitrary<UrlState> = fc.record({
  sel: fc.option(id, { nil: null }),
  view: fc.constantFrom("around", "path", "all"),
  exp: fc.option(id, { nil: null }),
  q: fc.option(fc.constantFrom("stats2:binom-A-01", "stats2:binom-E-03"), { nil: null }),
  cards: fc.option(fc.constantFrom("b10_0.5_100_1", "b10_0.8_100_1~b10_0.5_100_1"), { nil: null }),
  group: fc.option(fc.constantFrom("確率分布", "検定", "*"), { nil: null }),
  layout: fc.constantFrom("grid", "list", "map"),
  tab: fc.constantFrom(...TAB_IDS),
  unit: fc.option(fc.constantFrom("stats2:U14", "stats2:U22"), { nil: null }),
  pick: fc.option(fc.constantFrom("stats2:TERM-binom", "stats2:TERM-std"), { nil: null }),
  book: fc.option(fc.constantFrom("toc", "CH-08"), { nil: null }),
  bsec: fc.option(fc.constantFrom("s-1", "s-4"), { nil: null }),
}) as fc.Arbitrary<UrlState>;
/** 意味のある状態（URL に書かない組み合わせを落とした形） */
const normal = (s: UrlState): UrlState => ({
  ...s,
  view: s.sel ? s.view : "all",
  layout: s.group ? s.layout : "grid", // 並べ方は分類を選んでいるとき（概念を選んでいても残す。戻る・進むで関係図のまま）
  q: s.exp ? s.q : null,
  cards: s.exp ? s.cards : null,
  tab: s.exp ? "lab" : s.tab,
  bsec: s.book ? s.bsec : null, // 節は章を開いているとき（stats2-course の issue 717）
});

describe("URL の状態：保存と復元は同じ定義で往復する", () => {
  it("どの組み合わせでも、保存 → 復元で同じ状態に戻る", () => {
    fc.assert(
      fc.property(state, (s) => {
        expect(fromUrl(toUrl(s, new URLSearchParams()))).toEqual(normal(s));
      }),
      { numRuns: 500 },
    );
  });
  it("ほかの項目（src・embed）は残し、昔の trace は消す", () => {
    const p = toUrl(
      normal({
        sel: null,
        view: "all",
        exp: null,
        q: null,
        cards: null,
        group: null,
        layout: "grid",
        tab: "explore",
        unit: null,
        pick: null,
        book: null,
        bsec: null,
      }),
      new URLSearchParams("src=sample/x.json&embed=1&trace=1"),
    );
    expect(p.get("src")).toBe("sample/x.json");
    expect(p.get("embed")).toBe("1");
    expect(p.has("trace")).toBe(false);
  });
});
