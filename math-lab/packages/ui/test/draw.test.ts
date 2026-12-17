// 確かめる対象：図を SVG の文字列で描く drawDist（stats2-course の issue 582 の D0。二項分布の棒）。
// 想定する故障：棒の高さが確率の比にならない（範囲の取り違え・kmin のずれ・最大で割らない）・強調する棒を取り違える・
//   page で色を変数にし忘れて暗い画面で読めない・file に変数が残って Notion の画像の色が消える・描けない設定を描いてしまう。
// 見つけ方：棒の高さの比を、テストの中で別に計算した二項確率（組合せを自分で数える）と比べる。色の付け方を2つの描き方で見る。
// 既存との違い：教材の figures.py の dist は Python で別に計算していた。ここは画面と教材の両方が使う1つの関数を確かめる。
// 検出の確かめ（2026-11-27）：棒の範囲を kmin から始めない形・page でも値の色にする形で、それぞれ落ちることを見た
import { describe, expect, it } from "vitest";
import { CAT_COLORS, canDrawDist, drawData, drawDist, five } from "../src/draw";
import { wrap } from "../src/draw/svg";

const comb = (n: number, k: number) => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};
const bars = (svg: string) =>
  [
    ...svg.matchAll(
      /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" rx="3"[^>]*(?:fill="([^"]+)"|style="fill:([^"]+)")/g,
    ),
  ].map((m) => ({ h: Number(m[1]), color: m[2] ?? m[3]! }));

