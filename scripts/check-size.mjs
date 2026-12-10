// 最初に読む大きさの上限（stats2-course の包括レビュー 12/10 の ST-02・決めること ①。渡辺さん 2026-12-10）。
// 確かめる対象：dist/index.html が最初に読む JS（入口と、そこから先に読む塊）の gzip の合計と、実験室・作業台が最初の読み込みに入らないこと。
// 想定する故障：実験室・作業台をどこかで "@math-lab/ui" から直に読み、最初の塊に全部が戻る（1,768kB・gzip 519kB だった）。
// 見つけ方：build のあと、index.html の script と modulepreload を数え、gzip の合計を上限と比べる。上限は 2026-12-10 の計り（約 340kB）に余裕を足した値。
//   上げるときは、何が増えたかと理由を PR に書く。
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT_GZIP = 400 * 1024;
const html = readFileSync("dist/index.html", "utf8");
const files = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
let total = 0;
const rows = [];
for (const f of files) {
  const gz = gzipSync(readFileSync(`dist/${f}`)).length;
  total += gz;
  rows.push(`${f}  ${Math.round(gz / 1024)}kB`);
}
const lazyOnes = files.filter((f) => /\/(Experiment|Workspace)-/.test(f));
console.log(
  `最初に読む JS（gzip）：${Math.round(total / 1024)}kB／上限 ${LIMIT_GZIP / 1024}kB\n  ${rows.join("\n  ")}`,
);
if (lazyOnes.length) {
  console.error(`❌ 実験室・作業台が最初の読み込みに入っている：${lazyOnes.join("・")}（src/lazyParts.tsx から読む）`);
  process.exit(1);
}
if (total > LIMIT_GZIP) {
  console.error(
    "❌ 最初に読む JS が上限を超えた。何が増えたかを確かめる（開くときに読める部品は src/lazyParts.tsx へ）",
  );
  process.exit(1);
}
