// 教材が書き出したデータ（kn-schema v2）を読み、検査して、1つのネットワークにまとめる。
// 型は schema/kn-schema-v2.json（v1 は M7 で外した。stats2-course #267）。Ajv でそのまま検査する。下の TypeScript の型はそれを写したもの。
// 読んだあとで画面の形に写す（toScreen：条件の行を文の一覧と区分に分ける・学ぶ順の足すを前提知識の行にする）。
import { handsSupported, type HandsData, type ScenePlay } from "@math-lab/ui";
import Ajv2020 from "ajv/dist/2020";
import screenKinds from "./screen-kinds.json";
import schemaV2 from "../schema/kn-schema-v2.json";
import experimentSchema from "../schema/kn-experiment-v1.json";
import bookSchema from "../schema/kn-book-v1.json";
import kinds from "./generated/relation-types.json";

export type Symbol = {
  symbol: string;
  meaning: string;
  range?: string;
  /** 木の葉から指す名前 */ key?: string;
  /** この記号が表す概念（教材名:ID）。木をたどってその概念の式へ開く */ concept?: string;
  /** どの確率変数の記号か（μ は X の期待値なら X） */ of?: string;
  /** 定義域（値を入れて計算するときの範囲） */ domain?: {
    min?: number | string;
    max?: number | string;
    minOpen?: boolean;
    maxOpen?: boolean;
    integer?: boolean;
    nonzero?: boolean;
  };
  kind?: "value" | "data" | "rv" | "param" | "index" | "const";
};
/** 式の分解の木（schema の formulaNode）。計算・展開・表示は math-lab の部品が受け持つ。 */
export type FormulaNode =
  | { sym: string }
  | { num: number }
  | {
      op: "eq" | "add" | "sub" | "mul" | "div" | "pow" | "neg" | "sqrt" | "abs" | "sum" | "prod" | "int" | "fn";
      args: FormulaNode[];
      name?: string;
      var?: string;
      lower?: FormulaNode;
      upper?: FormulaNode;
    };