describe("drawDist（二項分布の棒）", () => {
  it("棒の高さは確率の比（kmin・kmax の範囲）", () => {
    const n = 12,
      p = 0.35,
      kmin = 2,
      kmax = 9;
    const b = bars(drawDist({ family: "binom", n, p, kmin, kmax }));
    const pr = Array.from(
      { length: kmax - kmin + 1 },
      (_, i) => comb(n, kmin + i) * p ** (kmin + i) * (1 - p) ** (n - kmin - i),
    );
    expect(b).toHaveLength(pr.length);
    const top = Math.max(...pr);
    // 座標は小数1桁で書くので、最大の棒の高さ（約146）に対し 0.1 の丸めを許す
    b.forEach((x, i) => expect(Math.abs(x.h / Math.max(...b.map((y) => y.h)) - pr[i]! / top)).toBeLessThan(0.002));
  });
  it("強調する棒だけ強調の色。file は値、page は変数（値は予備）", () => {
    const file = bars(drawDist({ family: "binom", n: 4, p: 0.25, highlight: [1] }));
    expect(file.map((x) => x.color)).toEqual(["#9dbfe8", "#b86e00", "#9dbfe8", "#9dbfe8", "#9dbfe8"]);
    const page = drawDist({ family: "binom", n: 4, p: 0.25, highlight: [1] }, "page");
    expect(bars(page)[1]!.color).toBe("var(--data-hi, #b86e00)");
    expect(page).not.toMatch(/fill="#/);
    expect(drawDist({ family: "binom", n: 4, p: 0.25 })).not.toMatch(/var\(--/);
  });
  it("描ける設定だけを描く（重ねる分布・帯・境目は、まだ教材の Python で描く）", () => {
    expect(canDrawDist({ family: "binom", n: 4, p: 0.3 })).toBe(true);
    expect(canDrawDist({ family: "binom", n: 4, p: 0.3, overlay: { family: "normal" } })).toBe(false);
    expect(canDrawDist({ family: "poisson", lam: 2 })).toBe(false); // 上限のない分布は kmax が要る
    expect(canDrawDist({ family: "poisson", lam: 2, kmax: 6 })).toBe(true);
  });
});

// 確かめる対象：D1（stats2-course #577）で足した離散の分布。想定する故障：分布ごとの確率の取り違え（超幾何の当たりと全部の入れ違い・
// 幾何の始まりを0にする・負の二項の r の使い忘れ）・期待値の▲の値の取り違え。見つけ方：棒の高さの比と横軸の始まり・期待値の文字を、
// テストの中で別に数えた確率（組合せ・階乗を自分で数える）と比べる。検出の確かめ（2026-11-27）：幾何の始まりを0にすると落ちる
describe("drawDist（D1：離散の分布）", () => {
  const fact = (k: number) => (k <= 1 ? 1 : k * fact(k - 1));
  const cases: [string, Parameters<typeof drawDist>[0], [number, number][], string][] = [
    [
      "ベルヌーイ",
      { family: "bernoulli", p: 0.3 },
      [
        [0, 0.7],
        [1, 0.3],
      ],
      "期待値 0.3",
    ],
    [
      "ポアソン",
      { family: "poisson", lam: 2, kmax: 6 },
      Array.from({ length: 7 }, (_, k) => [k, (Math.exp(-2) * 2 ** k) / fact(k)] as [number, number]),
      "期待値 2",
    ],
    [
      "幾何（1回目の成功が k 回目）",
      { family: "geom", p: 0.3, kmax: 10 },
      Array.from({ length: 10 }, (_, i) => [i + 1, 0.7 ** i * 0.3] as [number, number]),
      "期待値 3.33",
    ],
    [
      "負の二項（3回目の成功が k 回目）",
      { family: "geom", p: 0.3, r: 3, kmax: 20 },
      Array.from({ length: 18 }, (_, i) => [i + 3, comb(i + 2, 2) * 0.3 ** 3 * 0.7 ** i] as [number, number]),
      "期待値 10",
    ],
    [
      "超幾何（20個中6個が当たり、5個取る）",
      { family: "hyper", N: 20, K: 6, n: 5 },
      Array.from({ length: 6 }, (_, k) => [k, (comb(6, k) * comb(14, 5 - k)) / comb(20, 5)] as [number, number]),
      "期待値 1.5",
    ],
  ];
  for (const [name, sp, pr, mean] of cases)
    it(name, () => {
      const svg = drawDist(sp);
      const b = bars(svg);
      expect(b).toHaveLength(pr.length);
      const top = Math.max(...pr.map((q) => q[1])),
        hmax = Math.max(...b.map((y) => y.h));
      b.forEach((x, i) => expect(Math.abs(x.h / hmax - pr[i]![1] / top)).toBeLessThan(0.002));
      expect(svg).toMatch(new RegExp(`>${pr[0]![0]}<`)); // 横軸の始まり
      expect(svg).toContain(mean);
    });
});

// 確かめる対象：D2（stats2-course #577）の連続の分布の曲線 drawCurve（drawDist から呼ぶ）。
// 想定する故障：密度の式の取り違え（t の自由度・F の分子と分母・指数の λ と 1/λ）・横軸の写し方のずれ・平均の▲の値の取り違え・
//   描けない設定（帯・正規でない重ね）を描いてしまう。
// 見つけ方：曲線の点の高さの比を、テストの中で別に書いた密度（コーシー＝t(1)、e^{−x/2}/2＝χ²(2)、1/(1+x)²＝F(2, 2) など
//   閉じた形の式）と比べ、横軸の位置から x を逆に求める。検出の確かめ（2026-11-27）：F の d1・d2 を入れ違えると落ちる
describe("drawDist（D2：連続の分布の曲線）", () => {
  const curve = (svg: string) => {
    const m = svg.match(/<path d="M([^"]+)" fill="none"[^>]*stroke-width="2.2"/)!;
    return m[1]!.split(" L").map((p) => p.split(",").map(Number) as [number, number]);
  };
  const cases: [string, Parameters<typeof drawDist>[0], (x: number) => number, string | null][] = [
    [
      "正規",
      { family: "normal", mu: 100, sigma: 10, ticks: [70, 130, 10] },
      (x) => Math.exp(-(((x - 100) / 10) ** 2) / 2),
      "平均 100",
    ],
    ["一様", { family: "uniform", a: 2, b: 6, ticks: [0, 8, 2] }, (x) => (x >= 2 && x <= 6 ? 1 : 0), "平均 4"],
    ["指数", { family: "expo", lam: 0.5, ticks: [0, 10, 2] }, (x) => Math.exp(-0.5 * x), "平均 2"],
    ["t(1)（コーシー）", { family: "t", df: 1, ticks: [-4, 4, 2] }, (x) => 1 / (1 + x * x), null],
    ["χ²(2)", { family: "chi2", df: 2, ticks: [0, 10, 2] }, (x) => Math.exp(-x / 2), "平均 2"],
    ["F(2, 3)", { family: "f", d1: 2, d2: 3, ticks: [0, 6, 2] }, (x) => (1 + (2 * x) / 3) ** -2.5, "平均 3"],
  ];
  for (const [name, sp, dens, mean] of cases)
    it(name, () => {
      const svg = drawDist(sp);
      const pts = curve(svg);
      const [lo, hi] = (sp as { ticks: number[] }).ticks as [number, number];
      const base = Number(svg.match(/<line x1="20" y1="([\d.]+)" x2="340"/)![1]); // 横軸の線
      const xs = pts.map(([px]) => lo + ((px - 20) / 320) * (hi - lo));
      const want = xs.map(dens),
        wmax = Math.max(...want);
      const got = pts.map(([, py]) => base - py),
        gmax = Math.max(...got);
      // 座標は小数1桁なので、高さ約150に対し 0.1 の丸めを許す。一様の段の縁は x の丸めで両側に分かれるので外す
      got.forEach((h, i) => {
        if (name === "一様" && Math.abs(xs[i]! - 2) < 0.05) return;
        if (name === "一様" && Math.abs(xs[i]! - 6) < 0.05) return;
        expect(Math.abs(h / gmax - want[i]! / wmax), `${name} x=${xs[i]!.toFixed(2)}`).toBeLessThan(0.003);
      });
      if (mean) expect(svg).toContain(mean);
      else expect(svg).not.toContain("平均"); // t(1) は平均がない
    });
  it("塗る範囲・点線の目印・重ねる正規分布を描き、描けない設定は断る", () => {
    const svg = drawDist({
      family: "t",
      df: 4,
      ticks: [-4, 4, 2],
      mark_mean: false,
      shade: [{ outside: [-2.776, 2.776], label: "両側 5%" }],
      marks: [{ x: 2.776, label: "t(4) 2.776" }],
      overlay: { family: "normal", mu: 0, sigma: 1, label: "標準正規分布" },
      label: "t(4)",
    });
    expect(svg.match(/fill-opacity="0.55"/g)).toHaveLength(2); // 両裾
    expect(svg).toContain("t(4) 2.776");
    expect(svg).toContain('stroke-dasharray="4 3"/>'); // 重ねる曲線
    expect(svg).toContain("標準正規分布");
    expect(canDrawDist({ family: "normal", mu: 0, sigma: 1 })).toBe(false); // ticks がない
    expect(canDrawDist({ family: "normal", mu: 0, sigma: 1, ticks: [-3, 3, 1], band: 2 })).toBe(false);
    expect(canDrawDist({ family: "t", df: 4, ticks: [-4, 4, 2], overlay: { family: "t", df: 9 } })).toBe(false);
    expect(canDrawDist({ family: "xbar_expo", mu: 5, n: 5, ticks: [0, 25, 5] })).toBe(false);
  });
});

// 確かめる対象：D3a（stats2-course #577）のデータの図。想定する故障：四分位数の求め方が教材と違う（中央値を半分に入れる・入れない）・
//   柵の外の判定のずれ・ヒストグラムの階級の端（下限を含み上限を含まない）の取り違え・最頻値が2つのときに1本しか引かない。
// 見つけ方：教材の問題の答え（U06-011 の Q₁＝2・Q₃＝4・外れ値17、U06-031 の 12〜19 分・95分）と同じ数になるかを見る。
//   ヒストグラムは棒の高さの比を、テストの中で数えた度数と比べる。検出の確かめ（2026-11-27）：five の上半分を s.slice(h) にすると落ちる
describe("drawData（D3a：データの図）", () => {
  it("四分位数と柵は教材の答えと同じ", () => {
    const a = five([1, 1, 2, 2, 2, 3, 3, 4, 5, 17]);
    expect([a.q1, a.q2, a.q3, a.iqr, a.out]).toEqual([2, 2.5, 4, 2, [17]]);
    const b = five([10, 12, 12, 15, 15, 15, 18, 20, 95]);
    expect([b.q1, b.q2, b.q3, b.out, b.whi]).toEqual([12, 15, 19, [95], 20]);
    expect(
      drawData({ type: "boxplot", rows: [{ data: [10, 12, 12, 15, 15, 15, 18, 20, 95] }], fence: true, step: 10 }),
    ).toContain("外れ値候補：95");
  });
  it("ヒストグラムの棒は度数の比（階級は下限を含み上限を含まない）", () => {
    const data = [12, 15, 18, 19, 20, 21, 22, 29, 30, 30, 31, 55];
    const svg = drawData({ type: "hist", data, start: 10, width: 10 });
    const hs = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" rx="0"/g)].map((m) =>
      Number(m[1]),
    );
    const want = [4, 4, 3, 0, 1]; // 10〜20：12,15,18,19／20〜30：20,21,22,29／30〜40：30,30,31／40〜50：なし／50〜60：55
    expect(hs).toHaveLength(5);
    hs.forEach((h, i) => expect(Math.abs(h / Math.max(...hs) - want[i]! / 4)).toBeLessThan(0.002));
  });
  // 確かめる対象：度数密度の行で、丸めて値が変わる高さは「≒」、割り切れる高さは「＝」。
  // 想定する故障：7÷30＝0.233 のように、丸めた値を等号で結ぶ（0.233×30 は 7 にならない。stats2-course の第7章の G4 の R7-G4-01）
  it("度数密度：丸めて変わる高さは ≒、割り切れる高さは ＝", () => {
    const svg = drawData({
      type: "hist",
      classes: [
        [10, 20, 4],
        [30, 60, 7],
      ],
      density: true,
    });
    expect(svg).toContain("度数4÷幅10＝高さ0.4");
    expect(svg).toContain("度数7÷幅30≒高さ0.233");
  });
  it("代表値の位置：最頻値が2つなら2本、凡例に数", () => {
    const svg = drawData({ type: "centers", data: [1, 2, 2, 3, 4, 4, 9], ticks: [0, 5, 10] });
    expect(svg).toContain("平均 3.57");
    expect(svg).toContain("中央値 3");
    expect(svg.match(/最頻値 [24]</g)).toHaveLength(2);
  });
});

