// 図をつなげる（場面のモード link。教材の統計図ラボの link と同じ約束。stats2-course の issue 696）。
// 確かめる対象：1つの値を動かすと、平均・中央値・四分位数・外れ値・いちばん高い柱の階級が、教材の答えと同じに変わること。
// 想定する故障：動かしたあと並べ直さない（中央値が真ん中の位置でなくなる）・pick の「max」を読まない・階級の幅を読まない・
//   版が value を渡さないとき元の値を壊す。
// 見つけ方：教材の答え（20日の売上：中央値 26.5・Q₁ 21.5・Q₃ 32・外れ値 55 の1つ・いちばん高い柱 20〜30。
//   10番目に小さい値 26 を 40 にすると中央値 27.5〔教材の s1-link の答え〕・55 を 40 にすると外れ値 0）と比べる。
// 既存との違い：四分位数の求め方は engine の fiveNum のテスト、ヒストグラムの柱は draw.test。ここは場面が状態を数にする所。
import { describe, expect, it } from "vitest";
import { drawScene, sceneKeys } from "../src";

const stat = (d: ReturnType<typeof drawScene>, k: string) => d!.stats.find((s) => s.key === k)!.value;

describe("図をつなげる（link）", () => {
  it("20日の売上：中央値 26.5・Q₁ 21.5・Q₃ 32、55 は外れ値候補、いちばん高い柱は 20〜30", () => {
    const d = drawScene("link", { data: "sales", w: 10, pick: "max", value: 55 })!;
    expect(["median", "q1", "q3", "outliers", "modeClass"].map((k) => stat(d, k))).toEqual([
      "26.5",
      "21.5",
      "32",
      "1",
      "20〜30",
    ]);
    expect((d.view as { svg: string }).svg).toContain("<svg");
  });
  it("10番目に小さい値 26 を 40 にすると、並べ直して中央値は 27.5（教材の s1-link の答え）", () => {
    expect(stat(drawScene("link", { data: "sales", w: 10, pick: 9, value: 40 }), "median")).toBe("27.5");
  });
  it("最大の 55 を 40 にすると外れ値候補は 0、平均は 15÷20＝0.75 下がる。value がなければ元のデータ", () => {
    const a = drawScene("link", { data: "sales", w: 10, pick: 19 })!;
    const b = drawScene("link", { data: "sales", w: 10, pick: 19, value: 40 })!;
    expect([stat(a, "outliers"), stat(b, "outliers")]).toEqual(["1", "0"]);
    expect(Number(stat(a, "mean")) - Number(stat(b, "mean"))).toBeCloseTo(0.75, 9); // 15÷20
    expect(sceneKeys("link")).toEqual(expect.arrayContaining(["data", "w", "pick", "value"]));
  });
  // 渡辺さんのレビュー（2026-12-05。stats2-course の issue 708）：データの変化と見せ方の変化を分ける。
  // 想定する故障：階級の幅で平均・中央値・四分位数・外れ値を数え直してしまう（階級の代表値で求めるなど）。幅で変わってよいのは柱だけ
  it("階級の幅だけを変えると、平均・中央値・四分位数・外れ値は変わらず、いちばん高い柱の階級だけが変わる", () => {
    const at = (w: number) => drawScene("link", { data: "sales", w, pick: 19, value: 55 })!;
    const keep = ["mean", "median", "q1", "q3", "iqr", "outliers"];
    for (const w of [5, 20]) expect(keep.map((k) => stat(at(w), k))).toEqual(keep.map((k) => stat(at(10), k)));
    expect([stat(at(10), "modeClass"), stat(at(20), "modeClass")]).toEqual(["20〜30", "20〜40"]);
    // 図の字を行をまたいでつなげて見る（折り返しの位置は幅の見積もりで変わる。issue 945 の再審査 N4 で「（」の前で折るようにした）
    const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join("");
    expect(words((at(20).view as { svg: string }).svg)).toContain("柱の高さは度数（どの階級も幅 20）");
  });
});