/** 数理ラボへの参照（概念・関係で共通）。url は教材の build が作る。 */
export type LabRef = {
  id: string;
  preset?: string;
  purpose?: string;
  title?: string;
  url: string;
  kind?: "tour" | "check";
  /** JS の部品で描く形（型の改訂27）。あれば iframe ではなく場面の部品で描く */ play?: import("@math-lab/ui").ScenePlay;
};
export type FigRef = { id: string; url: string; url_dark?: string; caption?: string };
export type Formula = {
  id?: string;
  tex: string;
  label?: string;
  symbols?: Symbol[];
  tree?: FormulaNode;
  parts?: { path: number[]; name: string; meaning: string }[];
  /** なぜこの式で求まるかの段（型の改訂30） */ why?: {
    steps: { title: string; text: string; parts?: number[] }[];
    note?: string;
  };
};
export type Concept = {
  id: string;
  name: string;
  en?: string;
  /** heading：文脈の見出し（型 v2 の改訂6。製本 ① の 2。stats2-course の issue 302）。自分の定義を持たず、heading_of で共有する概念を指す */
  status: "filled" | "skeleton" | "stub" | "heading";
  version: number;
  /** 定義1文と分類（骨格の段から。#105） */ short?: string;
  category?: string;
  /** 語の印の URL（型の改訂34。stats2-course #220）。読むのは iconAllowed を通ったものだけ */
  icon?: string;
  /** 意味のまとまりの id（型の改訂35。stats2-course #228） */
  group?: string;
  /** 型の改訂25（stats2-course #188）：つまり・この概念で考える問い・概要の図（分布の棒をその場で描く設定） */
  gist?: string;
  question?: string;
  chart?: {
    kind:
      | "binom"
      | "bernoulli"
      | "poisson"
      | "geom"
      | "hyper"
      | "uniform"
      | "expo"
      | "normal"
      | "t"
      | "chi2"
      | "f"
      | "hist"
      | "boxplot"
      | "centers"
      | "scatter"
      | "line"
      | "bars"
      | "bands"
      | "pie";
    n?: number;
    p?: number;
    lam?: number;
    r?: number;
    N?: number;
    K?: number;
    kmax?: number;
    a?: number;
    b?: number;
    mu?: number;
    sigma?: number;
    df?: number;
    d1?: number;
    d2?: number;
    ticks?: number[];
    shade?: ({ from: number; to: number; label?: string } | { outside: [number, number]; label?: string })[];
    overlay?: { mu: number; sigma: number; label?: string };
    data?: number[];
    start?: number;
    width?: number;
    classes?: number[][];
    density?: boolean;
    mark?: number;
    cumulative?: boolean;
    box?: number[];
    axis_label?: string;
    /** 箱ひげ図の行か、帯グラフの行（[全体の名前, [度数, …]]。型の改訂21） */
    rows?: ({ label?: string; data: number[] } | [string, number[]])[];
    /** 型の改訂21（stats2-course の issue 696）：棒グラフ・円グラフ・帯グラフ */
    bars?: [string, number][];
    parts?: [string, number][];
    cats?: string[];
    total?: boolean;
    mark_extremes?: boolean;
    decimals?: number;
    fence?: boolean;
    mean?: boolean;
    step?: number;
    lo?: number;
    hi?: number;
    show?: "cov" | "resid" | "fit";
    points?: number[][];
    sets?: { label: string; points: number[][]; adjust?: number }[];
    x?: { label: string; lo: number; hi: number; step?: number };
    y?: { label: string; lo: number; hi: number; step?: number };
    unbiased?: boolean;
    values?: boolean;
    r2?: boolean;
    slope_only?: boolean;
    series?: { label?: string; values: number[]; show_values?: boolean }[];
    labels?: string[];
    geom?: boolean;
    smooth?: number;
    ma?: number;
    zero?: boolean;
    unit?: string;
    note?: string;
  };
  definition?: string;
  principle?: string;
  formulas?: Formula[];
  /** 式の作業台（#110） */ workspace?: {
    formula: number;
    vary: string[];
    over: string;
    mean?: number;
    linear?: number;
    /** 開いたときの記号の値（型の改訂10。stats2-course の issue 608） */
    initial?: Record<string, number>;
  };
  /** 型の改訂15：期待値の値の表の作業台 */ table_workspace?: import("@math-lab/ui").TableWorkspaceData;
  /** 型の改訂19：連続の分布の作業台（パターン3。stats2-course の issue 608） */ curve_workspace?: import("@math-lab/ui").CurveWorkspaceData;
  /** 型の改訂20：データの作業台（パターン4。stats2-course の issue 673） */ data_workspace?: import("@math-lab/ui").DataWorkspaceData;
  conditions?: { math: string[]; data?: string[] };
  /** 成立条件の区分（型の改訂38。stats2-course #249）：conditions の行ごとに 要件・仮定・目安。kind のない行はデータで確かめる手掛かり */
  conditions_detail?: ConditionDetail[];
  /** 基準にする定義の式の id（型の改訂38） */
  basis_formula?: string;
  /** v2 原本の基準の定義。定理の要件を関係から参照表示するためにも使う。 */
  basis?: { text: string; terms?: string[] };
  /** 文脈の見出し（型 v2 の改訂6）：共有する概念の id・対応・対象の違い・文脈の違い */
  heading_of?: {
    concept: string;
    correspondence: string;
    object_diff: string;
    context_diff: string;
    /** 文脈ごとの構造（型 v2 の改訂7）：取り方・H₀・この文脈の成立条件の行 */
    context?: {
      sampling: string;
      null_hypothesis: { text: string; terms?: string[] };
      conditions?: ConditionDetail[];
    };
  };
  /** 姿が命題の概念（定理）が持つ主張の id（型 v2。stats2-course #287） */
  claims?: string[];
  example?: string;
  counterexample?: string;
  misconceptions?: { misconception: string; correction: string; labs?: LabRef[] }[];
  /** 文の下に並べる語の札（型 v2 の改訂24。stats2-course の issue 934）。教材が文ごとに決めた概念の id。あれば字の一致（termsIn）で
   *  拾わない（「結論を広げたい範囲で」の「範囲」が、統計量の〈範囲〉に結ばれた）。欄がないなら、その文には札を出さない */
  words?: ConceptWords;
  sources?: { title: string; locator?: string; url?: string }[];
  units: string[];
  problems: string[];
  labs?: LabRef[];
  counterexample_labs?: LabRef[];
  figures?: FigRef[];
};
/** 成立条件の1行（型の改訂38）。要件＝定義を満たさない／仮定＝保証が使えない（偽とは限らない）／目安＝適用を勧められない（精度を別に確かめる） */
export type ConditionDetail = {
  text: string;
  scope?: "math" | "data";
  kind?: "要件" | "仮定" | "目安";
  claim?: string;
  outside?: string;
  terms?: string[];
  target?: string;
  source?: { title: string; locator?: string; url?: string };
};
export type Relation = {
  id: string;
  version: number;
  from: string;
  to: string;
  type: string;
  /** v2 の種類ごとの項目（stats2-course docs/schema-v2-design.md の 3.1） */
  fix?: string;
  fix_text?: string;
  operation?: string;
  theorem?: string;
  reversible?: boolean;
  use_form?: string;
  claim?: string;
  properties?: string[];
  same?: string;
  differ?: string;
  from_form?: string;
  to_form?: string;
  description: string;
  gist?: string;
  /** 比べる軸：対比で、何について違うのか（型の改訂36） */
  axis?: string;
  conditions?: string[];
  conditions_detail?: ConditionDetail[];
  mode?: "exact" | "approximation" | "limit";
  derivation?: string;
  units: string[];
  labs?: LabRef[];
  figures?: FigRef[];
  /** 開いたときの段（型の改訂26）。対比は same・differ・so、変換は origin・operation・result */
  /** このつながりで考える問い（型の改訂28） */ question?: string;
  /** このつながりが効く式の部品（型の改訂29） */ focus?: { formula: string; parts: number[] };
  stages?: { same?: string; differ?: string; so?: string; origin?: string; operation?: string; result?: string };
  /** 開いたときの図（型の改訂26）。数は engine から */
  chart?:
    | { kind: "pair"; a: ChartDist; b: ChartDist; note?: string }
    | { kind: "normal"; n: number; p: number; note?: string };
};
export type ChartDist = {
  model: "binom" | "hyper" | "poisson";
  n?: number;
  p?: number;
  total?: number;
  success?: number;
  lambda?: number;
  label: string;
};
export type Derivation = {
  id: string;
  version: number;
  premises: string[];
  conclusion: string;
  statement: string;
  steps: string[];
  conditions: string[];
  units: string[];
};
export type Unit = {
  id: string;
  number: string;
  title: string;
  url?: string;
  /** まとまり（学習・問題集のタブで分ける。型の改訂12） */ group?: string;
  /** 単元のページ（型の改訂9。stats2-course の issue 596）：入口の問い・分かるようになること・段ごとのゴールと目安 */
  entry?: string;
  goal?: string;
  stages?: { id: string; name: string; goal?: string; evidence?: string }[];
  /** 分かるようになること（goal）の下の語の札（型 v2 の改訂24。issue 934）。あれば字の一致で拾わない */ words?: {
    goal?: string[];
  };
  /** 問題の一覧（id・段階の名前・問題文の始め。解いた記録は持たない） */ problems?: {
    id: string;
    stage: string;
    prompt: string;
  }[];
};
/** 実験室の定義（型の改訂9。中身は math-lab の ExperimentDef と同じ形） */
export type ExperimentData = import("@math-lab/ui").ExperimentDef;
export type WalkTexts = import("@math-lab/ui").WalkTexts;
export type ApplyTexts = import("@math-lab/ui").ApplyTexts;
/** v2 の主張（stats2-course #263）。概念のページに、その概念が出る主張を条件と一緒に出す（stats2-course の issue 188・291） */
export type Claim = {
  id: string;
  label?: string;
  kind: string;
  statement: { text: string; tree?: FormulaNode };
  premises?: { subjects?: string[]; predicates?: string[] };
  conclusion?: { subjects?: string[]; predicates?: string[] };
  /** 条件の行（型の condition）。画面の形（conditions_detail）には toScreen が写す */
  conditions?: unknown[];
  conditions_detail?: ConditionDetail[];
  gist?: string;
  labs?: LabRef[];
  figures?: string[];
  version: number;
};
/** v2 の学ぶ順の足す・外す */
export type Learning = {
  id: string;
  op: "add" | "remove";
  from: string;
  to: string;
  reason: string;
  version: number;
  units?: string[];
  question?: string;
  focus?: Relation["focus"];
};
/** 仕上がりの学ぶ順の1組（型 v2 の改訂4。教材の build が候補＋足す−外すを求めて書く。stats2-course の issue 266） */
export type LearningEdge = { from: string; to: string; source: "candidate" | "add"; via: string };
export type CourseData = {
  schema: "kn-schema";
  version: 1 | 2;
  claims?: Claim[];
  learning?: Learning[];
  learning_order?: LearningEdge[];
  schema_revision?: number;
  experiment_revision?: number;
  course: {
    id: string;
    title: string;
    units: Unit[];
    pillars?: { id: string; name: string; categories: string[] }[];
    groups?: Group[];
    /** 関係図の決まりで書き終えた分類（型の改訂36。stats2-course #232） */
    relation_map_ready?: string[];
    /** まとまりの間の関係（型の改訂37。stats2-course #240） */
    group_relations?: (Omit<GroupRelation, "relations"> & { relations?: string[] })[];
  };
  concepts: Concept[];
  relations: Relation[];
  derivations: Derivation[];
  experiments?: ExperimentData[];
  walk_texts?: WalkTexts;
  apply_texts?: ApplyTexts;
};
export type Kind = { definition: string; reading: string; trace: boolean; required: string[] };
/** 型 v2 の種類（relation-types.yaml の types_v2。stats2-course #263）。線の見方の一覧は、移行の期間は v1 の種類のまま */
export const KINDS_V2 = ((kinds as { types_v2?: object }).types_v2 ?? {}) as unknown as Record<string, Kind>;
/** 種類の定義を v1・v2 のどちらからでも引く */
export const kindOf = (t: string): Kind | undefined => (t === LEARNING_KIND ? LEARNING_KIND_DEF : KINDS_V2[t]);
/** 学ぶ順の足すの読み方（前提知識。たどる） */
const LEARNING_KIND_DEF: Kind = {
  definition: "B を学ぶのに、A を先に知っておきたい（製本 ⑥）",
  reading: "□ は ■ の前提知識",
  trace: true,
  required: [],
};
export const MODES = kinds.modes as Record<string, string>;