// 確かめる対象：代表値の位置の、凡例と横軸の名前の重なり（2026-11-27 に暗い画面の見本で、横軸の名前が最後の凡例に重なっていた。
// 教材の FIG-U06-concept も同じ）。見つけ方：横軸の名前の字の下（y）が、最後の凡例の字の下より 12 以上下にあるか
it("代表値の位置：横軸の名前が凡例に重ならない", () => {
  const svg = drawData({ type: "centers", data: [10, 10, 10, 30], lo: 0, hi: 40, axis_label: "売上（万円）" });
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)].map(
    (m) => [Number(m[1]), m[2]] as const,
  );
  const legend = Math.max(...ys.filter(([, t]) => /^(平均|中央値|最頻値) /.test(t)).map(([y]) => y));
  const label = ys.find(([, t]) => t === "売上（万円）")![0];
  expect(label - legend).toBeGreaterThanOrEqual(12);
});

// 確かめる対象：D3b（stats2-course #577）の散布図と折れ線。想定する故障：回帰直線・共分散・平方和の計算の取り違え（n と n−1、
//   SST と SSE の入れ違い）・幾何平均の率の取り違え・長い横軸の名前が図の外に出る（教材の FIG-U30-adjr2 で起きていた）。
// 見つけ方：教材の例題の答え（広告回数と来店者数：平均の点 (3, 5)・偏差の積の和 9・共分散 2.25、SST 10・SSE 1.9・R² 0.81、
//   r 0.9）と同じ数が図に出るか、折れ線の名前の字が図の幅に収まるかを見る。検出の確かめ（2026-11-27）：unbiased で n で割ると落ちる
describe("drawData（D3b：散布図・折れ線）", () => {
  const P: [number, number][] = [
    [1, 3],
    [2, 5],
    [3, 4],
    [4, 6],
    [5, 7],
  ];
  const ax = { x: { label: "x", lo: 1, hi: 5, step: 1 }, y: { label: "y", lo: 3, hi: 7, step: 1 } };
  // 図の中の字を、折り返しをつないで1つの文にする
  const words = (svg: string) => [...svg.matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1]).join("");
  it("散布図の数は例題の答えと同じ", () => {
    expect(words(drawData({ type: "scatter", show: "cov", unbiased: true, points: P, ...ax }))).toContain(
      "平均の点（3, 5）・偏差の積の和 9・共分散（n−1 で割る）2.25",
    );
    const r = words(drawData({ type: "scatter", show: "resid", r2: true, points: P, ...ax }));
    expect(r).toContain("2乗の和 10");
    expect(r).toContain("2乗の和 1.9");
    expect(r).toContain("R²＝1−SSE÷SST＝0.81、相関係数 r＝0.9 の2乗と同じ");
  });
  // 移動平均の語の図（stats2-course issue 577）：中央3点の値が例（33・36・38）と同じで、窓がはみ出す端の時点を描かない。
  // 想定する故障：窓の位置のずれ（後方移動平均になる）・端に NaN の点や 0 を描く
  it("折れ線：中央移動平均は例の値で、端の時点は描かない", () => {
    const svg = drawData({ type: "line", series: [{ label: "来店客数", values: [30, 36, 33, 39, 42] }], ma: 3 });
    expect(words(svg)).toContain("中央3点移動平均");
    const lines = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1]!.split(" ").length);
    expect(lines).toEqual([5, 3]);
    expect(svg).not.toContain("NaN");
    const labels = [...svg.matchAll(/font-weight="bold"[^>]*>([\d.]+)<\/text>/g)].map((m) => m[1]);
    expect(labels).toEqual(["30", "36", "33", "39", "42", "33", "36", "38"]);
    // 同じ時点の2つの点（4週目の 39 と 38）の字は、高い方を上・低い方を下に出して重ねない（2026-11-28 に重なった）
    const yOf = (t: string) =>
      [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*font-weight="bold"[^>]*>([\d.]+)<\/text>/g)]
        .filter((m) => m[2] === t)
        .map((m) => Number(m[1]));
    expect(yOf("38")[0]! - yOf("39")[0]!).toBeGreaterThan(14);
  });
  // 低い線の字を下に出しても横軸の名前に重ねない（FIG-U31-error で 1.25・0.5 が横軸の「1600人」「1万人」に重なった。2026-11-28）。
  // 想定する故障：重ならないのに低い方の字を必ず下にする。見つけ方：遠く離れた2本の線の下の線の字が、横軸の線より上にある
  it("折れ線：離れた線の字は点の上のまま（横軸の名前に重ねない）", () => {
    const svg = drawData({
      type: "line",
      labels: ["100人", "400人", "1600人", "1万人"],
      series: [
        { label: "総合", values: [11.2, 10.3, 10.1, 10] },
        { label: "標準誤差", values: [5, 2.5, 1.25, 0.5] },
      ],
    });
    const base = Number(/<line x1="16" y1="([\d.]+)" x2="344"/.exec(svg)![1]);
    const y05 = Number(
      new RegExp('<text x="[\\d.]+" y="([\\d.]+)"[^>]*font-weight="bold"[^>]*>0\\.5</text>').exec(svg)![1],
    );
    expect(y05).toBeLessThan(base);
  });
  // 確かめる対象：2つの図の目盛りをそろえる max と、基準の点線 ref（指数の 100。stats2-course の issue 780 の R6-20）。
  // 想定する故障：max が効かず図ごとに縦の範囲が値に合わせて変わる（同じ 100 が違う高さに出て、基準の付け替えを見比べられない）・
  //   ref の線が値の範囲の外で描かれない。見つけ方：値の範囲の違う2つの図で、100 の点線の高さが同じかを読む
  // 確かめる対象：同じ値の区間で、先の線があとの線に隠れない（太さの入れ子。stats2-course の issue 780 の R6-R3-08）と、
  //   基準の点線に値の字が乗らない（R6-R3-09）。
  // 想定する故障：全部の線が同じ太さで、あとの線が先の線を覆う（A店の線が3月まで見えなかった）・点線の高さの点の字が点線に重なる。
  // 見つけ方：線の太さを順に読む（先が太い）。点線の高さにある点の値の字が、点の下にある
  it("折れ線：先の線ほど太く、基準の点線の上の点の字は下に出す", () => {
    const svg = drawData({
      type: "line",
      series: [
        { label: "A", values: [80, 100, 120, 100] },
        { label: "B", values: [80, 100, 120, 160] },
      ],
      zero: true,
      max: 220,
      ref: 100,
    });
    const widths = [...svg.matchAll(/<polyline [^>]*stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(widths[0]).toBeGreaterThan(widths[1]!);
    // 重ならない線は同じ太さ（R6-R4-01：金額の図で、離れた2本のうち先の線だけが太く、強調に見えた）
    const apart = drawData({
      type: "line",
      series: [
        { label: "A", values: [400, 500, 600, 500] },
        { label: "B", values: [100, 125, 150, 200] },
      ],
      zero: true,
    });
    const w2 = [...apart.matchAll(/<polyline [^>]*stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(w2[0]).toBe(w2[1]);
    const refY = Number(/<line x1="16" y1="([\d.]+)" x2="344"[^>]*stroke-dasharray="3 3"/.exec(svg)![1]);
    for (const m of svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*font-weight="bold"[^>]*>(\d+)<\/text>/g))
      expect(
        refY >= Number(m[1]) - 13 && refY <= Number(m[1]) + 2,
        `値 ${m[2]} の字（基線 ${m[1]}・高さ約12）が点線 ${refY} に重なる`,
      ).toBe(false);
  });
  it("折れ線：max をそろえると、値の違う2つの図で基準の100が同じ高さ", () => {
    const refY = (svg: string) =>
      Number(/<line x1="16" y1="([\d.]+)" x2="344"[^>]*stroke-dasharray="3 3"/.exec(svg)![1]);
    const a = drawData({
      type: "line",
      series: [{ label: "A", values: [100, 125, 150, 125] }],
      zero: true,
      max: 220,
      ref: 100,
    });
    const b = drawData({
      type: "line",
      series: [{ label: "A", values: [80, 100, 120, 100] }],
      zero: true,
      max: 220,
      ref: 100,
    });
    expect(refY(a)).toBeCloseTo(refY(b), 5);
    const c = drawData({ type: "line", series: [{ label: "A", values: [80, 100, 120, 100] }], zero: true, ref: 100 });
    expect(refY(c)).not.toBeCloseTo(refY(a), 0); // max なしなら値に合わせて変わる（max が効いていることの対照）
    expect(words(a)).toContain("基準の値（100）"); // 何の線かは凡例に（線の上の字は点の値と重なった）
  });
  it("折れ線：幾何平均の率と、長い横軸の名前が図に収まる", () => {
    expect(words(drawData({ type: "line", series: [{ label: "実際", values: [80, 100, 90] }], geom: true }))).toContain(
      "毎期 1.0607倍（＋6.07%）", // 倍率は小数第4位まで（本文の 1.0607。stats2-course の issue 780 の R6-22）
    );
    const svg = drawData({
      type: "line",
      labels: ["A（説明変数2つ）", "B（説明変数5つ）"],
      series: [{ label: "R²", values: [0.6, 0.65] }],
    });
    for (const m of svg.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([AB]（[^<]+)<\/text>/g)) {
      const x = Number(m[1]),
        w = [...m[3]!].reduce((t, ch) => t + (ch.charCodeAt(0) < 0x2000 ? 0.6 : 1), 0) * 11.5;
      const [l, r] = m[2] === "start" ? [x, x + w] : m[2] === "end" ? [x - w, x] : [x - w / 2, x + w / 2];
      expect(l).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(360);
    }
  });
});

