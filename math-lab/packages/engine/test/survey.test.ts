// 標本調査の実験室の計算（src/survey.ts。stats2-course の issue 691）。
// 確かめる対象：主張の式（④-54・77・78・79・80・81）の分散・期待値・包含確率が、小さい町の全部の標本の数え上げと一致すること、
//   起こし方が式の分布に近づくこと（標準誤差の5倍の幅）、問いの町が設計の値（中心・比）を満たすこと。
// 想定する故障：S² を N で割る・重みを選ぶ数の割合にする・集落の分散に中のばらつきを入れる・系統の開始点を偏らせる・
//   2段の確率で1段目を忘れる・無回答で答える確率を取り違える。
// 見つけ方：全数え上げ（小さい町）と、起こした分布（大きい町）の両方で照らす。
// 既存との違い：chisq.test.ts などは別の量。ここは有限の母集団からの抽出。
import { describe, it, expect } from "vitest";
import { createRandom } from "../src/random";
import {
  meanOf,
  s2Of,
  srsVar,
  srs,
  stratVar,
  stratDraw,
  stratEstimates,
  naiveMean,
  clusterVar,
  clusterDraw,
  systematicGroups,
  systematicDraw,
  twoStageIncl,
  twoStageDraw,
  respond,
  respondCenter,
  townFrame,
  townHousehold,
  townDistricts,
  townClusters,
  townRoster,
  SCHOOL_SIZES,
} from "../src/survey";

/** 大きさ n の組み合わせを全部 */
const combos = <T>(xs: readonly T[], n: number): T[][] =>
  n === 0 ? [[]] : xs.flatMap((x, i) => combos(xs.slice(i + 1), n - 1).map((c) => [x, ...c]));
const varOf = (xs: number[]) => {
  const m = meanOf(xs);
  return meanOf(xs.map((x) => (x - m) ** 2));
};

describe("全数え上げ（小さい町）", () => {
  const ys = [3, 7, 8, 12, 15, 20];
  it("④-54：標本平均の期待値は Ȳ、分散は (1−n/N)S²÷n", () => {
    for (let n = 1; n <= 6; n++) {
      const ms = combos(ys, n).map(meanOf);
      expect(meanOf(ms)).toBeCloseTo(meanOf(ys), 12);
      expect(varOf(ms)).toBeCloseTo(srsVar(ys, n), 12);
    }
  });
  it("④-78：層化の重み付き平均は不偏、分散は式どおり。そのまま平均は選ぶ数の割合の重み", () => {
    const strata = [
      [3, 7, 8],
      [12, 15, 20, 22],
    ];
    const ns = [1, 3];
    const est = combos(strata[0]!, 1).flatMap((a) => combos(strata[1]!, 3).map((b) => stratEstimates(strata, [a, b])));
    const all = strata.flat();
    expect(meanOf(est.map((e) => e.weighted))).toBeCloseTo(meanOf(all), 12);
    expect(varOf(est.map((e) => e.weighted))).toBeCloseTo(stratVar(strata, ns), 12);
    expect(meanOf(est.map((e) => e.naive))).toBeCloseTo(naiveMean(strata, ns), 12);
  });
  it("④-79：集落の分散は (1−m/K)S_b²÷m（中のばらつきは入らない）", () => {
    const cl = [
      [1, 9],
      [4, 6],
      [10, 20],
      [0, 2],
    ];
    for (let m = 1; m <= 4; m++) {
      const ms = combos(cl, m).map((c) => meanOf(c.flat()));
      expect(meanOf(ms)).toBeCloseTo(meanOf(cl.flat()), 12);
      expect(varOf(ms)).toBeCloseTo(clusterVar(cl, m), 12);
    }
  });
  it("系統抽出は開始点の集落（m＝1）と同じ：分散は開始点ごとの平均の分散（N で割る）", () => {
    const list = [5, 1, 2, 9, 1, 3, 8, 2, 2, 7, 0, 4];
    const g = systematicGroups(list, 3);
    expect(varOf(g.map(meanOf))).toBeCloseTo(clusterVar(g, 1), 12);
  });
});

