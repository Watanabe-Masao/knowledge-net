// 確かめる対象：Assure の結び付けの束の写し（src/assure/assure-bind.mjs）が、固定した版の sha256 と同じか。
// 想定する故障：写しを手で直す・別の版を写して lock を直し忘れる（教材の照合と画面の計算が違う束になる）。
// 見つけ方：写しの sha256 を lock と比べる。教材の側（stats2-course の sync_schema.py）と同じ確かめ方を画面の側にも置く。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL("../src/assure/", import.meta.url);
describe("Assure の束の写し", () => {
  it("sha256 が lock と同じ", () => {
    const lock = JSON.parse(readFileSync(new URL("assure.lock.json", dir), "utf8"));
    const sha = createHash("sha256")
      .update(readFileSync(new URL("assure-bind.mjs", dir)))
      .digest("hex");
    expect(sha).toBe(lock["assure-bind.mjs"]);
  });
});