// 確かめる対象：分類の量と割合の図（stats2-course の issue 696）：棒グラフ・帯グラフ・円グラフ。
// 想定する故障：円の中心角が割合にならない（合計で割り忘れ・度とラジアンの取り違え）・帯の幅が行の合計でなく全体の合計で割られる・
//   円と帯で同じ分類の色が違う（並べて比べられない）・帯の割合の字が棒の比とずれる・棒の高さが量の比にならない。
// 見つけ方：扇形の端の点から中心角を測り直して割合と比べる（テストの中で atan2 で別に求める）。帯の幅と色を行ごとに読む。
// 既存との違い：ヒストグラム（量の階級）の棒と違い、分類の棒・割合の図を確かめる。
describe("drawData（分類の量と割合：棒・帯・円）", () => {
  // 確かめる対象：分類の色の並び。想定する故障：強調の色（data-hi）を分類に使い、同じ節の「注目する値」と同じ色になる
  // （stats2-course の issue 944 の R04・BLKB-17）・色が重なって隣の分類と見分けられない。
  // 検出の確かめ（2026-12-17）：並びに data-hi を戻すと落ちることを見た
  it("分類の色に強調の色を使わず、5つまで重ならない", () => {
    expect(CAT_COLORS).not.toContain("data-hi");
    expect(new Set(CAT_COLORS).size).toBe(CAT_COLORS.length);
    expect(CAT_COLORS.length).toBeGreaterThanOrEqual(5);
  });
  const parts: [string, number][] = [
    ["食品", 45],
    ["日用品", 25],
    ["衣料", 15],
    ["家電", 10],
    ["その他", 5],
  ];
  it("円グラフの中心角は割合（12時から時計回り）、割合の字も同じ", () => {
    const svg = drawData({ type: "pie", parts, unit: "人" });
    const arcs = [
      ...svg.matchAll(/<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+) A[\d.]+ [\d.]+ 0 [01] 1 ([\d.]+) ([\d.]+) Z"/g),
    ];
    expect(arcs).toHaveLength(5);
    const ang = (cx: number, cy: number, x: number, y: number) => {
      const a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90; // 12時を 0°
      return (a + 360) % 360;
    };
    arcs.forEach((m, j) => {
      const [cx, cy, x0, y0, x1, y1] = m.slice(1, 7).map(Number) as number[];
      let d = ang(cx!, cy!, x1!, y1!) - ang(cx!, cy!, x0!, y0!);
      if (d <= 0) d += 360;
      expect(Math.abs(d - (parts[j]![1] / 100) * 360)).toBeLessThan(0.6);
    });
    expect(svg).toContain("食品 45人（45%）");
    expect(svg).toContain("全体 100人");
    expect(
      drawData({
        type: "pie",
        parts: [
          ["A", 1],
          ["B", 2],
        ],
      }),
    ).toContain(">67%<");
  });
  it("帯は行ごとの合計で割った割合の幅。円と帯で同じ分類は同じ色", () => {
    const svg = drawData(
      {
        type: "bands",
        rows: [
          ["今年", [45, 25, 15, 10, 5]],
          ["去年", [30, 30, 20, 10, 10]],
        ],
        cats: parts.map(([n]) => n),
        total: false,
      },
      "page",
    );
    const segs = [
      ...svg.matchAll(
        /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="30" rx="0" style="fill:var\(--([\w-]+)/g,
      ),
    ].map((m) => ({ y: Number(m[2]), w: Number(m[3]), color: m[4] }));
    expect(segs).toHaveLength(10);
    const row0 = segs.filter((s) => s.y === segs[0]!.y);
    const sum = row0.reduce((a, s) => a + s.w, 0);
    expect(Math.abs(row0[0]!.w / sum - 0.45)).toBeLessThan(0.002);
    const pie = drawData({ type: "pie", parts }, "page");
    const pieColors = [...pie.matchAll(/<path [^>]*style="fill:var\(--([\w-]+)/g)].map((m) => m[1]);
    expect(row0.map((s) => s.color)).toEqual(pieColors);
    expect(new Set(pieColors).size).toBe(5); // 5つの分類はどれも違う色（色を4つで回すと1番目と5番目が同じになる）
    expect(svg).not.toContain('stroke-dasharray="4 3"'); // 全体の帯がないときは区切りの点線を引かない
  });
  it("棒の高さは量の比、最大÷最小の倍率", () => {
    const svg = drawData({
      type: "bars",
      bars: [
        ["A", 20],
        ["B", 40],
        ["C", 10],
      ],
      unit: "冊",
      mark_extremes: true,
    });
    const hs = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" rx="3"/g)].map((m) =>
      Number(m[1]),
    );
    expect(hs.map((h) => Math.round((h / hs[1]!) * 100))).toEqual([50, 100, 25]);
    expect(svg).toContain("最大 40冊 ÷ 最小 10冊 ≒ 4.0倍");
  });
});

// 確かめる対象：図の字の折り返し（wrap）。想定する故障：行頭に来た閉じ括弧を前の行に戻して、図の右へはみ出す（第7章の帯の
// 「…100%）」が切れた）・語の途中で折る（第11章の帯の「帯の長／さ」）。stats2-course の issue 945 の再審査 N4。
// 見つけ方：公開した2つの説明の行を、図と同じ幅・大きさで折り、各行の幅と折れた所を見る。
// 検出の確かめ（2026-12-17）：前の折り方（閉じ括弧を前の行へ戻す・区切りを探さない）に戻すと、2つとも落ちることを見た
describe("wrap（図の字の折り返し）", () => {
  const w = (t: string) => [...t].reduce((s, ch) => s + (ch.codePointAt(0)! < 0x2000 ? 0.55 : 1), 0) * 12.5;
  it("どの行も幅を越えない（閉じ括弧を前の行へ戻さない）", () => {
    for (const t of [
      "全体の大きさ：A店40人、B店90人（帯の長さはどちらも100%）",
      "年代ごとの人数：20代50人・40代100人・60代50人（帯の長さはどれも100%）",
    ])
      for (const l of wrap(t, 344, 12.5)) expect(w(l), l).toBeLessThanOrEqual(344);
  });
  it("閉じ括弧を次の行へ送るとき、英数字の並び（100%）を割らない", () => {
    const ls = wrap("全体の大きさ：A店40人、B店90人（帯の長さはどちらも100%）", 344, 12.5);
    expect(ls.some((l) => l.includes("100%"))).toBe(true);
  });
  it("近くに語の区切りがあれば、そこで折る", () => {
    const ls = wrap("年代ごとの人数：20代50人・40代100人・60代50人（帯の長さはどれも100%）", 344, 12.5);
    expect(ls[ls.length - 1]).toBe("（帯の長さはどれも100%）");
  });
});
