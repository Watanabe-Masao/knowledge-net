// ベイズの定理の実験室（model: bayes。stats2-course の issue 685）の計算。画面を持たない純粋関数。
// 理論の値は教材の主張の式から出す：④-23（ベイズの定理）・④-34（全確率）・④-73（原因ごとに独立なら、事後確率を次の事前確率にして更新をつなげる・順番によらない）。
// 起こす側（drawPerson）は種つき乱数だけを使う（守ること 2）。
import type { Random } from "./random";

/** ④-23・④-34：原因が k 個（排反で全体を覆う）のとき、結果を見たあとの原因ごとの確率。priors は和が 1、likes は原因ごとの尤度（和が 1 とは限らない） */
export function posteriorMany(priors: readonly number[], likes: readonly number[]): number[] {
  if (priors.length < 2 || priors.length !== likes.length)
    throw new Error("posteriorMany：原因は2つ以上で、事前確率と尤度の数をそろえる");
  if (priors.some((p) => !(p > 0 && p <= 1)) || Math.abs(priors.reduce((a, b) => a + b, 0) - 1) > 1e-9)
    throw new Error(`posteriorMany：事前確率はどれも正で、和が 1（${priors.join(", ")}）`);
  if (likes.some((l) => !(l >= 0 && l <= 1))) throw new Error(`posteriorMany：尤度は 0〜1（${likes.join(", ")}）`);
  const joint = priors.map((p, i) => p * likes[i]!);
  const total = joint.reduce((a, b) => a + b, 0); // 全確率
  if (total === 0) throw new Error("posteriorMany：結果の確率が 0 なので、事後確率は決まらない");
  return joint.map((j) => j / total);
}

/** 検査の尤度：陽性なら感度・誤検出率、陰性ならその余り */
const likeOf = (pos: boolean, sens: number, fp: number) => (pos ? [sens, fp] : [1 - sens, 1 - fp]) as const;

/** ④-73：結果の並び（true＝陽性）を順に見て、1回ごとの事後確率の道すじ（はじめの事前確率を含む）。原因ごとに互いに影響しない検査 */
export function updatePath(prior: number, sens: number, fp: number, results: readonly boolean[]): number[] {
  for (const [k, v] of [
    ["prior", prior],
    ["sens", sens],
    ["fp", fp],
  ] as const)
    if (!(v > 0 && v < 1)) throw new Error(`updatePath：${k} は 0 と 1 の間（${v}）`);
  const out = [prior];
  let x = prior;
  for (const r of results) {
    const [a, b] = likeOf(r, sens, fp);
    x = (x * a) / (x * a + (1 - x) * b);
    out.push(x);
  }
  return out;
}

/** 誤った陽性が続きやすい検査：病気でない人で1回目が陰性のとき、2回目に誤って陽性になる確率（どの回も誤検出率が fp のままになる値） */
export function corrAfterNeg(fp: number, repeat: number): number {
  if (!(fp > 0 && fp < 1)) throw new Error(`corrAfterNeg：fp は 0 と 1 の間（${fp}）`);
  if (!(repeat >= 0 && repeat <= 1)) throw new Error(`corrAfterNeg：repeat は 0〜1（${repeat}）`);
  const q = (fp - fp * repeat) / (1 - fp);
  if (q > 1 + 1e-12) throw new Error(`corrAfterNeg：この fp と repeat では確率が 1 を超える（${q}）`);
  return Math.max(0, Math.min(1, q));
}

/** 2回とも陽性の人が病気である確率。repeat を渡すと、病気でない人の誤った陽性が続きやすい場合（病気の人は独立のまま） */
export function postTwoPos(prior: number, sens: number, fp: number, repeat?: number): number {
  const d = prior * sens * sens,
    h = (1 - prior) * fp * (repeat === undefined ? fp : repeat);
  if (d + h === 0) throw new Error("postTwoPos：2回とも陽性の確率が 0");
  return d / (d + h);
}

/** 1人を起こす。病気か・1回目・2回目を同じ乱数から作り、2回目は「互いに影響しない」場合と「誤った陽性が続きやすい」場合の両方を返す（同じ人たちで比べる） */
export function drawPerson(r: Random, prior: number, sens: number, fp: number, repeat: number) {
  const ill = r.next() < prior;
  const u1 = r.next(),
    u2 = r.next();
  const t1 = u1 < (ill ? sens : fp);
  const t2Indep = u2 < (ill ? sens : fp);
  const t2Corr = ill ? t2Indep : u2 < (t1 ? repeat : corrAfterNeg(fp, repeat));
  return { ill, t1, t2Indep, t2Corr };
}

/** 逆算（応用）：1回の陽性で事後確率を target 以上にする、誤検出率の上限（prior·sens·(1−target) ÷ (target·(1−prior))） */
export function fpBound(prior: number, sens: number, target: number): number {
  if (!(prior > 0 && prior < 1) || !(sens > 0 && sens <= 1) || !(target > 0 && target < 1))
    throw new Error(`fpBound：prior・target は 0 と 1 の間、sens は 0〜1（${prior}・${sens}・${target}）`);
  return (prior * sens * (1 - target)) / (target * (1 - prior));
}
