// ベイズの定理の計算（bayes.ts。stats2-course の issue 685）。
// 確かめる対象と想定する故障：
// 1 理論の式の取り違え（④-23・④-34・④-73）：全確率の分母を足し忘れる・尤度を足して 1 にする・更新の道すじで陰性の尤度を
//   1−感度 と 1−誤検出率 で取り違える・2回陽性を事後確率の2乗にする → 手で数えた分数と、直接の式（2回分の尤度の積）と照らす
// 2 順番で結果が変わる誤り → どの並びでも、並べ替えた道すじの最後が同じ（fast-check）
// 3 続きやすい検査で、1回ごとの誤検出率が保たれない（q の式の誤り）→ 周辺の確率を式で、起こした人で確かめる
// 4 範囲の外で止まらない
// 既存との違い：events.ts の posterior は原因が2つで1回だけ。ここは原因が k 個・更新の道すじ・続きやすい検査・逆算。
// 検出の確かめ（2026-12-04）：updatePath の陰性の尤度を [1−fp, 1−sens] に入れ替える・corrAfterNeg の分母を fp にすると落ちることを見た
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  chainPath,
  corrAfterNeg,
  createRandom,
  drawBayesPerson,
  tallyAllPos,
  tallyTwoPos,
  fpBound,
  notAheadProb,
  posteriorMany,
  postTwoPos,
  updatePath,
} from "../src";

const within5se = (hit: number, n: number, p: number) =>
  Math.abs(hit / n - p) <= 5 * Math.sqrt((p * (1 - p)) / n) + 1e-12;

describe("理論の式（手で数えた分数と照らす）", () => {
  it("3つの工場：作る割合 0.6・0.3・0.1、不良率 0.005・0.03・0.06 で、不良品は B が 0.5（A 1/6・C 1/3）", () => {
    const p = posteriorMany([0.6, 0.3, 0.1], [0.005, 0.03, 0.06]);
    expect(p[0]).toBeCloseTo(1 / 6, 12);
    expect(p[1]).toBeCloseTo(0.5, 12);
    expect(p[2]).toBeCloseTo(1 / 3, 12);
  });
  it("どの事前確率・尤度でも、事後確率は 0〜1 で和が 1", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.01, max: 1, noNaN: true }), { minLength: 2, maxLength: 5 }),
        fc.array(fc.double({ min: 0.001, max: 1, noNaN: true }), { minLength: 5, maxLength: 5 }),
        (w, l) => {
          const s = w.reduce((a, b) => a + b, 0);
          const p = posteriorMany(
            w.map((x) => x / s),
            l.slice(0, w.length),
          );
          expect(Math.abs(p.reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-9);
          p.forEach((x) => expect(x >= 0 && x <= 1 + 1e-12).toBe(true));
        },
      ),
    );
  });
  it("更新の道すじ：有病率 0.02・感度 0.8・誤検出率 0.1 で 1回陽性 0.140、2回 0.566（直接の式と同じ）、3回 0.913", () => {
    const path = updatePath(0.02, 0.8, 0.1, [true, true, true]);
    expect(path[1]).toBeCloseTo(0.016 / 0.114, 12);
    expect(path[2]).toBeCloseTo(postTwoPos(0.02, 0.8, 0.1), 12);
    expect(path[2]).toBeCloseTo(0.0128 / (0.0128 + 0.0098), 12);
    expect(path[3]).toBeCloseTo((0.02 * 0.512) / (0.02 * 0.512 + 0.98 * 0.001), 12);
  });
  it("陽性→陰性と陰性→陽性は、途中が違っても最後は同じ 0.035（陰性1回だけなら 0.0045）", () => {
    const a = updatePath(0.02, 0.8, 0.1, [true, false]),
      b = updatePath(0.02, 0.8, 0.1, [false, true]);
    expect(a[2]).toBeCloseTo(b[2]!, 12);
    expect(a[2]).toBeCloseTo((0.02 * 0.16) / (0.02 * 0.16 + 0.98 * 0.09), 12);
    expect(b[1]).toBeCloseTo(0.004 / (0.004 + 0.882), 12);
    expect(Math.abs(a[1]! - b[1]!)).toBeGreaterThan(0.1);
  });
  it("どの並びでも、並べ替えた道すじの最後は同じ（④-73 の順番の部分）", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 6 }), (rs) => {
        const last = (x: boolean[]) => updatePath(0.02, 0.8, 0.1, x).at(-1)!;
        expect(last([...rs].reverse())).toBeCloseTo(last(rs), 10);
        expect(last([...rs].sort())).toBeCloseTo(last(rs), 10);
      }),
    );
  });
  it("続きやすい検査：2回目も陽性 0.6 で 0.179、0.1（＝誤検出率）で独立と同じ、0.8（＝感度）で1回陽性と同じ", () => {
    expect(postTwoPos(0.02, 0.8, 0.1, 0.6)).toBeCloseTo(0.0128 / (0.0128 + 0.98 * 0.06), 12);
    expect(postTwoPos(0.02, 0.8, 0.1, 0.1)).toBeCloseTo(postTwoPos(0.02, 0.8, 0.1), 12);
    expect(postTwoPos(0.02, 0.8, 0.1, 0.8)).toBeCloseTo(updatePath(0.02, 0.8, 0.1, [true])[1]!, 12);
  });
  it("どの repeat でも、病気でない人の2回目の誤検出率は fp のまま（fp·repeat＋(1−fp)·q＝fp）", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (rep) => {
        expect(0.1 * rep + 0.9 * corrAfterNeg(0.1, rep)).toBeCloseTo(0.1, 12);
      }),
    );
  });
  it("逆算：1回陽性で 0.5 に届く誤検出率の上限は 0.016/0.98、0.9 なら約 0.0018。上限ちょうどで 0.5", () => {
    const f = fpBound(0.02, 0.8, 0.5);
    expect(f).toBeCloseTo(0.016 / 0.98, 12);
    expect(updatePath(0.02, 0.8, f, [true])[1]).toBeCloseTo(0.5, 12);
    expect(fpBound(0.02, 0.8, 0.9)).toBeCloseTo((0.016 * 0.1) / (0.9 * 0.98), 12);
  });
});

