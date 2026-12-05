// 実験室の文に手で書いた数を増やさない（stats2-course の issue 698。渡辺さん 2026-12-04：「数字をもう一度書き写さなければ、次に参照値を変えてもずれません」）。
// 確かめる対象：packages/ui/src/Experiment*.tsx の文（"…"・`…` の ${…} の外・JSX の文）に出る小数と % の数。
// 想定する故障：定数や engine の計算から出る数を文に書き写し、定数を変えたとき文だけ古くなる（B-02 で 28% と 29% が並んだ）。
// 見つけ方：ファイルごとの数を、記録した上限（lab-numbers.json）と比べる。増えたら止める。減ったら上限を下げるよう止める（上限を古いままにしない）。
//   数の役割は4種類（渡辺さん 2026-12-05。issue 698）：① 数学的な定数（100%・確率の上限 1）は直接書いてよい。② 教材上の設定値（信頼水準 95%・
//   有意水準 5%）は設定元から参照する（99%・1% を扱う所があるので直接書かない）。③ 実験条件（成功確率 0.2・標本数 30）は条件の定義から参照する。
//   ④ 計算結果（中央値 26.5・確率 32.8%）は計算から生成する。数えないのは ① だけ。今ある数は上限に入れ、ふだんは増やさないことを止め、
//   実験室ごとに上限を下げていく（2026-12-05 に全部の実験室で 0 にした。今は1つでも書けば止まる）。独立な検証のテストは期待値を固定してよい（ここはテストを見ない）。
//   JSX の文は、すき間や = のない > のあと（<b>…</b> の中）だけを見る（a > 0.2 && b < 0.3 の比べや => を文と読まない）
// 既存との違い：check-design は色・動きの値だけを見ていた。
// 上限を書き直す：node scripts/check-lab-numbers.mjs --update
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const DIR = "packages/ui/src";
const LIMITS = "scripts/lab-numbers.json";
const MATH_CONSTANTS = new Set(["100%"]); // ① 数学的な定数だけ（②〜④ は参照・計算から出す）

export function labNumbers(src) {
  const hits = [];
  let inBlock = false;
  src.split("\n").forEach((line, i) => {
    let code = line;
    if (inBlock) {
      const end = code.indexOf("*/");
      if (end < 0) return;
      code = code.slice(end + 2);
      inBlock = false;
    }
    code = code.replace(/\/\*.*?\*\//g, "");
    const open = code.indexOf("/*");
    if (open >= 0) {
      code = code.slice(0, open);
      inBlock = true;
    }
    code = code.replace(/\/\/.*$/, "").replace(/\$\{[^}]*\}/g, "");
    for (const str of code.match(/"[^"]*"|`[^`]*`|(?<![\s=])>[^<{]*</g) ?? []) {
      for (const m of str.match(/(?<![\w.])\d+\.\d+(?![\w.])|(?<![\w.])\d+(?:\.\d+)?%/g) ?? []) {
        if (!MATH_CONSTANTS.has(m)) hits.push(`${i + 1}: ${m}`);
      }
    }
  });
  return hits;
}

const now = {};
for (const f of readdirSync(DIR)
  .filter((f) => /^Experiment\w*\.tsx$/.test(f))
  .sort()) {
  const n = labNumbers(readFileSync(`${DIR}/${f}`, "utf8")).length;
  if (n) now[f] = n;
}
if (process.argv.includes("--update")) {
  writeFileSync(LIMITS, JSON.stringify(now, null, 2) + "\n");
  console.log(`上限を書き直した：${LIMITS}`);
  process.exit(0);
}
const limits = JSON.parse(readFileSync(LIMITS, "utf8"));
const bad = [];
for (const f of new Set([...Object.keys(now), ...Object.keys(limits)])) {
  const n = now[f] ?? 0,
    lim = limits[f] ?? 0;
  if (n > lim) {
    const hits = labNumbers(readFileSync(`${DIR}/${f}`, "utf8"));
    bad.push(`${f}：文に書いた数が ${n}（上限 ${lim}）。定数・engine の計算から出す\n  ${hits.join("\n  ")}`);
  } else if (n < lim)
    bad.push(
      `${f}：文に書いた数が ${n} に減った（上限 ${lim}）。node scripts/check-lab-numbers.mjs --update で上限を下げる`,
    );
}
if (bad.length) {
  console.error("❌ 実験室の文の数\n" + bad.join("\n"));
  process.exit(1);
}
console.log(`✅ 実験室の文の数（${Object.values(now).reduce((a, b) => a + b, 0)} 個。上限のまま）`);
