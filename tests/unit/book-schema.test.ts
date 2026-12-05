// 確かめる対象：教材の教科書の書き出し（見本 tests/e2e/fixtures/book-stats2.json）が型 kn-book-v1 に合い、型が部品の取り違えを止めること（stats2-course の issue 717）。
// 想定する故障：教材の build と画面の型がずれ、画面が読めない部品を出す。型がゆるく、知らない部品の種類や節の印の形を通す。
// 見つけ方：Ajv で見本を照らし、わざと崩した写し（知らない部品・節の印の形）が落ちるか。既存との違い：schema-v2.test は芯の型
import { describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import { readFileSync } from "node:fs";

const schema = JSON.parse(readFileSync(new URL("../../schema/kn-book-v1.json", import.meta.url), "utf8"));
const book = JSON.parse(readFileSync(new URL("../e2e/fixtures/book-stats2.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: false });
const ok = ajv.compile(schema);

describe("教科書の型 kn-book-v1", () => {
  it("見本は型に合う", () => {
    expect(ok(book), JSON.stringify(ok.errors)).toBe(true);
  });
  it("知らない部品の種類・節の印の形は止める", () => {
    const bad = structuredClone(book);
    const ch = bad.chapters.find((c: { sections?: unknown[] }) => c.sections);
    ch.sections[0].blocks.push({ t: "video", src: "x" });
    expect(ok(bad)).toBe(false);
    const bad2 = structuredClone(book);
    bad2.chapters.find((c: { sections?: unknown[] }) => c.sections).sections[0].id = "intro";
    expect(ok(bad2)).toBe(false);
  });
});