/** この画面が知っている型 v2 の改訂番号（schema/kn-schema-v2.json の x-revision） */
export const REVISION_V2 = (schemaV2 as { "x-revision"?: number })["x-revision"] ?? 1;
/** この画面が知っている実験室の拡張の改訂番号（schema/kn-experiment-v1.json の x-revision。stats2-course issue 211） */
export const EXPERIMENT_REVISION = (experimentSchema as { "x-revision"?: number })["x-revision"] ?? 1;

// 型は芯（kn-schema-v2.json）と実験室の拡張（kn-experiment-v1.json）の2つ。芯の experiments が拡張を指し、拡張は芯の共通の部品を指す
const ajv = new Ajv2020({ allErrors: true, validateFormats: false, strictSchema: false });
ajv.addSchema(experimentSchema);
const validateCourseV2 = ajv.compile(schemaV2);
/** 読むときの型（stats2-course issue 207）：知らない項目を拒む指定（additionalProperties: false）だけを外した写し。
 *  教材が画面より先に新しい改訂（任意の項目の追加）で公開しても、教材ごと外さずに、知っている項目だけで表示する。
 *  型は1か所のまま（元の型から作る）。Ajv の removeAdditional は、どれか1つに合う形（式の木など）の検査の途中で
 *  知っている項目まで消すので使わない。書き出す側（教材の build）は元の厳しい型で検査する */
export const relaxSchema = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(relaxSchema)
    : x && typeof x === "object"
      ? Object.fromEntries(
          Object.entries(x).map(([k, v]) => [k, k === "additionalProperties" && v === false ? true : relaxSchema(v)]),
        )
      : x;
const readAjv = new Ajv2020({ allErrors: true, validateFormats: false, strictSchema: false }).addSchema(
  relaxSchema(experimentSchema) as object,
);
const validateReadV2 = readAjv.compile(relaxSchema(schemaV2) as object);
const validateReadBook = readAjv.compile(relaxSchema(bookSchema) as object);

/** 型に合わなければ、どこが合わないかの一覧を返す（空なら合っている）。 */
export function schemaErrors(data: unknown): string[] {
  if (!isV2(data)) return ["(全体) version は 2（型 v1 の教材は M7 で読まなくなった）"];
  const v = validateCourseV2;
  if (v(data)) return [];
  return (v.errors ?? []).map((e) => `${e.instancePath || "(全体)"} ${e.message ?? ""}`.trim());
}
const isV2 = (data: unknown) => (data as { version?: number } | null)?.version === 2;

/** v2 の条件の行（object）を、画面の形（文の一覧と区分の写し）に写す */
type V2Cond = {
  text: string;
  kind?: "要件" | "仮定" | "目安";
  outside?: string;
  terms?: string[];
  approx?: string;
  target?: string;
};
const condDetail = (c: V2Cond): ConditionDetail => ({
  text: c.text,
  ...(c.kind ? { kind: c.kind } : {}),
  ...(c.outside ? { outside: c.outside } : {}),
  ...(c.terms ? { terms: c.terms } : {}),
  ...(c.approx ? { target: c.approx } : {}),
});
/**
 * ⑤ の種類を、画面が描く種類の名前に写す表（src/screen-kinds.json。教材の公開の前の確かめ〔stats2-course の build/screen_check.py〕が読む）。
 * M7（stats2-course の issue 267）から、画面は ⑤ の種類のまま描くので、写し先は同じ名前（渡辺さん 2026-11-10：印と色の案）。
 */
export const SCREEN_KIND_OF_V2: Record<string, string> = screenKinds.v2_to_screen;

/** 学ぶ順の足す（前提知識）を、関係と同じ部品で描くときの種類の名前（⑤ の種類ではない。stats2-course の issue 266・267） */
export const LEARNING_KIND = "前提知識";

