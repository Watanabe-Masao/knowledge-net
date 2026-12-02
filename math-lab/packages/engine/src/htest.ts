// 仮説検定の実験（仮説検定の実験室。stats2-course の issue 609。渡辺さん 2026-12-02）：
// 1回の検定＝標本 n 個を取り、σ を知っている z 検定（両側、有意水準 α）をする。何回もくり返して、
// 検定統計量 z・p 値・棄却したかを数える。画面を持たない純粋関数。
import { normalCdf, normalQuantile } from "./lab";
import { normal, type Random } from "./random";

/** 検定の起き方。
 *  mu0：帰無仮説の平均。mu：本当の平均。sigma：1つの値の標準偏差（検定はこれを知っているとして使う）。n：1回の標本の大きさ。alpha：有意水準（両側）。
 *  lotSd：反例。1回の検定の n 個が同じロットから来て、ロットのずれ L～N(0, lotSd²) をみな共有する。
 *    1つの値の分布は N(mu, sigma²) のまま（ロットの中のばらつきを √(sigma²−lotSd²) にする）。崩すのは「n 個が独立」だけ。
 *  tests：1回に検定する項目の数（多重比較）。項目どうしは独立で、どれも同じ起き方。adjust：ボンフェローニ（α÷tests で検定する）。
 *  mix：本当にずれている（mu の）機械の割合。残りは mu0 のまま。0 か省略なら、どの回も mu。 */
export type TestSpec = {
  mu0: number;
  mu: number;
  sigma: number;
  n: number;
  alpha: number;
  lotSd?: number;
  tests?: number;
  adjust?: boolean;
  mix?: number;
};

/** 母数が範囲の中か（外なら理由） */
export function checkTest(s: TestSpec): string | undefined {
  if (!Number.isInteger(s.n) || s.n < 1) return "標本の大きさ n は1以上の整数";
  if (!(s.sigma > 0) || !Number.isFinite(s.sigma)) return "標準偏差 σ は0より大きい";
  if (!(s.alpha > 0 && s.alpha < 1)) return "有意水準 α は 0 より大きく 1 より小さい";
  if (s.lotSd !== undefined && !(s.lotSd >= 0 && s.lotSd < s.sigma)) return "ロットのずれの標準偏差は 0 以上 σ 未満";
  if (s.tests !== undefined && (!Number.isInteger(s.tests) || s.tests < 1)) return "項目の数は1以上の整数";
  if (s.mix !== undefined && !(s.mix >= 0 && s.mix <= 1)) return "ずれている割合は 0〜1";
  return undefined;
}

const guard = (s: TestSpec) => {
  const e = checkTest(s);
  if (e) throw new Error(e);
};

/** 1項目の検定で使う有意水準（ボンフェローニなら α÷項目の数） */
export const levelOf = (s: TestSpec) => (s.adjust ? s.alpha / (s.tests ?? 1) : s.alpha);

/** 両側の p 値 2Φ(−|z|) */
export const pValue = (z: number) => 2 * normalCdf(-Math.abs(z));

/** 1項目の検定の結果 */
export type TestOne = { xbar: number; z: number; p: number; reject: boolean; shifted: boolean };

/** 1回の検定（tests 項目）。mix があれば、この回の機械がずれているかを先に1回引く（どの項目も同じ機械） */
export function testOnce(rng: Random, s: TestSpec): TestOne[] {
  guard(s);
  const shifted = s.mix === undefined ? true : rng.next() < s.mix;
  const mu = shifted ? s.mu : s.mu0;
  const se = s.sigma / Math.sqrt(s.n);
  const inSd = Math.sqrt(s.sigma ** 2 - (s.lotSd ?? 0) ** 2);
  const crit = normalQuantile(1 - levelOf(s) / 2);
  return Array.from({ length: s.tests ?? 1 }, () => {
    const lot = s.lotSd ? s.lotSd * normal(rng) : 0;
    let sum = 0;
    for (let i = 0; i < s.n; i++) sum += mu + lot + inSd * normal(rng);
    const xbar = sum / s.n;
    const z = (xbar - s.mu0) / se;
    return { xbar, z, p: pValue(z), reject: Math.abs(z) > crit, shifted };
  });
}

