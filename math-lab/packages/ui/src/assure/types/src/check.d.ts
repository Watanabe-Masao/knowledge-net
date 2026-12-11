type Expr = {
    if: Expr;
    then: Expr;
    else: Expr;
} | {
    call: string;
    args: Expr[];
} | {
    data: string;
} | {
    def: string;
} | {
    num: string;
};
export type Def = {
    id: string;
    meaning: string;
    expr: Expr;
    identities?: {
        why: string;
        equals: Expr;
    }[];
    /** 出どころの例。段 3 に数えるのは、外の出どころ（持ち主・文献・公の答え）の例だけ。文献と公の答えは場所（locator）が要る。文字だけの source（種類の無い物）は確かめるが段 3 に数えない */
    examples?: {
        data: Record<string, string>;
        answer: string;
        source: string | ExampleSource;
    }[];
    /** 求められないと決めてある状態（例：基準が 0）。when は 0 か 1 になる式。ここに当たらない「求められない」は止める */
    refuse_when?: {
        when: Expr;
        why: string;
    }[];
    /** 値域：意味から決まる、取りうる値の範囲（例：増減率は −1 以上、割合は 0 以上 1 以下）。端は含む。open で含まない端を書く */
    range?: {
        min?: string;
        max?: string;
        open?: ("min" | "max")[];
        why: string;
    };
};
export type Raw = Record<string, string | string[]>;
export type ExampleSource = {
    kind: "持ち主" | "文献" | "公の答え" | "教材自身";
    where: string;
    locator?: string;
};
/** 段 3 に数えてよい出どころか（外の種類で、文献・公の答えは場所まで書いた物） */
export declare function externalSource(s: string | ExampleSource): boolean;
export type Finding = {
    kind: "def" | "data";
    id: string;
    fmt?: string;
    page: string;
    expected?: string;
    ok: boolean;
    why?: string;
    /** 印の場所（章と節の id など。教材の印の一覧から） */
    where?: string;
    /** 保証の段：1＝Tally の関数だけで計算した、2＝ページの文字が定義どおり、3＝外の出どころの例も通った。求められない印は 0（段に数えない） */
    level: 0 | 1 | 2 | 3;
    /** 定義の本に書いた状態で求められなかった印（一致には数えるが、段には数えない） */
    refusedAs?: string;
};
export type Report = {
    findings: Finding[];
    identities: {
        def: string;
        why: string;
        ok: boolean;
        detail?: string;
    }[];
    examples: {
        def: string;
        source: string;
        ok: boolean;
        detail?: string;
    }[];
    /** 値域：ページの元のデータと、出どころの例のデータの両方で当てる */
    ranges: {
        def: string;
        on: string;
        ok: boolean;
        detail?: string;
    }[];
    /** 印の無い数（id も元のデータも付いていない数）。文の中の位置の手掛かり付き */
    unmarked: {
        text: string;
        around: string;
    }[];
};
/** 印 1 つ：計算した数（def）か元のデータ（data）。args は、定義の中のデータの名前を元のデータの別の名前に読み替える（同じ定義を別のデータに当てるとき） */
export type Mark = {
    page?: string;
    kind: "def" | "data";
    id: string;
    fmt?: string;
    refused?: string;
    text: string;
    args?: Record<string, string>;
    at?: string;
};
/** ページの文字から印を拾う。印に書けるのは data-def／data-data・data-fmt・data-refused・data-args（読み替え）・data-at（並びの何番目。0 から） */
export declare function parseMarks(page: string): Mark[];
/** 印 1 つを、定義の本と元のデータで計算し直して比べる。 */
export declare function checkMark(defs: Def[], raw: Raw, m: Mark): Finding;
/** 定義の本そのものの確かめ：恒等式・値域・出どころの例。恒等式と値域は、元のデータと出どころの例のデータの両方で当てる（1 組のデータで偶然合うのを避ける）。 */
export declare function checkBook(defs: Def[], raw: Raw): Pick<Report, "identities" | "examples" | "ranges">;
/**
 * 印の無い数を数える（2026-12-11。数え方の決まり）。
 * 何を数とみなすか：本文の中の、数字の並び（全角も。小数点・桁区切りのコンマを含む）。迷う物は数える（見逃すより、数えすぎて目に見える方がよい）。
 * 数えない物（数でない、と確かに言える物だけ）：
 *   1. 印の中（照合する）と、タグの中（図の座標・大きさなどの属性）
 *   2. 見出し（# で始まる行、<h1>〜<h6>）
 *   3. 番号の語：第N章・節・部・問・項・版、N章・N節（「6.4節」「第6章」「7章」）、§N.N
 *   4. 日付と時刻：N年・N月・N月N日・YYYY-MM-DD・YYYY/MM/DD・H:MM（「20日」だけは場面の数かもしれないので数える）
 *   5. 記号の付いた番号・ID：英字で始まる語に続く数（U04・CH-06・TERM-12・x2・x_1）と # に続く数（#792）、コードの中（`…`・<code>）。
 *      - は、前に英字があるときだけ ID の一部とみなす（25-10・100-80・-5 の数は数える）
 *   6. 行の頭の箇条書きの番号（「1. 」「1) 」）
 * 「7.2」のような節の参照は、本文に裸で書くと数に数える。数えたくなければ「7.2節」か「§7.2」と書く。
 */
export declare function countUnmarked(page: string): {
    text: string;
    around: string;
}[];
/** ページ（印の付いた文字）・定義の本・元のデータを照らす。 */
export declare function check(page: string, book: {
    definitions: Def[];
}, raw: Raw): Report;
export {};