/** v2 のデータを、画面が読む形に写す。種類は ⑤ のまま。条件の行は文と区分に分ける */
export function toScreen(d: CourseData): CourseData {
  if (d.version !== 2) return d;
  const relations = d.relations.map((r) => {
    const rows = (r.conditions ?? []) as (string | V2Cond)[];
    const objs = rows.filter((x): x is V2Cond => typeof x === "object");
    return {
      ...r,
      type: SCREEN_KIND_OF_V2[r.type] ?? r.type,
      conditions: rows.map((x) => (typeof x === "string" ? x : x.text)),
      ...(objs.length ? { conditions_detail: objs.map(condDetail) } : {}),
    };
  });
  const concepts = d.concepts.map((c) => {
    const cond = c.conditions as unknown;
    if (!Array.isArray(cond)) return c;
    const rows = cond as V2Cond[];
    return {
      ...c,
      ...(rows.length ? { conditions: { math: rows.map((x) => x.text) } } : { conditions: undefined }),
      ...(rows.length ? { conditions_detail: rows.map((x) => ({ ...condDetail(x), scope: "math" as const })) } : {}),
    } as Concept;
  });
  // 学ぶ順の足す（op: add）は、前提知識の行として関係と同じ部品で描く（画面の原則 4。M6 の前は前提 learning の関係だった。stats2-course の issue 266）
  const known = new Set(relations.map((r) => r.id));
  const adds = (d.learning ?? [])
    .filter((x) => x.op === "add" && !known.has(x.id))
    .map((x) => ({
      id: x.id,
      version: x.version,
      from: x.from,
      to: x.to,
      type: LEARNING_KIND,
      description: x.reason,
      units: x.units ?? [],
      ...(x.question ? { question: x.question } : {}),
      ...(x.focus ? { focus: x.focus } : {}),
    }));
  const claims = d.claims?.map((c) => {
    const rows = (c.conditions ?? []).filter((x): x is V2Cond => typeof x === "object" && x !== null);
    return rows.length
      ? { ...c, conditions_detail: rows.map((x) => ({ ...condDetail(x), scope: "math" as const })) }
      : c;
  });
  return { ...d, relations: [...relations, ...adds], concepts, ...(claims ? { claims } : {}) };
}

/**
 * 概念のページに出す主張（stats2-course の issue 188・291）。
 * about：その概念について言う主張（結論にその概念が出る・その概念が主張を持つ。例：独立なベルヌーイの和は二項分布に従う）
 * uses：その概念から言える主張（前提にその概念が出る。例：二項分布の正規近似）。両方に出る主張は about だけに置く
 */
/** 中身を読める概念か：説明あり（filled）か、文脈の見出し（heading。意味は共有する概念から読む）。一覧で点線にしないものの判定（画面の原則 4：見出しも1つの概念として同じ見た目） */
export const written = (c: Concept | undefined) => c?.status === "filled" || c?.status === "heading";

/** 一覧・地図の札で名前に添える1文：定義1文、なければ定義、見出しなら共有する概念との対応 */
export const lead = (c: Concept) => c.short ?? c.definition ?? c.heading_of?.correspondence;

/** この概念を共有する概念とする文脈の見出し（製本 ① の 2。共有する概念のページから見出しへ） */
export function headingsOf(net: Network, conceptId: string): Concept[] {
  return [...net.concepts.values()].filter((c) => c.heading_of?.concept === conceptId);
}

export function claimsOf(net: Network, conceptId: string): { about: Claim[]; uses: Claim[] } {
  const own = new Set(net.concepts.get(conceptId)?.claims ?? []);
  const has = (side?: { subjects?: string[]; predicates?: string[] }) =>
    !!side && [...(side.subjects ?? []), ...(side.predicates ?? [])].includes(conceptId);
  const about: Claim[] = [],
    uses: Claim[] = [];
  for (const c of net.claims.values()) {
    if (own.has(c.id) || has(c.conclusion)) about.push(c);
    else if (has(c.premises)) uses.push(c);
  }
  const byLabel = (a: Claim, b: Claim) => (a.label ?? a.id).localeCompare(b.label ?? b.id, "ja", { numeric: true });
  return { about: about.sort(byLabel), uses: uses.sort(byLabel) };
}

/** まとまりの間の1本の矢印（全体の見え方。言葉は動詞で、開いた直後に組・操作・条件の文） */
/** relations は指した関係（ないときは空）。claims は指した主張（線にしない主張の矢印。型 v2 の改訂3。stats2-course #289） */
export type GroupRelation = {
  from: string;
  to: string;
  label: string;
  relations: string[];
  claims?: string[];
  note?: string;
};

export type Network = {
  courses: { id: string; title: string }[];
  /** 意味のまとまり（分類の中。並べた順が学ぶ順。教材の course.groups を教材の順につなぐ。stats2-course #228） */
  groups: Group[];
  /** 関係図で開く分類（教材の relation_map_ready を合わせたもの。stats2-course #235） */
  mapReady: Set<string>;
  /** まとまりの間の関係（教材の group_relations をつないだもの。stats2-course #240） */
  groupRelations: GroupRelation[];
  /** 柱（分類の大きなまとまり。上から学ぶ順。教材の course.pillars を教材の順につなぐ。stats2-course #220） */
  pillars: { id: string; name: string; categories: string[] }[];
  /** 語の印を読んでよい場所（教材の一覧にある公開データのサイトの根。load が入れる） */
  iconRoots: string[];
  concepts: Map<string, Concept>;
  relations: Relation[];
  derivations: Derivation[];
  /** v2 の主張（id → 主張）と学ぶ順の足す・外す（stats2-course #263。見せ方は M3 のあと） */
  claims: Map<string, Claim>;
  learning: Learning[];
  /** 仕上がりの学ぶ順（教材が書き出したもの。空なら関係の前提のたどり方で並べる） */
  learningOrder: LearningEdge[];
  /** 実験室（id → 定義）。概念・線から「実験室で試す」で開く */
  experiments: Map<string, ExperimentData>;
  /** 解き方の公式の文（教材 id → walk_texts。実験室は自分の教材の文を使う。stats2-course issue 211） */
  walkTexts: Map<string, WalkTexts>;
  /** 応用の解き方の段の文（教材 id → apply_texts。stats2-course issue 211） */
  applyTexts: Map<string, ApplyTexts>;
  units: Map<string, Unit>;
  /** 指されているが、どの教材にもない概念（別の教材がまだつながっていない） */
  missing: Set<string>;
  problems: string[];
};