describe("A が B より多く見えない頻度（照らしの頻度の文）", () => {
  it("小さい m で全部の分け方の数え上げと同じ。m＝0 は 1（0 と 0 で多くない）", () => {
    const brute = (m: number, pA: number, pB: number) => {
      let t = 0;
      const f = (n: number): number => (n <= 1 ? 1 : n * f(n - 1));
      for (let a = 0; a <= m; a++)
        for (let b = 0; a + b <= m; b++)
          if (a <= b) t += (f(m) / (f(a) * f(b) * f(m - a - b))) * pA ** a * pB ** b * (1 - pA - pB) ** (m - a - b);
      return t;
    };
    for (const [m, pA, pB] of [
      [5, 0.5, 1 / 3],
      [8, 0.3, 0.2],
      [12, 0.009, 0.006],
    ] as const)
      expect(notAheadProb(m, pA, pB)).toBeCloseTo(brute(m, pA, pB), 10);
    expect(notAheadProb(0, 0.5, 0.3)).toBe(1);
  });
  it("起こした数で確かめる：5,000 個で西（0.009）が南（0.006）より多く見えない頻度", () => {
    const r = createRandom(9);
    let hit = 0;
    const R = 4000;
    for (let t = 0; t < R; t++) {
      let a = 0,
        b = 0;
      for (let i = 0; i < 5000; i++) {
        const u = r.next();
        if (u < 0.009) a++;
        else if (u < 0.015) b++;
      }
      if (a <= b) hit++;
    }
    expect(within5se(hit, R, notAheadProb(5000, 0.009, 0.006))).toBe(true);
  });
});

