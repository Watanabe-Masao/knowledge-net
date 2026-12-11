import { type Datum } from "../vendor/tally-math/tally-math.mjs";
/** Tally の関数の一覧（ID・引数・定義）。定義の本を書くときに読む（計算はしない）。 */
export declare const TALLY_CATALOG: {
    id: string;
    kind: "pure" | "composite";
    params: string[];
    definition: string;
}[];
/** 定義の式の節：Tally の ID の呼び出し・元のデータの名前・ほかの定義・数・場合分け。
 *  場合分け { if, then, else }：if は 0 か 1 になる式（P-EQ・P-LT・P-LE など）。1 なら then、0 なら else だけを計算する（選ばなかった側は計算しない。例：分母が 0 なら 0）。 */
export type Expr = {
    readonly if: Expr;
    readonly then: Expr;
    readonly else: Expr;
} | {
    readonly call: string;
    readonly args: readonly Expr[];
} | {
    readonly data: string;
} | {
    readonly def: string;
} | {
    readonly num: string;
};
export type Definition = {
    readonly id: string;
    readonly meaning: string;
    readonly source?: {
        readonly where: string;
        readonly what: string;
    };
    readonly expr: Expr;
    readonly identities?: readonly {
        readonly why: string;
        readonly equals: Expr;
    }[];
    /** 出どころの例（照合が当てる。段 3 に数えるのは外の出どころ：持ち主・文献・公の答え。文献と公の答えは locator も） */
    readonly examples?: readonly {
        readonly data: Readonly<Record<string, string>>;
        readonly answer: string;
        readonly source: string | {
            readonly kind: "持ち主" | "文献" | "公の答え" | "教材自身";
            readonly where: string;
            readonly locator?: string;
        };
    }[];
    /** 求められないと決めてある状態（照合が当てる。ここに当たらない「求められない」は照合で止まる） */
    readonly refuse_when?: readonly {
        readonly when: Expr;
        readonly why: string;
    }[];
    readonly range?: {
        readonly min?: string;
        readonly max?: string;
        readonly open?: readonly ("min" | "max")[];
        readonly why: string;
    };
};
export type Book = {
    readonly definitions: readonly Definition[];
};
export type Data = Readonly<Record<string, string | readonly string[]>>;
export type Bound = {
    readonly ok: true;
    readonly value: Datum;
    readonly via: readonly string[];
} | {
    readonly ok: false;
    readonly reason: string;
};
export type Shown = {
    readonly ok: true;
    readonly text: string;
    readonly via: readonly string[];
} | {
    readonly ok: false;
    readonly reason: string;
};
/** 定義の id で式を引き、元のデータで計算する。 */
export declare function bind(book: Book, id: string, data: Data): Bound;
/**
 * 見せる文字にする。書式：num:d（小数第 d 位まで）・pct:d（×100 して小数第 d 位まで）・pctabs:d（絶対値を ×100）。
 * ×100 と絶対値は Tally の関数で計算する。負の数の印は「−」。
 */
export declare function show(book: Book, id: string, data: Data, fmt: string): Shown;
/**
 * 並べて比べる数を、同じ桁で見せる（同じページに「27.6」と「27.60」が並ばないように）。
 * kind：num（そのまま）・pct（×100）・pctabs（絶対値を ×100）。桁は、それぞれがちょうど書ける最小の桁のいちばん大きい桁（maxDigits まで）。
 * 返す fmt（例 pct:1）を、ページの印（data-fmt）に書けば、照合はその桁で確かめる。
 */
export declare function showAligned(book: Book, items: readonly {
    readonly id: string;
    readonly data: Data;
}[], kind: "num" | "pct" | "pctabs", maxDigits: number): {
    ok: true;
    fmt: string;
    texts: string[];
} | {
    ok: false;
    reason: string;
};
