// 教材の体験ノート（kn-book の hands）を、画面の場面の部品で最後まで進められるか（stats2-course の issue 1085）。
// 確かめる対象：場面の名前・場面の数の名前（when・rec・read）・手順の順に条件を満たす値がつまみの範囲にあること。
// 想定する故障：教材の側で名前を書き違える・データを替えて手順の値がつまみの刻みに乗らなくなる（開いた人だけが、進めないことに気づく）。
// 見つけ方：つまみの値の全部の組を順に当て、どの手順も済む値があるかを見る。教材の CI（build/screen_tests.sh）は、公開前の教科書を BOOK_JSON で渡す。
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SCENES } from "@math-lab/ui/hands";
import type { HandsData } from "@math-lab/ui";
import { fill, meets } from "../../math-lab/packages/ui/src/hands/logic";
import type { State } from "../../math-lab/packages/ui/src/hands/types";

type B = { t: string; blocks?: B[] };
const file = process.env.BOOK_JSON ?? new URL("../e2e/fixtures/book-stats2.json", import.meta.url);
const book = JSON.parse(readFileSync(file, "utf8")) as { chapters: { sections?: { blocks: B[] }[] }[] };
const flat = (bs: B[]): B[] => bs.flatMap((b) => [b, ...flat(b.blocks ?? [])]);
const all = book.chapters
  .flatMap((c) => c.sections ?? [])
  .flatMap((s) => flat(s.blocks))
  .filter((b) => b.t === "hands") as unknown as HandsData[];

it("教材の体験ノートは、どれも最後まで進める", () => {
  for (const d of all) {
    const sc = SCENES[d.scene];
    expect(sc, `${d.id}：場面 ${d.scene} がない`).toBeDefined();
    expect(!d.wait || sc!.veils, `${d.id}：場面 ${d.scene} は、図の答えを伏せられない（wait を書けない）`).toBeTruthy();
    const set = d.set as never;
    const first = sc!.init(set);
    let states: State[] = [first];
    for (const k of sc!.knobs(set)) {
      const vs =
        k.kind === "choice"
          ? k.options
          : Array.from({ length: Math.round((k.max - k.min) / k.step) + 1 }, (_, i) =>
              Number((k.min + i * k.step).toFixed(6)),
            );
      states = states.flatMap((s) => vs.map((v) => ({ ...s, [k.key]: v })));
    }
    // 通った所を数える場面（作った並びの数など）のために、全部の値を通ったあとの数も見る
    const vals = states.flatMap((s) => [sc!.values(set, s, first, [first, s]), sc!.values(set, s, first, states)]);
    fill(d.read, vals[0]!);
    const start = sc!.values(set, first, first, [first]);
    expect(meets(d.steps[0]!.when, start), `${d.id}：1つ目の手順が、動かす前から済んでいる`).toBe(false);
    // 想定する故障：前の手順を済ませた所のまま、次の手順も済む（いきなり端まで動かすと、比べないまま「つまり」が開く。独立レビュー R1）
    // 作った物の数（履歴）を見る場面は、先に全部を作ってあっても、今の操作なしには済まないことまで見る（R2 の再審査。15.4）
    const here = states.flatMap((s) => [sc!.values(set, s, first, [first, s]), sc!.values(set, s, first, states)]);
    d.steps.slice(1).forEach((s, i) => {
      const both = here.some((v) => meets(d.steps[i]!.when, v) && meets(s.when, v));
      expect(!s.decide && both, `${d.id}：「${s.do}」が、前の手順を済ませた所のままで済む`).toBe(false);
    });
    for (const s of d.steps) {
      const hit = vals.filter((v) => meets(s.when, v));
      expect(hit.length, `${d.id}：「${s.do}」を満たす値がない`).toBeGreaterThan(0);
      fill(s.rec, hit[0]!);
    }
  }
});