/** 本当の平均が m のとき、1項目が棄却される確率（正確）。
 *  z＝(X̄−mu0)/(σ/√n) は N(d, k²) に従う：d＝(m−mu0)√n/σ、k²＝Var(X̄)÷(σ²/n)。独立なら k＝1、ロットを共有すると Var(X̄)＝τ²＋(σ²−τ²)/n。
 *  棄却＝P(|z|＞c)＝Φ((−c−d)/k)＋Φ((d−c)/k)、c＝z_{level/2} */
export function rejectProbAt(s: TestSpec, m: number): number {
  guard(s);
  const d = ((m - s.mu0) * Math.sqrt(s.n)) / s.sigma;
  const tau2 = (s.lotSd ?? 0) ** 2;
  const k = Math.sqrt((tau2 + (s.sigma ** 2 - tau2) / s.n) / (s.sigma ** 2 / s.n));
  const c = normalQuantile(1 - levelOf(s) / 2);
  return normalCdf((-c - d) / k) + normalCdf((d - c) / k);
}

/** 1項目が棄却される確率（mix があれば、ずれている機械とずれていない機械を合わせた全体） */
export function rejectProb(s: TestSpec): number {
  const p1 = rejectProbAt(s, s.mu);
  if (s.mix === undefined) return p1;
  return s.mix * p1 + (1 - s.mix) * rejectProbAt(s, s.mu0);
}

/** 1回（tests 項目）のうち、どれか1つでも棄却される確率。項目どうしは独立なので 1−(1−q)^tests */
export function anyRejectProb(s: TestSpec): number {
  return 1 - (1 - rejectProb(s)) ** (s.tests ?? 1);
}

/** 棄却された回のうち、本当はずれていない（H₀ が正しい）回の割合（mix がある起き方）。
 *  (1−π)·P(棄却｜H₀)÷{(1−π)·P(棄却｜H₀)＋π·P(棄却｜mu)}（条件付き確率の定義） */
export function falseShareAmongRejected(s: TestSpec): number {
  if (s.mix === undefined) throw new Error("ずれている割合 mix がない");
  const a = (1 - s.mix) * rejectProbAt(s, s.mu0),
    b = s.mix * rejectProbAt(s, s.mu);
  return a / (a + b);
}

/** H₀ が正しく独立なとき、p 値が q 以下になる確率（一様分布なので q。両側の z 検定でちょうど） */
export const pBelowUnderH0 = (q: number) => Math.min(1, Math.max(0, q));

/** ずれ delta を、有意水準 alpha（両側）・検出力 power で見つけるのに要る標本の大きさ（近似 n＝((z_{α/2}＋z_β)σ/δ)² を切り上げ。
 *  反対側の裾 Φ(−d−c) を落とした近似なので、切り上げた n で正確な検出力が power 以上かを rejectProbAt で確かめて返す） */
export function nForPower(delta: number, sigma: number, alpha: number, power: number): number {
  if (!(delta !== 0) || !(sigma > 0) || !(alpha > 0 && alpha < 1) || !(power > 0 && power < 1))
    throw new Error("nForPower：ずれは0でない・σ＞0・0＜α＜1・0＜検出力＜1");
  const raw = (((normalQuantile(1 - alpha / 2) + normalQuantile(power)) * sigma) / delta) ** 2;
  let n = Math.max(1, Math.ceil(raw - 1e-9));
  // 反対側の裾を足すと検出力はわずかに上がるので、1つ小さい n でも足りることがある
  while (n > 1 && rejectProbAt({ mu0: 0, mu: delta, sigma, n: n - 1, alpha }, delta) >= power) n--;
  return n;
}