/** いくつかの教材のデータを1つのネットワークにする。型に合わない教材は errors に入れて外す。 */
export function merge(list: { id: string; data: unknown }[]): { net: Network; errors: string[] } {
  const net: Network = {
    courses: [],
    pillars: [],
    groups: [],
    mapReady: new Set(),
    groupRelations: [],
    iconRoots: [],
    concepts: new Map(),
    relations: [],
    derivations: [],
    claims: new Map(),
    learning: [],
    learningOrder: [],
    experiments: new Map(),
    walkTexts: new Map(),
    applyTexts: new Map(),
    units: new Map(),
    missing: new Set(),
    problems: [],
  };
  const errors: string[] = [];
  for (const { id, data } of list) {
    const read = validateReadV2;
    if (!isV2(data) || !read(data)) {
      const errs = isV2(data)
        ? (read.errors ?? []).map((e) => `${e.instancePath || "(全体)"} ${e.message ?? ""}`.trim())
        : ["(全体) version は 2（型 v1 の教材は読まない）"];
      errors.push(`${id}：データの型が合わない（${errs.slice(0, 3).join("／")}${errs.length > 3 ? "…" : ""}）`);
      continue;
    }
    const d = toScreen(data as CourseData);
    if (
      (d.schema_revision ?? 1) > REVISION_V2 ||
      (d.experiment_revision ?? 1) > EXPERIMENT_REVISION ||
      schemaErrors(data).length
    )
      errors.push(
        `${id}：データの型の改訂（芯 ${d.schema_revision ?? 1}・実験室 ${d.experiment_revision ?? 1}）がこの画面（芯 v2 の ${REVISION_V2}・実験室 ${EXPERIMENT_REVISION}）より新しいか、画面が知らない項目がある。知っている項目だけで表示する（画面の更新を待つ）`,
      );
    net.courses.push({ id: d.course.id, title: d.course.title });
    for (const u of d.course.units) net.units.set(u.id, u);
    for (const c of d.concepts) net.concepts.set(c.id, c);
    net.relations.push(...d.relations);
    net.derivations.push(...d.derivations);
    for (const c of d.claims ?? []) net.claims.set(c.id, c);
    net.learning.push(...(d.learning ?? []));
    net.learningOrder.push(...(d.learning_order ?? []));
    for (const x of d.experiments ?? []) net.experiments.set(x.id, x);
    for (const p of d.course.pillars ?? []) if (!net.pillars.some((q) => q.id === p.id)) net.pillars.push(p);
    for (const g of d.course.groups ?? []) if (!net.groups.some((q) => q.id === g.id)) net.groups.push(g);
    for (const c of d.course.relation_map_ready ?? []) net.mapReady.add(c);
    net.groupRelations.push(...(d.course.group_relations ?? []).map((g) => ({ ...g, relations: g.relations ?? [] })));
    if (d.walk_texts) net.walkTexts.set(d.course.id, d.walk_texts);
    if (d.apply_texts) net.applyTexts.set(d.course.id, d.apply_texts);
  }
  const ends = [
    ...net.relations.flatMap((r) => [r.from, r.to]),
    ...net.derivations.flatMap((d) => [...d.premises, d.conclusion]),
  ];
  const relIds = new Set(net.relations.map((r) => r.id));
  for (const id of ends) if (!net.concepts.has(id) && !relIds.has(id) && !net.claims.has(id)) net.missing.add(id);
  return { net, errors };
}

export type Step = { from: string; to: string; via: string }; // via：関係の種類か導出の id（学ぶ順を書き出した教材では、来た関係・学ぶ順・導出の id）

/** id を理解するのにたどる前提を、近い順に返す（教材の仕上がりの学ぶ順。ないときは relation-types.yaml の trace が true の関係と、導出の前提）。 */
/**
 * 前提をさかのぼる向き（先に学ぶ側 → 後の側）。ほとんどの種類は from → to。
 * 種類（⑤ の一種）だけは「from は to の一種」なので、親（to）の定義が子（from）の定義に入る：親が先（stats2-course の issue 289。
 * 公開データに種類の行が入って初めて分かった。v1 の種類の行はそれまで0だった）
 */
function prereq(r: { type: string; from: string; to: string }): [string, string] {
  return r.type === "一種" ? [r.to, r.from] : [r.from, r.to];
}

export function trace(net: Network, id: string): { order: string[]; steps: Step[] } {
  const back = new Map<string, Step[]>();
  const add = (s: Step) => back.set(s.to, [...(back.get(s.to) ?? []), s]);
  if (net.learningOrder.length) {
    // 教材が仕上がりの学ぶ順を書き出したら、それだけをさかのぼる（via は来た関係・学ぶ順の id。stats2-course の issue 266 M6-3）。
    // 定理の点（導出）への組は前提 → 点で、点から先へはつながないので、概念の経路には出ない
    for (const e of net.learningOrder) add({ from: e.from, to: e.to, via: e.via });
  } else {
    for (const r of net.relations)
      if (kindOf(r.type)?.trace) {
        const [pre, post] = prereq(r);
        add({ from: pre, to: post, via: r.type });
      }
    for (const d of net.derivations) for (const p of d.premises) add({ from: p, to: d.conclusion, via: d.id });
  }
  const order: string[] = [];
  const steps: Step[] = [];
  const seen = new Set([id]);
  let frontier = [id];
  while (frontier.length) {
    const next: string[] = [];
    for (const x of frontier)
      for (const s of back.get(x) ?? []) {
        steps.push(s);
        if (!seen.has(s.from)) {
          seen.add(s.from);
          order.push(s.from);
          next.push(s.from);
        }
      }
    frontier = next;
  }
  return { order, steps };
}

/**
 * 学ぶ順（経路の番号と「順に読む」の並び）：前提をたどった点を、どの前提よりも後になるように並べる。
 * 深さ＝いちばん遠い前提からの段の数（長い道で数える）。同じ段は、たどった順（近い前提が後）のまま。
 * 導出の点（via が導出）は、前提 → 導出 → 結論 を1段とみなして飛ばす。
 */