describe("前の結果が次に効く検査の道すじ（B-02 と E-01 をつなぐ）", () => {
  it("2回までは postTwoPos と同じ。repeat＝fp なら互いに影響しない検査と同じ", () => {
    expect(chainPath(0.02, 0.8, 0.1, 0.6, [true, true])[2]).toBeCloseTo(postTwoPos(0.02, 0.8, 0.1, 0.6), 12);
    for (const rs of [
      [true, false, true, false],
      [false, false, true, true],
    ])
      chainPath(0.02, 0.8, 0.1, 0.1, rs).forEach((v, i) =>
        expect(v).toBeCloseTo(updatePath(0.02, 0.8, 0.1, rs)[i]!, 12),
      );
  });
  it("陽性2回・陰性2回でも、時系列で変わる：++−− は約 0.0223、+−+− は約 0.4235（渡辺さんの確かめ 2026-12-04）", () => {
    const q = (0.1 - 0.06) / 0.9;
    const pp = (rs: boolean[]) => chainPath(0.02, 0.8, 0.1, 0.6, rs).at(-1)!;
    const ill = 0.8 * 0.8 * 0.2 * 0.2;
    expect(pp([true, true, false, false])).toBeCloseTo(
      (0.02 * ill) / (0.02 * ill + 0.98 * 0.1 * 0.6 * 0.4 * (1 - q)),
      12,
    );
    expect(pp([true, false, true, false])).toBeCloseTo((0.02 * ill) / (0.02 * ill + 0.98 * 0.1 * 0.4 * q * 0.4), 12);
    expect(pp([true, true, false, false])).toBeCloseTo(0.0223, 3);
    expect(pp([true, false, true, false])).toBeCloseTo(0.4235, 3);
    // 互いに影響しない検査なら、どの並べ方でも同じ
    expect(updatePath(0.02, 0.8, 0.1, [true, true, false, false]).at(-1)).toBeCloseTo(
      updatePath(0.02, 0.8, 0.1, [true, false, true, false]).at(-1)!,
      12,
    );
  });
});

describe("起こし方と数え方（画面が数える関数。多くの人で理論に近づく）", () => {
  it("1人の記録から、k 回とも陽性・2回とも陽性（2つの検査）を数えると、病気の割合が理論に近づく。誤検出率は2つの検査で同じ", () => {
    const r = createRandom(5);
    const people = Array.from({ length: 200000 }, () => drawBayesPerson(r, 0.02));
    for (const k of [1, 2, 3] as const) {
      const a = tallyAllPos(people, k, 0.8, 0.1);
      expect(within5se(a.ill, a.n, updatePath(0.02, 0.8, 0.1, Array<boolean>(k).fill(true))[k]!)).toBe(true);
    }
    const t = tallyTwoPos(people, 0.8, 0.1, 0.6);
    expect(within5se(t.illI, t.nI, postTwoPos(0.02, 0.8, 0.1))).toBe(true);
    expect(within5se(t.illC, t.nC, postTwoPos(0.02, 0.8, 0.1, 0.6))).toBe(true);
    // 同じ人たちなので、病気で2回とも陽性の人は2つの検査で同じ
    expect(t.illC).toBe(t.illI);
    // 続きやすさが誤検出率と同じなら、2つの検査はちょうど同じ
    const u = tallyTwoPos(people, 0.8, 0.1, 0.1);
    expect(u.nC).toBe(u.nI);
    // 病気でない人のうち1回目に誤って陽性・2回目も陽性の割合は repeat（2回目だけの誤検出率は 0.1 のまま：corrAfterNeg の性質のテスト）
    const h = people.filter((p) => !p.ill && p.u[0] < 0.1);
    expect(within5se(h.filter((p) => p.u[1] < 0.6).length, h.length, 0.6)).toBe(true);
  });
});

describe("範囲の外で止まる", () => {
  it("事前確率の和・尤度の範囲・結果の確率 0・道すじの値", () => {
    expect(() => posteriorMany([0.5, 0.4], [0.1, 0.1])).toThrow();
    expect(() => posteriorMany([0.5, 0.5], [0, 0])).toThrow();
    expect(() => updatePath(0, 0.8, 0.1, [true])).toThrow();
    expect(() => updatePath(0.02, 0.8, 0, [true])).toThrow();
    // 感度 1 は受ける：陰性なら病気の確率は 0
    expect(updatePath(0.02, 1, 0.1, [true])[1]).toBeCloseTo(0.02 / (0.02 + 0.098), 12);
    expect(updatePath(0.02, 1, 0.1, [false])[1]).toBe(0);
    expect(() => corrAfterNeg(0.6, 0)).toThrow(); // q＝1.5
    expect(() => fpBound(0.02, 0.8, 1)).toThrow();
  });
});