describe("起こし方", () => {
  it("2段の包含確率：起こした割合が (m/K)(n_k/M_k) に近い（校区 30・60・60・90、2 校区・10 世帯ずつ）", () => {
    const r = createRandom(3);
    const N = 20000;
    const hits = SCHOOL_SIZES.map(() => 0);
    for (let i = 0; i < N; i++) for (const [k] of twoStageDraw(r, SCHOOL_SIZES, 2, [10, 10, 10, 10])) hits[k]! += 1;
    SCHOOL_SIZES.forEach((M, k) => {
      const p = twoStageIncl(4, 2, M, 10);
      const got = hits[k]! / (N * M);
      const se = Math.sqrt((p * (1 - p)) / (N * M)) * Math.sqrt(M); // 同じ校区の世帯は同時に入るので粗く広げる
      expect(Math.abs(got - p)).toBeLessThan(5 * se);
    });
    expect(twoStageIncl(4, 2, 30, 10)).toBeCloseTo(1 / 6, 12);
  });
  it("無回答：答えた中の割合は、答える確率が同じなら p、違えば p·r1÷(p·r1＋(1−p)r0) に近い", () => {
    const r = createRandom(9);
    const town = Array.from({ length: 500 }, (_, i) => (i < 200 ? 1 : 0));
    for (const [r1, r0, c] of [
      [0.56, 0.56, 0.4],
      [0.8, 0.4, respondCenter(0.4, 0.8, 0.4)],
      [0.4, 0.2, respondCenter(0.4, 0.4, 0.2)],
    ] as const) {
      let s = 0,
        k = 0;
      for (let i = 0; i < 4000; i++) {
        const a = respond(r, srs(r, town, 100), r1, r0);
        if (a.length) {
          s += meanOf(a);
          k++;
        }
      }
      expect(Math.abs(s / k - c)).toBeLessThan(0.006);
    }
    expect(respondCenter(0.4, 0.8, 0.4)).toBeCloseTo(4 / 7, 12);
  });
  it("同じ種なら同じ標本", () => {
    const t = townFrame().inFrame;
    expect(srs(createRandom(5), t, 20)).toEqual(srs(createRandom(5), t, 20));
  });
});

describe("問いの町が設計の値を満たす", () => {
  it("A：町の平均 13.5、名簿の平均 15（偏り 1.5）", () => {
    const t = townFrame();
    expect(meanOf(t.all)).toBeCloseTo(13.5, 9);
    expect(meanOf(t.inFrame)).toBeCloseTo(15, 9);
  });
  it("B-01：町の平均 17.5、10 世帯ずつのそのまま平均の中心 27.5、2 と 18 なら 17.5", () => {
    const h = townHousehold();
    expect(meanOf(h.flat())).toBeCloseTo(17.5, 9);
    expect(naiveMean(h, [10, 10])).toBeCloseTo(27.5, 9);
    expect(naiveMean(h, [2, 18])).toBeCloseTo(17.5, 9);
  });
  it("B-02：差 8 千円で層化の標準誤差は単純無作為の約 0.45 倍、差 0 でほぼ 1 倍", () => {
    const at = (d: number) => {
      const s = townDistricts(d);
      return Math.sqrt(stratVar(s, [10, 10]) / srsVar(s.flat(), 20));
    };
    expect(at(8)).toBeGreaterThan(0.4);
    expect(at(8)).toBeLessThan(0.5);
    expect(Math.abs(at(0) - 1)).toBeLessThan(0.02);
  });
  it("C-01：傾向 中（1.73）で集落の標準誤差は単純無作為の約 2 倍、傾向 0 でほぼ 1 倍", () => {
    const at = (s: number) => {
      const c = townClusters(s);
      return Math.sqrt(clusterVar(c, 1) / srsVar(c.flat(), 20));
    };
    expect(at(Math.sqrt(3))).toBeGreaterThan(1.7);
    expect(at(Math.sqrt(3))).toBeLessThan(2.4);
    expect(at(0)).toBeGreaterThan(0.6);
    expect(at(0)).toBeLessThan(1.4);
  });
  it("C-02：班ごとの名簿では系統抽出の標準誤差が単純無作為より大きく、五十音順ではほぼ同じ", () => {
    const at = (o: "group" | "kana") => {
      const l = townRoster(o);
      return Math.sqrt(clusterVar(systematicGroups(l, 5), 1) / srsVar(l, 48));
    };
    expect(at("group")).toBeGreaterThan(2);
    expect(at("kana")).toBeGreaterThan(0.5);
    expect(at("kana")).toBeLessThan(1.5);
    // 中心は町の平均（開始点の平均の平均）
    const g = systematicGroups(townRoster("group"), 5);
    expect(meanOf(g.map(meanOf))).toBeCloseTo(meanOf(townRoster("group")), 9);
  });
  it("値は種で決まる（町は1回だけ作って固定）", () => {
    expect(townClusters(1)).toEqual(townClusters(1));
    expect(s2Of([1, 2, 3])).toBe(1);
  });
});

describe("止まる", () => {
  it("集落の大きさが違う・系統で割り切れない・2段の数が範囲外", () => {
    expect(() => clusterVar([[1, 2], [3]], 1)).toThrow();
    expect(() => systematicGroups([1, 2, 3, 4, 5], 2)).toThrow();
    expect(() => twoStageIncl(4, 5, 30, 10)).toThrow();
    expect(() => respond(createRandom(1), [1, 0], 0, 0.5)).toThrow();
  });
  it("draw 関数は町の値の中から選ぶ", () => {
    const r = createRandom(2);
    const c = townClusters(1);
    expect(clusterDraw(r, c, 2).length).toBe(40);
    expect(systematicDraw(r, townRoster("group"), 5).length).toBe(48);
    expect(stratDraw(r, townHousehold(), [10, 10]).map((x) => x.length)).toEqual([10, 10]);
  });
});
