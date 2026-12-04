// 実験室の画面の文で、ほかの問いを「番号と題」で指す所（⑦ の 2）の題が、教材の原本（catalog の title）と同じか（stats2-course の issue 666）。
// 確かめる対象：math-lab/packages/ui/src の文の「X-NN「題」」と「「題」（X-NN）」の形。前に「〇〇の実験室の」があれば、その実験室の問いと照らす。
// 想定する故障：題を手で写すときの写し違い・原本の題を直したあとの古い題の残り（2026-12-02 に2か所あった）。
// 見つけ方：見本（public/sample/stats2.json。教材の公開データの写し）の catalog の題と、1字ずつ同じかを見る。文の中の ${…} は何にでも合う所として扱う。
// 既存との違い：画面のテストは問いを1つずつ開いて照らしを見るが、ほかの問いを指す文の題は見ていない。
// 検出の確かめ（2026-12-03）：ExperimentTest.tsx の A-01 の題を1字変えると落ちることを見た。
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Item = { id: string; title: string };
type Exp = { id: string; title: string; catalog: { items: Item[] }[] };
const data = JSON.parse(readFileSync("public/sample/stats2.json", "utf8")) as { experiments: Exp[] };
// 画面を先に公開する実験室（見本にまだない）は、画面のテストが使う教材の定義の写しで照らす（tests/fixtures）
{
  const fx = JSON.parse(readFileSync("tests/fixtures/bayes-lab.json", "utf8")) as Exp;
  data.experiments = [...data.experiments.filter((e) => e.id !== fx.id), fx];
}

// 実験室の名前（「信頼区間 実験室」の「信頼区間」）→ 問いの番号（A-01）→ 題
const labs = new Map<string, Map<string, string>>();
for (const e of data.experiments) {
  const qs = new Map<string, string>();
  for (const t of e.catalog) for (const q of t.items) qs.set(q.id.replace(/^.*-([A-Z]-\d\d)$/, "$1"), q.title);
  labs.set(e.title.replace(/\s*実験室$/, ""), qs);
}

const SRC = "math-lab/packages/ui/src";
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [join(dir, d.name)] : [],
  );

type Ref = { file: string; line: number; lab?: string; qid: string; title: string };
const refs: Ref[] = [];
for (const file of files(SRC)) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((text, i) => {
      const add = (at: number, qid: string, title: string) => {
        const lab = text.slice(Math.max(0, at - 24), at).match(/([^\s、。「」（）`"]+)の実験室の\s*$/)?.[1];
        refs.push({ file, line: i + 1, lab, qid, title });
      };
      for (const m of text.matchAll(/([A-Z]-\d\d)「([^」]+)」/g)) add(m.index!, m[1]!, m[2]!);
      for (const m of text.matchAll(/「([^」]+)」（([A-Z]-\d\d)）/g)) add(m.index!, m[2]!, m[1]!);
    });
}

const fits = (written: string, title: string) => {
  if (!written.includes("${")) return written === title;
  const re = written
    .split(/\$\{[^}]*\}/)
    .map((s) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&"))
    .join(".+?");
  return new RegExp(`^${re}$`).test(title);
};

describe("ほかの問いを指す題は、原本の題と同じ（issue 666）", () => {
  it("指す所が見つかる（形を読み落としていない）", () => {
    expect(refs.length).toBeGreaterThanOrEqual(5);
  });
  it("どの題も、名前のある実験室（なければどれかの実験室）の同じ番号の問いの題と同じ", () => {
    const bad = refs.filter((r) => {
      const pool = r.lab ? [labs.get(r.lab)] : [...labs.values()];
      return !pool.some((qs) => qs && qs.has(r.qid) && fits(r.title, qs.get(r.qid)!));
    });
    expect(
      bad.map((r) => `${r.file}:${r.line} ${r.lab ?? ""} ${r.qid}「${r.title}」`),
      "原本（教材の experiments.yaml の catalog の title）の題をそのまま写す",
    ).toEqual([]);
  });
});
