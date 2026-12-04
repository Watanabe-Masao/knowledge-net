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
const likeOf = (pos: boolean, sens: number, fp: number): readonly [number, number] =>
  pos ? [sens, fp] : [1 - sens, 1 - fp];

/** ④-73：結果の並び（true＝陽性）を順に見て、1回ごとの事後確率の道すじ（はじめの事前確率を含む）。原因ごとに互いに影響しない検査 */
export function updatePath(prior: number, sens: number, fp: number, results: readonly boolean[]): number[] {
  // 感度は 1 まで受ける（「感度を 1 にしても」を見るため）。事前確率と誤検出率は 0 と 1 の間
  if (!(prior > 0 && prior < 1)) throw new Error(`updatePath：prior は 0 と 1 の間（${prior}）`);
  if (!(sens > 0 && sens <= 1)) throw new Error(`updatePath：sens は 0 より大きく 1 以下（${sens}）`);
  if (!(fp > 0 && fp < 1)) throw new Error(`updatePath：fp は 0 と 1 の間（${fp}）`);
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

/** 1人分の記録：病気か・3回の検査の乱数。判定は条件（感度・誤検出率・続きやすさ）で数え直す（画面が観察で条件を動かしても取り直さない） */
export type BayesPerson = { ill: boolean; u: [number, number, number] };

/** 1人を起こす（病気かを事前確率で決め、3回の検査の乱数を残す） */
export function drawBayesPerson(r: Random, prior: number): BayesPerson {
  return { ill: r.next() < prior, u: [r.next(), r.next(), r.next()] };
}

const testPos = (p: BayesPerson, k: number, sens: number, fp: number) => p.u[k]! < (p.ill ? sens : fp);

/** 最初の k 回（1〜3）とも陽性の人の数と、そのうち病気の人の数（互いに影響しない検査） */
export function tallyAllPos(people: readonly BayesPerson[], k: number, sens: number, fp: number) {
  if (!Number.isInteger(k) || k < 1 || k > 3) throw new Error(`tallyAllPos：k は 1〜3（${k}）`);
  let n = 0,
    ill = 0;
  for (const p of people) {
    let ok = true;
    for (let j = 0; j < k && ok; j++) ok = testPos(p, j, sens, fp);
    if (ok) {
      n++;
      if (p.ill) ill++;
    }
  }
  return { n, ill };
}

/** 2回とも陽性：互いに影響しない検査と、病気でない人の誤った陽性が続きやすい検査（repeat）を、同じ人・同じ乱数で数える。
 *  続きやすい検査では、1回目に誤って陽性の人は2回目も陽性 repeat、1回目が陰性の人は corrAfterNeg（2回とも陽性の数には出ない） */
export function tallyTwoPos(people: readonly BayesPerson[], sens: number, fp: number, repeat: number) {
  corrAfterNeg(fp, repeat); // 範囲の確かめ（誤検出率を保てる repeat か）
  let nI = 0,
    illI = 0,
    nC = 0,
    illC = 0;
  for (const p of people) {
    if (!testPos(p, 0, sens, fp)) continue;
    const t2i = testPos(p, 1, sens, fp);
    const t2c = p.ill ? t2i : p.u[1]! < repeat;
    if (t2i) {
      nI++;
      if (p.ill) illI++;
    }
    if (t2c) {
      nC++;
      if (p.ill) illC++;
    }
  }
  return { nI, illI, fpI: nI - illI, nC, illC, fpC: nC - illC };
}

/** 逆算（応用）：1回の陽性で事後確率を target 以上にする、誤検出率の上限（prior·sens·(1−target) ÷ (target·(1−prior))） */
export function fpBound(prior: number, sens: number, target: number): number {
  if (!(prior > 0 && prior < 1) || !(sens > 0 && sens <= 1) || !(target > 0 && target < 1))
    throw new Error(`fpBound：prior・target は 0 と 1 の間、sens は 0〜1（${prior}・${sens}・${target}）`);
  return (prior * sens * (1 - target)) / (target * (1 - prior));
}

/** m 個がそれぞれ確率 pA で A、pB で B、残りでどちらでもない所に入るとき、A の個数が B の個数以下になる確率（A が B より多く見えない頻度）。
 *  A と B に入った数 k で分け、k の中で A は二項分布 B(k, pA÷(pA＋pB)) に従うことから、ちょうどの和で求める（対数で足し、あふれない） */
export function notAheadProb(m: number, pA: number, pB: number): number {
  if (!Number.isInteger(m) || m < 0) throw new Error(`notAheadProb：m は0以上の整数（${m}）`);
  if (!(pA > 0 && pB > 0 && pA + pB <= 1 + 1e-12))
    throw new Error(`notAheadProb：pA・pB は正で和が 1 以下（${pA}・${pB}）`);
  const s = Math.min(1, pA + pB),
    w = pA / (pA + pB);
  const LF: number[] = [0];
  for (let i = 1; i <= m; i++) LF.push(LF[i - 1]! + Math.log(i));
  const lb = (n: number, k: number, p: number) =>
    p <= 0
      ? k === 0
        ? 0
        : -Infinity
      : p >= 1
        ? k === n
          ? 0
          : -Infinity
        : LF[n]! - LF[k]! - LF[n - k]! + k * Math.log(p) + (n - k) * Math.log(1 - p);
  let total = 0;
  for (let k = 0; k <= m; k++) {
    const pk = Math.exp(lb(m, k, s));
    if (pk < 1e-15) continue;
    let tail = 0;
    for (let a = 0; a <= Math.floor(k / 2); a++) tail += Math.exp(lb(k, a, w));
    total += pk * Math.min(1, tail);
  }
  return Math.min(1, total);
}

/** 前の結果が次に効く検査（誤った陽性が次も続きやすい）の更新の道すじ。病気でない人は、前の回が陽性なら次も陽性 repeat、陰性なら
 *  corrAfterNeg（どの回も誤検出率は fp のまま）。病気の人は互いに影響しない（感度 sens）。毎回、そこまでの並び全体の尤度で求める
 *  （1回目の事後確率を事前確率にして同じ尤度で更新する ④-73 の形は、病気でない人どうしで前の結果が次の陽性率を変えるので使えない） */
export function chainPath(
  prior: number,
  sens: number,
  fp: number,
  repeat: number,
  results: readonly boolean[],
): number[] {
  if (!(prior > 0 && prior < 1)) throw new Error(`chainPath：prior は 0 と 1 の間（${prior}）`);
  if (!(sens > 0 && sens <= 1)) throw new Error(`chainPath：sens は 0 より大きく 1 以下（${sens}）`);
  const q = corrAfterNeg(fp, repeat);
  const out = [prior];
  let ill = 1,
    healthy = 1;
  results.forEach((x, i) => {
    ill *= x ? sens : 1 - sens;
    const p = i === 0 ? fp : results[i - 1] ? repeat : q;
    healthy *= x ? p : 1 - p;
    const a = prior * ill,
      b = (1 - prior) * healthy;
    out.push(a + b === 0 ? NaN : a / (a + b));
  });
  return out;
}
