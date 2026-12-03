// データの記述統計（stats2-course の issue 673。データ構造と指標の実験室の前に、1か所にまとめた）。
// 手元のデータの性質（母集団の性質ではない）。教材の決め方に合わせる：
//   データの分散は n で割る（TERM-data-var）、不偏分散は n−1 で割る（TERM-unbvar）、
//   四分位数は小さい順に並べて半分ずつの中央値（n が奇数なら真ん中の値はどちらの半分にも入れない。TERM-quartile）、
//   変動係数は s÷x̄（s は不偏分散の平方根。TERM-cv）。
// 主張 ④-61〜68（stats2-course の content/claims.yaml）の性質を test/describe.test.ts で確かめる。

const need = (xs: readonly number[], n: number, what: string) => {
  if (xs.length < n) throw new RangeError(`${what}は ${n} 個以上のデータで決まる`);
  if (xs.some((x) => !Number.isFinite(x))) throw new RangeError("データは有限の数");
};

const sorted = (xs: readonly number[]) => [...xs].sort((a, b) => a - b);

/** 並べたデータの中央値（並べてあることを前提にする） */
const midOfSorted = (s: readonly number[]) => {
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
};

/** 平均 x̄＝Σx÷n */
export function dataMean(xs: readonly number[]): number {
  need(xs, 1, "平均");
  return xs.reduce((a, x) => a + x, 0) / xs.length;
}

/** 中央値：n が奇数なら (n＋1)/2 番目、偶数なら n/2 番目と n/2＋1 番目の平均 */
export function dataMedian(xs: readonly number[]): number {
  need(xs, 1, "中央値");
  return midOfSorted(sorted(xs));
}

/** 四分位数（教材の決め方：半分ずつの中央値）。n≧2 */
export function dataQuartiles(xs: readonly number[]): { q1: number; q2: number; q3: number } {
  need(xs, 2, "四分位数");
  const s = sorted(xs),
    n = s.length,
    h = Math.floor(n / 2);
  return { q1: midOfSorted(s.slice(0, h)), q2: midOfSorted(s), q3: midOfSorted(s.slice(n - h)) };
}

/** 偏差平方和 Σ(x−c)²（c を省くと平均のまわり） */
export function sumSqAbout(xs: readonly number[], c?: number): number {
  need(xs, 1, "偏差平方和");
  const m = c ?? dataMean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0);
}

/** ずれの絶対値の和 Σ|x−c| */
export function sumAbsAbout(xs: readonly number[], c: number): number {
  need(xs, 1, "ずれの絶対値の和");
  return xs.reduce((a, x) => a + Math.abs(x - c), 0);
}

/** データの分散（n で割る） */
export const dataVar = (xs: readonly number[]) => sumSqAbout(xs) / xs.length;
/** データの標準偏差 S（n で割る分散の平方根） */
export const dataSd = (xs: readonly number[]) => Math.sqrt(dataVar(xs));

/** 不偏分散 s²（n−1 で割る）。n≧2 */
export function unbVar(xs: readonly number[]): number {
  need(xs, 2, "不偏分散");
  return sumSqAbout(xs) / (xs.length - 1);
}
/** s（不偏分散の平方根）。n≧2 */
export const sampleSd = (xs: readonly number[]) => Math.sqrt(unbVar(xs));

/** 範囲（最大−最小） */
export function dataRange(xs: readonly number[]): number {
  need(xs, 1, "範囲");
  return Math.max(...xs) - Math.min(...xs);
}

/** 5つの数と柵（Q₁−1.5×IQR・Q₃＋1.5×IQR）・ひげの端（柵の内の最小・最大）・柵の外の値・平均。n≧2 */
export type Five = {
  min: number;
  max: number;
  q1: number;
  q2: number;
  q3: number;
  iqr: number;
  lo: number;
  hi: number;
  wlo: number;
  whi: number;
  out: number[];
  mean: number;
};
export function fiveNum(xs: readonly number[]): Five {
  const { q1, q2, q3 } = dataQuartiles(xs);
  const s = sorted(xs);
  const iqr = q3 - q1,
    lo = q1 - 1.5 * iqr,
    hi = q3 + 1.5 * iqr;
  const inside = s.filter((x) => x >= lo && x <= hi);
  return {
    min: s[0]!,
    max: s[s.length - 1]!,
    q1,
    q2,
    q3,
    iqr,
    lo,
    hi,
    wlo: inside[0]!,
    whi: inside[inside.length - 1]!,
    out: s.filter((x) => x < lo || x > hi),
    mean: dataMean(xs),
  };
}

/** 標準化した値 z＝(x−x̄)÷S（by: "S" はデータの標準偏差〔n で割る〕、"s" は不偏分散の平方根）。標準偏差が0 なら決まらない */
export function zScores(xs: readonly number[], by: "S" | "s" = "S"): number[] {
  const m = dataMean(xs),
    d = by === "S" ? dataSd(xs) : sampleSd(xs);
  if (!(d > 0)) throw new RangeError("標準偏差が0 なので z は決まらない（値が全部同じ）");
  return xs.map((x) => (x - m) / d);
}

/** 変動係数 s÷x̄（教材の決め方）。x̄＞0 のときだけ */
export function cvOf(xs: readonly number[]): number {
  const m = dataMean(xs);
  if (!(m > 0)) throw new RangeError("変動係数は平均が正のときだけ");
  return sampleSd(xs) / m;
}

/** グループを合わせた平均（個数で重みを付けた平均）とデータの分散（N で割る）＝中のばらつきの平均＋平均どうしのばらつき（④-66） */
export function pooledGroups(groups: readonly (readonly number[])[]): {
  n: number;
  mean: number;
  within: number;
  between: number;
  variance: number;
} {
  if (!groups.length) throw new RangeError("グループが1つもない");
  const ns = groups.map((g) => g.length),
    ms = groups.map((g) => dataMean(g)),
    vs = groups.map((g) => dataVar(g));
  const N = ns.reduce((a, k) => a + k, 0);
  const mean = ns.reduce((a, k, j) => a + k * ms[j]!, 0) / N;
  const within = ns.reduce((a, k, j) => a + k * vs[j]!, 0) / N;
  const between = ns.reduce((a, k, j) => a + k * (ms[j]! - mean) ** 2, 0) / N;
  return { n: N, mean, within, between, variance: within + between };
}

/** z の上限（④-68）：S で割ると √(n−1)、s で割ると (n−1)/√n */
export const zBound = (n: number, by: "S" | "s" = "S") => (by === "S" ? Math.sqrt(n - 1) : (n - 1) / Math.sqrt(n));