export function learnOrder(t: { order: string[]; steps: Step[] }): string[] {
  const ids = new Set(t.order);
  const pre = new Map<string, Set<string>>();
  for (const st of t.steps)
    if (ids.has(st.from) && ids.has(st.to)) pre.set(st.to, new Set([...(pre.get(st.to) ?? []), st.from]));
  const depth = new Map<string, number>();
  const d = (x: string, seen = new Set<string>()): number => {
    if (depth.has(x)) return depth.get(x)!;
    if (seen.has(x)) return 0; // 輪（データの誤り）でも止まる
    seen.add(x);
    const v = Math.max(0, ...[...(pre.get(x) ?? [])].map((y) => d(y, seen) + 1));
    depth.set(x, v);
    return v;
  };
  const back = [...t.order].reverse();
  return back
    .map((x, i) => ({ x, i, k: d(x) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((o) => o.x);
}

/** 概念か線（関係・導出）につながる実験室 */
export function experimentsFor(net: Network, id: string): ExperimentData[] {
  return [...net.experiments.values()].filter((x) => x.links.concepts?.includes(id) || x.links.relations?.includes(id));
}

/** id につながる関係と導出（向きを問わない）。 */
export function around(net: Network, id: string) {
  return {
    relations: net.relations.filter((r) => r.from === id || r.to === id),
    derivations: net.derivations.filter((d) => d.conclusion === id || d.premises.includes(id)),
  };
}

/** 2〜3概念を比べる行（項目・各概念の値）。共通の前提も出す。 */
/** 2つの概念のページ（関係のページと比べるを1つにした。渡辺さん 2026-11-07。stats2-course の issue 239）。
 *  関係のない組は「A~B」の id で開く（関係のある組は関係の id で開く） */
export const pairId = (a: string, b: string) => `${a}~${b}`;
export const parsePair = (id: string): [string, string] | null => {
  const i = id.indexOf("~");
  return i > 0 ? [id.slice(0, i), id.slice(i + 1)] : null;
};
/** 2つの概念を開くときの id：間に関係があればその関係、なければ組 */
export function pairOpen(net: Network, a: string, b: string): string {
  const r = net.relations.find((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));
  return r ? r.id : pairId(a, b);
}

export function compare(net: Network, ids: string[]) {
  const cs = ids.map((i) => net.concepts.get(i)).filter((c): c is Concept => !!c);
  const rows: { label: string; values: string[] }[] = [
    { label: "定義", values: cs.map((c) => c.definition ?? "まだ説明がない") },
    { label: "原理", values: cs.map((c) => c.principle ?? "") },
    { label: "式の条件", values: cs.map((c) => (c.conditions?.math ?? []).join("／")) },
    { label: "データの条件", values: cs.map((c) => (c.conditions?.data ?? []).join("／")) },
    { label: "反例", values: cs.map((c) => c.counterexample ?? "") },
  ].filter((r) => r.values.some((v) => v));
  const pre = cs.map((c) => new Set(trace(net, c.id).order));
  const common = pre.length ? [...pre[0]].filter((x) => pre.every((s) => s.has(x))) : [];
  const between = net.relations.filter((r) => ids.includes(r.from) && ids.includes(r.to));
  return { concepts: cs, rows, common, between };
}

/** 教材の一覧（courses.json）を読み、各教材のデータを取ってくる。src があればそれだけを読む（確かめ用）。 */
/** ?src= で読んでよいデータか（stats2-course issue 206）：同じサイトの中か、教材の一覧（courses.json）に載っている URL だけ。
 *  ほかの所のデータは、中の文字が画面に出るので読まない（同じ origin のラボの保存まで書き換えられるため） */
export function allowedSource(src: string, base: string, registered: string[]): boolean {
  let u: URL;
  try {
    u = new URL(src, base);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  // 同じ origin でも、このサイトの置き場所（GitHub Pages ならリポジトリの名前の下）の外は読まない。github.io は同じ持ち主のどのリポジトリのページも同じ origin になるため
  const home = new URL(".", base);
  if (u.origin === home.origin && u.pathname.startsWith(home.pathname)) return true;
  return registered.some((r) => {
    try {
      return new URL(r, base).href === u.href;
    } catch {
      return false;
    }
  });
}

export async function load(src?: string | null): Promise<{ net: Network; errors: string[] }> {
  let list: { id: string; data: string }[];
  const reg = (await (await fetch("courses.json", { cache: "no-cache" })).json()) as {
    courses: { id: string; data: string }[];
  };
  if (src) {
    if (
      !allowedSource(
        src,
        location.href,
        reg.courses.map((c) => c.data),
      )
    )
      return { net: merge([]).net, errors: [`${src}：このサイトの外のデータは読まない（教材の一覧にある所だけ）`] };
    list = [{ id: src, data: src }];
  } else list = reg.courses;
  const got = await Promise.all(
    list.map(async (c) => {
      try {
        const r = await fetch(c.data, { cache: "no-cache" }); // 教材を更新したらすぐ見えるように（GitHub Pages は10分ほど覚えている）
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return { id: c.id, data: await r.json() };
      } catch (e) {
        return { id: c.id, data: null, error: `${c.id}：データを読めない（${(e as Error).message}）` };
      }
    }),
  );
  const { net, errors } = merge(got.filter((g) => g.data !== null));
  net.iconRoots = reg.courses.map((c) => siteRoot(c.data, location.href));
  return { net, errors: [...got.flatMap((g) => ("error" in g && g.error ? [g.error] : [])), ...errors] };
}

/** 教科書（読む入口。型は schema/kn-book-v1.json。stats2-course の issue 717）。教材の一覧（courses.json）の book に書いた所から読む */
export type BookBlock =
  | { t: "md"; md: string }
  | { t: "note"; md: string }
  | { t: "box"; kind: string; title?: string; id?: string; concept?: string; hands?: string; blocks: BookBlock[] } // concept・hands：教科書の「つまり」（kind が gist）の親の概念と体験ノート
  | { t: "fig"; id: string; src: string; dark?: string; caption?: string; alt?: string; w?: number; h?: number }
  | { t: "lab"; id: string; name?: string; url: string; task?: string; play?: ScenePlay } // play：動く図で描く形（kn-book 改訂6。stats2-course の issue 792）
  | ({ t: "hands" } & HandsData) // 体験ノート（kn-book 改訂11。stats2-course の issue 1085）
  | { t: "problem"; id: string }
  | { t: "code"; lang: "excel" | "r" | "python"; code: string };
export type BookSection = { id: string; title: string; no?: string; lead?: string; from?: string; blocks: BookBlock[] };
export type BookChapter = {
  id: string;
  title: string;
  status: "planned" | "draft" | "published";
  version?: number;
  goal?: string;
  teaches?: string[];
  practice?: string;
  /** 前に公開した節の印 → 今の節の印（URL の bs を送る。kn-book 改訂2） */
  moved?: Record<string, string>;
  sections?: BookSection[];
};
export type Book = { schema: "kn-book-v1"; course: string; id: string; title: string; chapters: BookChapter[] };

/** 教科書を読んだ結果。教材が教科書を出していない（none）と、出しているのに読めなかった（failed：通信・形）を分ける。
 *  読めなかったとき、URL が教科書を指していれば、画面は知らせと「読み込み直す」を出す（画面の原則 9。stats2-course の issue 839） */
export type BookLoad = { book: Book } | { book: null; why: "none" | "failed" };
/** 教科書を読む。読めない・ない教材は book が null（本文の画面だけが出ないで、ほかの画面は使える） */
export async function loadBook(): Promise<BookLoad> {
  try {
    const reg = (await (await fetch("courses.json", { cache: "no-cache" })).json()) as {
      courses: { id: string; book?: string }[];
    };
    const url = reg.courses.find((c) => c.book)?.book;
    if (!url) return { book: null, why: "none" };
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) return { book: null, why: "failed" };
    const b = (await r.json()) as Book;
    // 型（知らない項目を拒む指定だけを外した写し）に合わない教科書は読まない。路線図などほかの画面は巻き込まない
    // （前は schema の名前と chapters が配列かだけを見ていた。レビュー v0.5 の V05-13）
    if (!validateReadBook(b)) {
      console.warn("教科書の形が型に合わないので読まない", validateReadBook.errors?.slice(0, 3));
      return { book: null, why: "failed" };
    }
    return { book: b };
  } catch {
    return { book: null, why: "failed" };
  }
}
/** 単元の原稿の節を出す章（単元のページから「教科書で読む」。原稿は1つで、章と単元の両方から読む） */
export const chapterOfUnit = (book: Book | null, unit: string): BookChapter | undefined =>
  book?.chapters.find(
    (c) => c.status !== "planned" && (c.practice === unit || c.sections?.some((s) => s.from?.split("/")[0] === unit)),
  );

/** 箱の中まで、本文の部品を順に */
export const flatBlocks = (bs: BookBlock[]): BookBlock[] =>
  bs.flatMap((b) => (b.t === "box" ? [b, ...flatBlocks(b.blocks)] : [b]));

/** この概念を親にもつ教科書の「つまり」と、それを確かめる体験ノート（元は教科書の「つまり」の枠だけ。概念の側には書かない。
 *  概念の「つまり」は1つ、教科書の「つまり」は学習目標ごとにいくつでも。stats2-course の issue 1085）。この画面が描けない場面の体験は出さない */
export type GistAt = { title: string; hands?: HandsData; key: string; chapter: string; section: BookSection };
export const gistsOf = (book: Book | null, concept: string): GistAt[] =>
  (book?.chapters ?? []).flatMap((c) =>
    c.status === "planned"
      ? []
      : (c.sections ?? []).flatMap((section) => {
          const all = flatBlocks(section.blocks);
          return all.flatMap((b) => {
            if (b.t !== "box" || b.kind !== "gist" || b.concept !== concept) return [];
            const title = b.title ?? "";
            const h = all.find((x) => x.t === "hands" && x.id === b.hands);
            const hands = h?.t === "hands" && handsSupported(h) ? h : undefined;
            return [{ title, hands, key: gistKey(title), chapter: c.id, section }];
          });
        }),
  );
/** 「つまり」の枠の印（節の中で題は1つずつ） */
export const gistKey = (title: string) => `gist-${title}`;

/** 柱と色（画面が順に柱の色を当てる。教材に柱がなければ、全部の分類を1つの柱に）。stats2-course #220 */
/** 意味のまとまり（stats2-course #228） */
export type Group = { id: string; category: string; name: string; summary?: string };

export type Band = { id: string; name: string; tint: string; cats: string[] };
/** 柱の色（上から順に。tokens の --band-1〜3） */
export const TINTS = ["--band-1", "--band-2", "--band-3"]; // 柱の色はデータの図の色と分ける（UI レビュー「地図の変更で見直した点」2）
export function bandsOf(net: Pick<Network, "pillars">): Band[] {
  const tints = TINTS;
  if (!net.pillars.length) return [{ id: "all", name: "", tint: tints[0]!, cats: [] }];
  return net.pillars.map((p, i) => ({ id: p.id, name: p.name, tint: tints[i % tints.length]!, cats: p.categories }));
}
/** 分類 → 柱（どの柱にもない分類は最後の柱） */
export const bandOfCat = (bands: Band[], c: string) =>
  (bands.find((b) => b.cats.includes(c)) ?? bands[bands.length - 1]!).id;

/** 教材の公開データの URL から、そのサイトの根（…/net/x.json → …/）。語の印はこの下だけを読む */
export const siteRoot = (dataUrl: string, base: string) => new URL("..", new URL(dataUrl, base)).href;
/** 語の印の URL を読んでよいか：型で形を絞ったうえで（https の .svg・引用符や括弧なし）、教材の一覧にあるサイトの根の下だけ（stats2-course #220） */
export function iconAllowed(url: string | undefined, roots: string[]): url is string {
  if (!url || !/^https:\/\/[^"'()\\\s<>]+\.svg$/.test(url)) return false;
  return roots.some((r) => url.startsWith(r));
}

/** 分類の中の学ぶ順（stats2-course の issue 228）：前提をさかのぼる関係（relation-types.yaml の trace。trace() と同じ向き：from が先）を守り、
 *  そのうえで「前に知っておくものの数」（分類の外も含めて、さかのぼってたどれる語の数）が少ない語から並べる。同じなら教材の並び。
 *  対比など前提でない関係しか持たない語（例：第2種の過誤は第1種の過誤と対比）は、相手より前に来ないよう相手の数＋1として扱う。
 *  まとまり（M2）と学ぶ順を教材が書くまでのつなぎ。循環があれば、残りを教材の並びで後ろに足す */
export function learningOrder(net: Network, ids: string[]): string[] {
  if (net.learningOrder.length) return orderByEdges(net.learningOrder, ids);
  const pos = new Map(ids.map((id, i) => [id, i]));
  const weight = new Map(ids.map((id) => [id, trace(net, id).order.length]));
  for (const r of net.relations) {
    if (kindOf(r.type)?.trace || !pos.has(r.from) || !pos.has(r.to)) continue;
    // 前提の関係でつながっていない相手どうし：後ろの語（向きの to）を、相手より後ろにする
    weight.set(r.to, Math.max(weight.get(r.to)!, weight.get(r.from)! + 1));
  }
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const r of net.relations) {
    if (!kindOf(r.type)?.trace || !pos.has(r.from) || !pos.has(r.to) || r.from === r.to) continue;
    const [pre, post] = prereq(r);
    next.get(pre)!.push(post);
    indeg.set(post, indeg.get(post)! + 1);
  }
  const out: string[] = [];
  const ready = ids.filter((id) => indeg.get(id) === 0);
  while (ready.length) {
    ready.sort((x, y) => weight.get(x)! - weight.get(y)! || pos.get(x)! - pos.get(y)!);
    const id = ready.shift()!;
    out.push(id);
    for (const b of next.get(id)!) {
      indeg.set(b, indeg.get(b)! - 1);
      if (indeg.get(b) === 0) ready.push(b);
    }
  }
  return out.length === ids.length ? out : [...out, ...ids.filter((id) => !out.includes(id))];
}

/** 教材が書き出した仕上がりの学ぶ順（from が先）で並べる（stats2-course の issue 266）。並べ方は learningOrder と同じ：
 *  組を守り、そのうえで前に学ぶものの数（分類の外も含めて、組をさかのぼって着く語の数）が少ない語から。同じなら教材の並び。
 *  輪は教材の build が止めるので起きないはずだが、起きたら残りを教材の並びで後ろに足す */
function orderByEdges(edges: LearningEdge[], ids: string[]): string[] {
  const pos = new Map(ids.map((id, i) => [id, i]));
  const before = new Map<string, string[]>();
  for (const e of edges) before.set(e.to, [...(before.get(e.to) ?? []), e.from]);
  const ancestors = (id: string) => {
    const seen = new Set<string>();
    const stack = [...(before.get(id) ?? [])];
    while (stack.length) {
      const x = stack.pop()!;
      if (seen.has(x) || x === id) continue;
      seen.add(x);
      stack.push(...(before.get(x) ?? []));
    }
    return seen.size;
  };
  const weight = new Map(ids.map((id) => [id, ancestors(id)]));
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) {
    if (!pos.has(e.from) || !pos.has(e.to) || e.from === e.to) continue;
    next.get(e.from)!.push(e.to);
    indeg.set(e.to, indeg.get(e.to)! + 1);
  }
  const out: string[] = [];
  const ready = ids.filter((id) => indeg.get(id) === 0);
  while (ready.length) {
    ready.sort((x, y) => weight.get(x)! - weight.get(y)! || pos.get(x)! - pos.get(y)!);
    const id = ready.shift()!;
    out.push(id);
    for (const b of next.get(id)!) {
      indeg.set(b, indeg.get(b)! - 1);
      if (indeg.get(b) === 0) ready.push(b);
    }
  }
  return out.length === ids.length ? out : [...out, ...ids.filter((id) => !out.includes(id))];
}

/** 文ごとの語の札の欄（型 v2 の改訂24。issue 934） */
export type ConceptWords = {
  gist?: string[];
  short?: string[];
  definition?: string[];
  correspondence?: string[];
  principle?: string[];
  example?: string[];
  counterexample?: string[];
  /** 誤解と訂正の組ごと（misconceptions と同じ順） */ misconceptions?: string[][];
};

/** 文の下の札：教材が決めた札（words）があればそれだけを使い、なければ文の字の一致で拾う（termsIn）。
 *  決めた札も、自分・この画面にない概念・重なりは外す（教材の古い id で札が押せない物にならないように） */
export function wordsFor(
  net: Network,
  set: (string[] | undefined)[] | undefined,
  text: string | undefined | null,
  self?: string,
): string[] {
  if (!set) return termsIn(net, text, self);
  const out: string[] = [];
  for (const id of set.flat()) if (id && id !== self && net.concepts.has(id) && !out.includes(id)) out.push(id);
  return out;
}

/** 文に出る概念の名前を、出た順に重ならないよう拾う（長い名前を先に当てる。自分は除く）。
 *  文の中の語を押して「何だっけ」を引く入口（stats2-course の issue 593）。文の下の札に並べる（文の中を押させない。画面の原則 6） */
export function termsIn(net: Network, text: string | undefined | null, self?: string): string[] {
  if (!text) return [];
  const names = termNames(net);
  const out: string[] = [];
  for (let i = 0; i < text.length; ) {
    const hit = names.find((n) => text.startsWith(n.name, i));
    if (!hit) {
      i++;
      continue;
    }
    if (hit.id !== self && !out.includes(hit.id)) out.push(hit.id);
    i += hit.name.length;
  }
  return out;
}
const namesCache = new WeakMap<Network, { name: string; id: string }[]>();
function termNames(net: Network) {
  let n = namesCache.get(net);
  if (!n) {
    n = [...net.concepts.values()]
      .filter((c) => c.name.length >= 2)
      .map((c) => ({ name: c.name, id: c.id }))
      .sort((a, b) => b.name.length - a.name.length);
    namesCache.set(net, n);
  }
  return n;
}

/** 路線図（stats2-course の issue 592 の段 3）：単元の番号の順に、その単元を最初の単元にする概念を学ぶ順で並べる。
 *  単元のない概念は最後の「単元の外」に。駅の並び（全部をつないだ順）も返す（概念のページの「次の駅」に使う） */
export type RouteLeg = { unit?: Unit; ids: string[] };
export function routeOf(net: Network): { legs: RouteLeg[]; order: string[] } {
  const byUnit = new Map<string, string[]>();
  const outside: string[] = [];
  for (const c of net.concepts.values()) {
    const u = c.units[0];
    if (u && net.units.has(u)) (byUnit.get(u) ?? byUnit.set(u, []).get(u)!).push(c.id);
    else outside.push(c.id);
  }
  const num = (u: Unit) => parseFloat(u.number.replace(/[^\d.]/g, "")) || 0;
  const units = [...net.units.values()].sort((a, b) => num(a) - num(b) || a.number.localeCompare(b.number));
  const legs: RouteLeg[] = units
    .filter((u) => byUnit.has(u.id))
    .map((u) => ({ unit: u, ids: learningOrder(net, byUnit.get(u.id)!) }));
  if (outside.length) legs.push({ ids: learningOrder(net, outside) });
  return { legs, order: legs.flatMap((l) => l.ids) };
}
