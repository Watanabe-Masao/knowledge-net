// 教科書の動く図のモード（stats2-course の issue 792・799 の S4）。計算エンジン（engine）に新しい計算を足さず、
// 数は版の定義の本（play.book。教材の content/definitions.yaml から build が入れる）を Assure の束の show で求める
// （渡辺さん 2026-12-10：9つのモードは Tally の上に Assure で）。画面は描くだけ。
// 定義の id は「stats2:scene:モード:名前」。データの名前は場面の状態の項目と同じ（率は % の整数を割合の文字にして渡す）。
// 定義の本がない・求められないときは数を「—」にし、理由を図の説明に書く（黙って別の計算で埋めない）。
import { showAligned } from "./assure/assure-bind.mjs";
import { num, type ModeDef, type SceneState } from "./sceneCore";

type Book = { definitions: unknown[] };
type Data = Record<string, string>;
type R = { text: string } | { why: string };

/** % の整数（25・−10）を割合の文字（"0.25"・"-0.1"）にする。浮動小数を経ない（文字で小数点を2桁ずらす） */
export const pctToRate = (p: number): string => {
  const n = Math.round(p);
  const neg = n < 0,
    d = String(Math.abs(n)).padStart(3, "0");
  const t = `${d.slice(0, -2)}.${d.slice(-2)}`.replace(/\.?0+$/, "").replace(/^0+(?=\d)/, "");
  return t === "" || t === "0" ? "0" : `${neg ? "-" : ""}${t}`;
};

/** 定義の id の数を、並べて比べる組ごとに同じ桁の文字で（Assure の showAligned。「27.6」と「27.60」を並べない。
 *  桁はちょうど書ける最小の桁のいちばん大きい桁で、上限 max）。求められなければ理由 */
function aligned(
  book: Book | undefined,
  ids: string[],
  data: Data,
  kind: "num" | "pct",
  max: number,
): ({ text: string } | { why: string })[] {
  if (!book) return ids.map(() => ({ why: "この版には数を求める定義の本がない" }));
  // 束の型は Assure の定義の本（Book）。版の JSON をそのまま渡す（形の確かめは束がする）
  const r = showAligned(
    book as never,
    ids.map((id) => ({ id, data })),
    kind,
    max,
  );
  return r.ok ? r.texts.map((text) => ({ text })) : ids.map(() => ({ why: r.reason }));
}
const txt = (r: { text: string } | { why: string }) => ("text" in r ? r.text : "—");
/** 図の長さにだけ使う数（細かい桁は図に効かない。表に出す数は show の文字） */
const len = (r: { text: string } | { why: string }) => ("text" in r ? Number(r.text.replace("−", "-")) : 0);
const pctOf = (st: SceneState, k: string) => pctToRate(num(st, k));

const C = "stats2:scene:chain:";
/** 増減を重ねる（割合ラボの chain。第6章 6.4）：最初の値と2回の増減率から、途中と最後の値・全体の増減率・率の和・元に戻す率 */
const chain: ModeDef = {
  name: "増減を重ねる",
  defaults: { x0: 1000, r1: 20, r2: -20 },
  fields: [
    { key: "x0", label: "最初の値", chip: "最初", min: 10, max: 2000, step: 10 },
    { key: "r1", label: "1回目の増減率（%）", chip: "1回目", min: -50, max: 50, step: 1, show: (v) => `${v}%` },
    { key: "r2", label: "2回目の増減率（%）", chip: "2回目", min: -50, max: 50, step: 1, show: (v) => `${v}%` },
  ],
  draw(st, { book }) {
    const data: Data = { x0: String(Math.round(num(st, "x0", 1000))), r1: pctOf(st, "r1"), r2: pctOf(st, "r2") };
    const [x0, x1, x2] = aligned(book, [`${C}start`, `${C}mid`, `${C}final`], data, "num", 2) as [R, R, R];
    const [factor] = aligned(book, [`${C}factor`], data, "num", 4) as [R];
    const [total, sum] = aligned(book, [`${C}total`, `${C}sum`], data, "pct", 2) as [R, R];
    const [back] = aligned(book, [`${C}back`], data, "pct", 2) as [R];
    const why = [x0, x1, x2, factor, total, sum, back].find((r) => "why" in r);
    return {
      view: {
        kind: "lengths",
        rows: [
          { label: "最初", value: len(x0), text: txt(x0) },
          { label: "1回目のあと", value: len(x1), text: txt(x1) },
          { label: "2回目のあと", value: len(x2), text: txt(x2) },
        ],
        label: `最初 ${txt(x0)}、1回目のあと ${txt(x1)}、2回目のあと ${txt(x2)} の長さ`,
      },
      stats: [
        { key: "factor", label: "倍率の積 (1＋r₁)(1＋r₂)", value: txt(factor) },
        { key: "total", label: "全体の増減率", value: "text" in total ? `${total.text}%` : "—" },
        { key: "sum", label: "率を足すと", value: "text" in sum ? `${sum.text}%` : "—" },
        { key: "back", label: "元に戻す率（1回目のあとから）", value: "text" in back ? `${back.text}%` : "—" },
      ],
      label: why
        ? `数を求められない：${(why as { why: string }).why}`
        : `2回目の基準は1回目のあとの値なので、率を足さずに倍率を掛ける。全体 ${txt(total)}%、率の和 ${txt(sum)}%`,
    };
  },
};

export const MODES_BOOK: Record<string, ModeDef> = { chain };
