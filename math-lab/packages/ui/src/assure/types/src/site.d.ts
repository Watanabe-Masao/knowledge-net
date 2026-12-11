import { type Def, type Raw } from "./check";
/** ページ 1 つ：page は章と節の id、text は公開するページの本文（印は <span data-def …>…</span> のまま） */
export type SitePage = {
    page: string;
    text: string;
};
export type SiteInput = {
    definitions: {
        definitions: Def[];
    };
    data: Raw;
    pages: SitePage[];
};
export type SiteReport = {
    ok: boolean;
    /** 入力の誤り（確かめる物が無いなど）。あれば終了コード 2 */
    inputErrors: string[];
    /** 一致しない印（どこで・期待と実際・理由） */
    mismatches: {
        page: string;
        id: string;
        fmt?: string;
        expected?: string;
        actual: string;
        why: string;
    }[];
    /** 定義の本に書いた状態で求められなかった印（理由付き。段には数えない） */
    refused: {
        page: string;
        id: string;
        why: string;
    }[];
    /** 定義の本の誤り（恒等式・値域・出どころの例） */
    book: {
        kind: "恒等式" | "値域" | "出どころの例";
        def: string;
        detail: string;
    }[];
    /** 節ごとの印の無い数。上限の表に無い節は上限 0 */
    unmarked: {
        page: string;
        count: number;
        limit: number;
        over: boolean;
        items: {
            text: string;
            around: string;
        }[];
    }[];
    /** 上限の表の誤り（本文に無い節の上限。節の名前が変わったのに表が古い） */
    limitErrors: string[];
    /** 数：印・一致・保証の段ごと */
    summary: {
        pages: number;
        marks: number;
        matched: number;
        byLevel: Record<string, number>;
        refused: number;
        unmarked: number;
        book: {
            identities: number;
            ranges: number;
            examples: number;
        };
    };
};
/** 入力を照らす。投げない（読めない印は、その印の理由になる）。 */
export declare function checkSite(input: SiteInput, limits?: Record<string, number>): SiteReport;
/** 入力を読む。本文は texts.json（[{page, text}]）か、--html のフォルダーの .html（page はフォルダーからの道。.html を除く）。
 *  marks.json は読まない（印は本文から拾う）。置いてあれば、古い形のままの誤りとして止める。 */
export declare function readSite(dir: string, htmlDir?: string): SiteInput;
