// 画面のテストの見本は、教材の公開データ（stats2-labs）の写し（stats2-course #209）。手で写したり直したりしない。
// テストで形を変えたいときは、そのテストの中で読み込みを書き換える（page.route）。
//   - public/sample/stats2.json       ← net/stats2.json（知識ネットワーク）
//   - tests/e2e/fixtures/book-stats2.json ← book/stats2.json（教科書。stats2-course の issue 850。前は手の写しで版の固定がなかった）
// 版は見本ごとに sample.lock.json に固定する（別々に取り込めるように、見本ごとに版を持つ）。
//   node scripts/sync-sample.mjs                     写しが固定した版の元と同じか（違えば止まる。npm run check）
//   node scripts/sync-sample.mjs --update [net|book] [コミット]  公開データの main（かそのコミット）を写し、版を固定し直す
//                                                    （見本を指さなければ両方。取り込んだら npm run check を通す）
import { readFileSync, writeFileSync } from "node:fs";

const LOCK = "sample.lock.json";
const REPO = "Watanabe-Masao/stats2-labs";
const SAMPLES = {
  net: { src: "net/stats2.json", dst: "public/sample/stats2.json" },
  book: { src: "book/stats2.json", dst: "tests/e2e/fixtures/book-stats2.json" },
};
const raw = async (ref, src) => {
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${ref}/${src}`);
  if (!r.ok) throw new Error(`${REPO}@${ref.slice(0, 7)} の ${src} を読めない（${r.status}）`);
  return r.text();
};
const readLock = () => {
  const l = JSON.parse(readFileSync(LOCK, "utf8"));
  // 前の形（net の見本1つだけ：{repo, ref, file}）も読む
  return l.samples ?? { net: { ref: l.ref } };
};

// 見本の組（stats2-course の issue 868 の S2-04）：教科書の見本が結ぶ語と教える語が、知識ネットワークの見本にある。
// 見本ごとに版を固定するので、片方だけ取り込むと、公開では起きない組（教科書が結ぶ語がネットワークにない）で画面の試験が走った
// （独立審査 2026-12-14：教科書 7320bd6 が結ぶ語 55 のうち 14 がネットワーク 92458b2 になかった）
function pairOk() {
  const net = JSON.parse(readFileSync(SAMPLES.net.dst, "utf8"));
  const book = JSON.parse(readFileSync(SAMPLES.book.dst, "utf8"));
  const course = net.course?.id ?? "stats2";
  const have = new Set((net.concepts ?? []).map((c) => (String(c.id).includes(":") ? c.id : `${course}:${c.id}`)));
  const want = new Set();
  for (const m of JSON.stringify(book).matchAll(/\[\[([\w-]+:TERM-[\w-]+)\|/g)) want.add(m[1]);
  for (const ch of book.chapters ?? [])
    for (const t of ch.teaches ?? []) want.add(t.includes(":") ? t : `${book.course}:${t}`);
  const miss = [...want].filter((t) => !have.has(t)).sort();
  if (miss.length) {
    console.error(
      `❌ 教科書の見本が結ぶ・教える語 ${miss.length} が、知識ネットワークの見本にない：${miss.slice(0, 8).join("・")}${miss.length > 8 ? " ほか" : ""}` +
        `（公開では起きない組。両方を同じ公開の版で取り込む：node scripts/sync-sample.mjs --update）`,
    );
    return false;
  }
  console.log(`✅ 見本の組：教科書の見本が結ぶ・教える語 ${want.size} は、どれも知識ネットワークの見本にある`);
  return true;
}

if (process.argv.includes("--update")) {
  const args = process.argv.slice(process.argv.indexOf("--update") + 1);
  const names = args.filter((a) => a in SAMPLES);
  let ref = args.find((a) => /^[0-9a-f]{40}$/.test(a));
  if (!ref) {
    const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN; // 回数の制限を避ける（なくても読める）
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
      headers: { "User-Agent": "knowledge-net-sync", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!r.ok) {
      console.error(`❌ ${REPO} の main を読めない（${r.status}）。コミットを渡して --update <コミット> でもよい`);
      process.exit(1);
    }
    ref = (await r.json()).sha;
  }
  const lock = readLock();
  for (const name of names.length ? names : Object.keys(SAMPLES)) {
    const { src, dst } = SAMPLES[name];
    writeFileSync(dst, await raw(ref, src));
    lock[name] = { ref };
    console.log(`取り込んだ：${dst}（${REPO}@${ref.slice(0, 7)} の ${src}）`);
  }
  writeFileSync(LOCK, JSON.stringify({ repo: REPO, samples: lock }, null, 1) + "\n");
  if (!pairOk()) process.exit(1);
} else {
  const lock = readLock();
  let bad = false;
  for (const [name, { src, dst }] of Object.entries(SAMPLES)) {
    const ref = lock[name]?.ref;
    if (!ref) {
      console.error(
        `❌ ${LOCK} に見本 ${name}（${dst}）の版がない（node scripts/sync-sample.mjs --update ${name} で固定する）`,
      );
      bad = true;
      continue;
    }
    let text;
    try {
      text = await raw(ref, src);
    } catch (e) {
      console.error(`❌ ${e.message}`);
      bad = true;
      continue;
    }
    if (text !== readFileSync(dst, "utf8")) {
      console.error(
        `❌ ${dst} が ${REPO}@${ref.slice(0, 7)} の ${src} と違う（手で直さない。node scripts/sync-sample.mjs --update ${name} で取り込む）`,
      );
      bad = true;
      continue;
    }
    console.log(`✅ 見本（${dst}）は ${REPO}@${ref.slice(0, 7)} の公開データと同じ`);
  }
  if (!pairOk()) bad = true;
  if (bad) process.exit(1);
}
