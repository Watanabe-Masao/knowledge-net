// 実験室（stats2-course #102・issue 161）：入口「何を確かめたい？」から問いを選び、予測 → 実験 → 観察 → 理由 → 応用 を1画面に1段ずつ。
// - 実験の定義（ExperimentDef）はデータ。画面は読むだけ（テーマ・使えない場面・次の問いは定義を足すだけで増える）
// - 予想するまで結果を見せない。予想の答えは定義に書かず、理論のモデルから求める
// - 起き方（engine の Mechanism）と理論のモデルを分ける：反例は、成り立つ条件を1つ崩した起き方で、二項の理論とのずれを見る
// - 公開サイトは個人の記録を持たない。記録カードはその端末と URL だけ（外部と学習履歴への接続は今はしない。stats2-course issue 171）
import { useState, type CSSProperties, type ReactNode } from "react";
import { modelPmf, type CardMechanism } from "@math-lab/engine";
import { FoundContext, LabShell, peak, r2, tex } from "./labParts";
import {
  TableInfo,
  TableLab,
  TableLinearQ,
  TableLlnQ,
  TablePriceQ,
  TableRareQ,
  TableSameMeanQ,
  TableSupportQ,
  type TableDef,
} from "./ExperimentTable";
import {
  BreakQ,
  ConvQ,
  ProbQ,
  QuestionMenu,
  ShiftQ,
  SpreadQ,
  type ApplySpec,
  type MenuGroup,
  type MenuItem,
} from "./ExperimentQuestion";
import { CompareStage, copyHere, useCards } from "./Compare";
import { LabInfo } from "./LabInfo";
import { MeanQ, PathsQ, RepeatQ, VarQ } from "./ExperimentQuestion2";
import type { FormulaData } from "./Formula";
import { Workspace, type WorkspaceData } from "./Workspace";
import s from "./Experiment.module.css";
import { ApplyTextsContext, WalkTextsContext, type ApplyTexts, type WalkTexts } from "./ApplyWalk";
import { XbarEntry, type XbarDef } from "./ExperimentXbar";
import { CiEntry, type CiDef } from "./ExperimentCi";
import { CountEntry, type CountDef } from "./ExperimentCount";
import { ScatterEntry, type ScatterDef } from "./ExperimentScatter";
import { TestEntry, type TestDef } from "./ExperimentTest";
import { DataEntry, type DataDef } from "./ExperimentData";
import { ProbEntry, type ProbDef } from "./ExperimentProb";
import { BayesEntry, type BayesDef } from "./ExperimentBayes";
import { ChisqEntry, type ChisqDef } from "./ExperimentChisq";
import { SurveyEntry, type SurveyDef } from "./ExperimentSurvey";
import { DoeEntry, type DoeDef } from "./ExperimentDoe";

type Cond = { n: number; p: number };
type Range = { min: number; max: number; step: number };
export type ExperimentTheme = {
  id: string;
  name: string;
  /** 古いデータの場面の絵文字。画面には出さない（画面の原則 18。stats2-course の issue 625） */
  icon?: string;
  success: string;
  failure: string;
  unit?: string;
  p?: number;
  story?: string;
};
/** 実験室の定義。model で形が分かれる（binom：成功の回数の山、table：値の表の平均。#119） */
export type ExperimentDef =
  | BinomDef
  | TableDef
  | XbarDef
  | CiDef
  | CountDef
  | ScatterDef
  | TestDef
  | DataDef
  | ProbDef
  | BayesDef
  | ChisqDef
  | SurveyDef
  | DoeDef;
export type BinomDef = {
  id: string;
  version: number;
  title: string;
  question: string;
  links: { concepts?: string[]; relations?: string[] };
  model: "binom";
  vary: { n: Range; p: Range };
  start: Cond;
  compare: Partial<Cond>;
  reason?: { title: string; concept?: string; formula?: number; steps: string[] };
  themes: ExperimentTheme[];
  /** 反例を実験する：成り立つ条件（breaks）を1つ崩した起き方で、理論とのずれを見る。数は概念しだい */
  counterexamples?: {
    id: string;
    name: string;
    breaks: string;
    mechanism: {
      kind: "urn" | "streak" | "mix" | "fatigue";
      total?: number;
      success?: number;
      carry?: number;
      spread?: number;
      drop?: number;
    };
    text: string;
    concept?: string;
  }[];
  next?: { question: string; set: Partial<Cond> }[];
  points?: string[];
  /** 入口「何を確かめたい？」に並べる問い（stats2-course issue 161）。form は問いの形 */
  questions?: (
    | {
        id: string;
        form: "prob";
        title?: string;
        question?: string;
        set: Cond;
        events: { op: "eq" | "ge" | "le"; k: number }[];
        free?: boolean;
      }
    | { id: string; form: "spread"; title?: string; question?: string; set: Cond; to: { n: number } }
    | {
        id: string;
        form: "conv";
        title?: string;
        question?: string;
        set: Cond;
        events: { op: "eq" | "ge" | "le"; k: number }[];
      }
    | { id: string; form: "paths"; title?: string; question?: string; set: Cond; ks: [number, number] }
    | {
        id: string;
        form: "repeat";
        title?: string;
        question?: string;
        set: Cond;
        events: { op: "eq" | "ge" | "le"; k: number }[];
        sets: number;
      }
    | { id: string; form: "mean"; title?: string; question?: string; set: Cond }
    | { id: string; form: "var"; title?: string; question?: string; set: Cond; ps: number[] }
  )[];
  /** 確率の値の問いの予想の目盛り（大きい順の境目） */
  prob_scale?: number[];
  /** テーマ体系（stats2-course issue 163）：まとまり（A〜F）の下に問い（id は 教材名:概念-まとまり-番号。stats2:binom-A-01）を並べる。open は開く入口
   *  （shift＝最初の問い・questions の id・break:反例の id・compare）。open のない問いは「作成中」として並べるだけ。
   *  retired は使わない印（重複などで外した問い。id は残し、入口には並べない）。concept は主（概念か関係 REL-…）、related（関連概念）は問いの側で持ち、サイトが概念で問いを絞るのに使う。predict・operate・judge は問いごとの予測・操作・理解判定。
   *  開く先（実験の仕組み）は共有してよいが、open は問いごとに1つ（同じ画面を開くだけで別の問いにしない） */
  catalog?: Catalog;
};
/** テーマ体系（型の部品 catalog。二項分布と値の表の実験室で同じ形。kn-experiment の改訂5） */
export type Catalog = {
  id: string;
  title: string;
  items: {
    id: string;
    title: string;
    finds?: string;
    predict?: string;
    operate?: string;
    judge?: string;
    open?: string;
    concept?: string;
    related?: string[];
    retired?: boolean;
    apply?: ApplySpec;
  }[];
}[];
type CatalogItem = Catalog[number]["items"][number];

/** 考察の段の終わりの「この結果を言う概念」（実験の結果 → 概念・式。stats2-course の issue 188 の 05）。主概念が先頭 */
function foundOf(item: CatalogItem | undefined, props: Props): ReactNode {
  const ids = item
    ? [item.concept, ...(item.related ?? [])].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)
    : [];
  if (!ids.length || !props.onConcept) return null;
  const name = (id: string) => props.conceptName?.(id) ?? id;
  return (
    <section className={s.found} data-testid="exp-found">
      <p className={s.foundHead}>この結果を言う概念（定義・式・主張を開く）</p>
      <div className={s.chips}>
        {ids.map((id, i) => (
          <button
            key={id}
            type="button"
            className={`${s.chip}${i === 0 ? ` ${s.on}` : ""}`}
            data-testid={`exp-found-${id}`}
            onClick={() => props.onConcept!(id)}
          >
            {name(id)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** テーマ体系を入口の一覧（まとまりと問い）に写す。open のない問いは「まだ」、retired は並べない */
function menuGroups(catalog: Catalog, formOf: (open: string) => MenuItem["form"]): MenuGroup[] {
  const short = (id: string) => id.replace(/^.*-([A-Z]-\d+)$/, "$1"); // stats2:binom-A-01 → A-01（まとまりの中の番号）
  return catalog.map((g) => ({
    id: g.id,
    title: g.title,
    items: g.items
      .filter((it) => !it.retired)
      .map(
        (it): MenuItem =>
          it.open
            ? { id: it.open, key: short(it.id), form: formOf(it.open), title: it.title }
            : { id: it.id, key: short(it.id), form: "shift", title: it.title, draft: true },
      ),
  }));
}

type WsSpec = { formula: WorkspaceData; mean?: FormulaData; vary: string[]; over: string };

export type Props = {
  def: ExperimentDef;
  /** 理由の段で使う式（定義の reason.concept の reason.formula。E(X)＝np など） */
  reasonFormula?: FormulaData;
  /** 散らばりの考察で使う式（値の表の spread_reason。V(X)＝Σ(x−μ)²p(x)。改訂6） */
  spreadFormula?: FormulaData;
  /** ⓘ に出す主役の式（P(X＝k)＝…） */
  mainFormula?: FormulaData;
  seed?: number;
  onConcept?: (id: string) => void;
  conceptName?: (id: string) => string;
  /** 戻る（概念のページへ） */
  onBack?: () => void;
  /** 概念の式（記号を定義の式で開く。E → Σ k P(X＝k) など） */
  definitions?: (conceptId: string) => FormulaData[];
  /** 理由の段に置く式の作業台（概念の workspace と同じもの。今の条件の値で始める）。テーマ体系の問いでは workspaceOf を先に使い、なければこれ */
  workspace?: WsSpec;
  /** 解き方の公式の文（教材の walk_texts。stats2-course #211） */
  walkTexts?: WalkTexts;
  /** 応用の解き方の段の文（教材の apply_texts。stats2-course #211） */
  applyTexts?: ApplyTexts;
  /** 概念の作業台を引く（stats2-course issue 171）：理由の段は、問いの主概念 → 関連概念の順で最初に作業台を持つ概念のものを出す */
  workspaceOf?: (conceptId: string) => WsSpec | undefined;
  /** 比べるの記録カード（URL の cmp。あれば比べるの段から開く）。issue 122 */
  cards?: string;
  /** 記録カードが変わったとき（親が URL に書く） */
  onCards?: (encoded: string) => void;
  /** 入口を通さずに開く問い（stats2-course issue 163。shift・questions の id・break:反例の id・compare）。
   *  外の一覧（サイトの実験室のタブ）から開いたときに使い、問いの「戻る」は onBack（外の一覧）へ */
  open?: string;
};

export function Experiment(props: Props) {
  return (
    <WalkTextsContext.Provider value={props.walkTexts}>
      <ApplyTextsContext.Provider value={props.applyTexts}>
        {props.def.model === "table" ? (
          <TableEntry {...props} def={props.def} />
        ) : props.def.model === "ci" ? (
          // 信頼区間の実験室（stats2-course の issue 609）
          <CiEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "scatter" ? (
          // 相関・回帰の実験室（stats2-course の issue 609）
          <ScatterEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "data" ? (
          // データ構造と指標の実験室（stats2-course の issue 673）
          <DataEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "doe" ? (
          // 実験計画・分散分析の実験室（stats2-course の issue 695）
          <DoeEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "survey" ? (
          // 標本調査の実験室（stats2-course の issue 691）
          <SurveyEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "chisq" ? (
          // カイ二乗検定の実験室（stats2-course の issue 688）
          <ChisqEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "bayes" ? (
          // ベイズの定理の実験室（stats2-course の issue 685）
          <BayesEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "prob" ? (
          // 事象と確率の実験室（stats2-course の issue 680）
          <ProbEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "test" ? (
          // 仮説検定の実験室（stats2-course の issue 609）
          <TestEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "count" ? (
          // ポアソン分布の実験室（stats2-course の issue 609）
          <CountEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : props.def.model === "xbar" ? (
          // 中心極限定理の実験室（stats2-course の issue 609）
          <XbarEntry
            def={props.def}
            seed={props.seed}
            onBack={props.onBack}
            open={props.open}
            found={(item) => foundOf(item as CatalogItem | undefined, props)}
          />
        ) : (
          <BinomEntry {...props} def={props.def} />
        )}
      </ApplyTextsContext.Provider>
    </WalkTextsContext.Provider>
  );
}

/** 二項分布の実験室（stats2-course issue 161）：入口「何を確かめたい？」から問いを選ぶ。どの問いも 予測→実験→観察→理由→応用。
 *  比べる（記録カード）は実験室に1か所。URL にカード（cmp）があれば比べるから開く */
function BinomEntry(props: Props & { def: BinomDef }) {
  const { def } = props;
  const [pick, setPick] = useState<string | null>(props.open ?? (props.cards ? "compare" : null));
  const [info, setInfo] = useState(false);
  const [grp, setGrp] = useState<string | null>(null); // 入口で選んだまとまり（問いから戻ったときも同じまとまりを出す）
  const name = (id: string) => props.conceptName?.(id) ?? id;
  const ws = props.workspace;
  // 理由の段の作業台：テーマ体系から開いた問いは、主概念 → 関連概念の順で最初に作業台を持つ概念のもの（どれも持たなければ出さない）
  const item = pick ? def.catalog?.flatMap((g) => g.items).find((it) => it.open === pick && !it.retired) : undefined;
  const qws = item
    ? [item.concept, ...(item.related ?? [])]
        .filter((c): c is string => !!c)
        .map((c) => props.workspaceOf?.(c))
        .find((w) => w)
    : ws;
  const deck = useCards({
    storeKey: `math-lab:cards:${def.id}`,
    initial: props.cards,
    onCards: props.onCards,
    start: () => [],
  });
  const menu = () => (props.open ? props.onBack?.() : setPick(null));
  const infoSheet = info && (
    <LabInfo
      title={def.title}
      points={def.points}
      main={def.reason?.concept ?? def.links.concepts?.[0]}
      related={def.links.concepts}
      name={name}
      onConcept={props.onConcept}
      onClose={() => setInfo(false)}
      formula={
        ws ? (
          <Workspace
            only="formula"
            formula={ws.formula}
            vary={ws.vary}
            over={ws.over}
            initial={{ n: def.start.n, p: def.start.p, [ws.over]: peak(modelPmf({ kind: "binom", ...def.start })) }}
            definitions={props.definitions}
            onConcept={props.onConcept}
            conceptName={props.conceptName}
            experiment={false}
          />
        ) : (
          props.mainFormula?.tex && (
            <div className={s.math} dangerouslySetInnerHTML={{ __html: tex(props.mainFormula.tex) }} />
          )
        )
      }
    />
  );
  const common = {
    def,
    seed: props.seed,
    onBack: menu,
    onMenu: menu,
    onInfo: () => setInfo(true),
    onKeep: (m: CardMechanism) => deck.add({ mechanism: m, sets: 100, seed: Date.now() % 100000 }),
    workspace: qws
      ? (c: { n: number; p: number }, k: number) => (
          <Workspace
            key={`${c.n}-${c.p}-${k}`}
            formula={qws.formula}
            mean={qws.mean}
            vary={qws.vary}
            over={qws.over}
            initial={{ n: c.n, p: c.p, [qws.over]: k }}
            definitions={props.definitions}
            onConcept={props.onConcept}
            conceptName={props.conceptName}
            experiment={false}
          />
        )
      : undefined,
    apply: item?.apply,
    title: item?.title,
    conceptLink: (id: string) =>
      props.onConcept && (
        <button type="button" className={s.link} onClick={() => props.onConcept!(id)}>
          {name(id)} を開く
        </button>
      ),
  };
  const found = foundOf(item, props);
  const wrap = (x: ReactNode) => <FoundContext.Provider value={found}>{x}</FoundContext.Provider>;
  if (pick === null) {
    if (def.catalog?.length) {
      const formOf = (open: string): MenuItem["form"] =>
        open === "shift"
          ? "shift"
          : open.startsWith("break:")
            ? "break"
            : (def.questions?.find((q) => q.id === open)?.form ?? "shift");
      const groups = menuGroups(def.catalog, formOf);
      // 比べるは A〜F の後ろに、まとまりの1つとして置く（下に別のカードで重ねない。渡辺さん 2026-11-02）
      groups.push({
        id: "compare",
        title: "自分で条件を決めて比較",
        note: `カード ${deck.cards.length} 枚`,
        items: [
          {
            id: "compare",
            form: "compare",
            title: "自分で条件を決めて比較",
            sub: `記録カード ${deck.cards.length} 枚。条件や起き方を変えて残し、4 つまで重ねる`,
          },
        ],
      });
      return (
        <QuestionMenu
          title={def.title}
          groups={groups}
          group={grp ?? undefined}
          onGroup={setGrp}
          onPick={setPick}
          onBack={props.onBack}
          onInfo={() => setInfo(true)}
        >
          {infoSheet}
        </QuestionMenu>
      );
    }
    const items: MenuItem[] = [
      { id: "shift", form: "shift", title: def.question },
      ...(def.questions ?? []).map((q) => ({ id: q.id, form: q.form, title: q.title ?? q.id, sub: q.question ?? "" })),
      ...(def.counterexamples?.length
        ? [
            {
              id: "break",
              form: "break" as const,
              title: "成り立つ条件を崩してみる",
              sub: def.counterexamples.map((x) => x.name).join("・"),
            },
          ]
        : []),
      {
        id: "compare",
        form: "compare",
        title: "自分で条件を決めて比較",
        sub: `記録カード ${deck.cards.length} 枚。条件や起き方を変えて残し、4 つまで重ねる`,
      },
    ];
    return (
      <QuestionMenu title={def.title} items={items} onPick={setPick} onBack={props.onBack} onInfo={() => setInfo(true)}>
        {infoSheet}
      </QuestionMenu>
    );
  }
  if (pick === "shift") return wrap(<ShiftQ {...common}>{infoSheet}</ShiftQ>);
  if (pick === "break" || pick.startsWith("break:"))
    return wrap(
      <BreakQ key={pick} {...common} initial={pick.slice(6) || undefined}>
        {infoSheet}
      </BreakQ>,
    );
  if (pick === "compare")
    return wrap(
      <BinomCompare def={def} deck={deck} onBack={menu} onInfo={() => setInfo(true)}>
        {infoSheet}
      </BinomCompare>,
    );
  const q = def.questions?.find((x) => x.id === pick);
  if (!q) return null;
  if (q.form === "spread")
    return wrap(
      <SpreadQ {...common} q={q}>
        {infoSheet}
      </SpreadQ>,
    );
  if (q.form === "conv")
    return wrap(
      <ConvQ {...common} q={q}>
        {infoSheet}
      </ConvQ>,
    );
  if (q.form === "paths")
    return wrap(
      <PathsQ {...common} q={q}>
        {infoSheet}
      </PathsQ>,
    );
  if (q.form === "repeat")
    return wrap(
      <RepeatQ {...common} q={q}>
        {infoSheet}
      </RepeatQ>,
    );
  if (q.form === "mean")
    return wrap(
      <MeanQ {...common} q={q}>
        {infoSheet}
      </MeanQ>,
    );
  if (q.form === "var")
    return wrap(
      <VarQ {...common} q={q}>
        {infoSheet}
      </VarQ>,
    );
  return wrap(
    <ProbQ {...common} q={q}>
      {infoSheet}
    </ProbQ>,
  );
}

const KINDS: [CardMechanism["kind"], string][] = [
  ["bernoulli", "条件どおり（二項分布）"],
  ["streak", "前の結果に引きずられる"],
  ["mix", "日によって確率が違う"],
  ["fatigue", "疲れて確率が下がる"],
  ["urn", "箱から戻さずに取る"],
];
const STR: Record<string, [string, number, number, number]> = {
  streak: ["引きずる強さ", 0.05, 0.6, 0.05],
  mix: ["ずれ幅 d", 0.05, 0.4, 0.05],
  fatigue: ["ずれ幅 d", 0.05, 0.4, 0.05],
  urn: ["箱の中の玉の数", 12, 60, 2],
};
/** 比べる（実験室に1か所）：起き方・n・p・強さを決めてカードに残し、4つまで重ねる */
function BinomCompare({
  def,
  deck,
  onBack,
  onInfo,
  children,
}: {
  def: BinomDef;
  deck: ReturnType<typeof useCards>;
  onBack: () => void;
  onInfo: () => void;
  children?: ReactNode;
}) {
  const [d, setD] = useState<{ kind: CardMechanism["kind"]; n: number; p: number; x: number }>({
    kind: "bernoulli",
    n: def.start.n,
    p: def.start.p,
    x: 0.3,
  });
  const draft: CardMechanism =
    d.kind === "streak"
      ? { kind: "streak", n: d.n, p: d.p, carry: d.x }
      : d.kind === "mix"
        ? { kind: "mix", n: d.n, p: d.p, spread: d.x }
        : d.kind === "fatigue"
          ? { kind: "fatigue", n: d.n, p: d.p, drop: d.x }
          : d.kind === "urn"
            ? (() => {
                const total = Math.max(d.n, Math.round(d.x));
                return { kind: "urn", n: d.n, total, success: Math.round(d.p * total) } as CardMechanism;
              })()
            : { kind: "bernoulli", n: d.n, p: d.p };
  const describe = (m: CardMechanism) => {
    const kind = KINDS.find(([k]) => k === m.kind)?.[1] ?? "";
    if (m.kind === "bernoulli") return `n＝${m.n}・p＝${r2(m.p)}`;
    if (m.kind === "urn") return `${kind}・n＝${m.n}・箱 ${m.total}（当たり ${m.success}）`;
    if (m.kind === "table") return "";
    const x = m.kind === "streak" ? m.carry : m.kind === "mix" ? m.spread : m.drop;
    return `${kind}・n＝${m.n}・p＝${r2(m.p)}・${STR[m.kind]![0]} ${r2(x)}`;
  };
  const sg = STR[d.kind];
  const body = (
    <>
      <CompareStage
        deck={deck}
        describe={describe}
        draft={draft}
        onShare={() => copyHere()}
        editor={
          <div style={{ display: "grid", gap: 6 }}>
            <select
              className={s.select}
              value={d.kind}
              aria-label="起き方"
              onChange={(e) => {
                const k = e.target.value as CardMechanism["kind"];
                setD({
                  ...d,
                  kind: k,
                  x: STR[k] ? Math.min(STR[k]![2], Math.max(STR[k]![1], k === "urn" ? 40 : d.x > 1 ? 0.3 : d.x)) : d.x,
                });
              }}
              data-testid="cmp-kind"
            >
              {KINDS.map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
            {(["n", "p"] as const).map((key) => {
              const r = def.vary[key],
                v = d[key];
              return (
                <label key={key} className={s.peak}>
                  <span>{key === "n" ? "回数 n" : "成功確率 p"}</span>
                  <b>{key === "p" ? r2(v) : v}</b>
                  <input
                    type="range"
                    min={r.min}
                    max={r.max}
                    step={r.step}
                    value={v}
                    onChange={(e) => setD({ ...d, [key]: Number(e.target.value) })}
                    style={{ "--fill": `${((v - r.min) / (r.max - r.min)) * 100}%` } as CSSProperties}
                    aria-label={`比較する条件の ${key}`}
                    data-testid={`cmp-${key}`}
                  />
                </label>
              );
            })}
            {sg && (
              <label className={s.peak}>
                <span>{sg[0]}</span>
                <b>{d.x}</b>
                <input
                  type="range"
                  min={sg[1]}
                  max={sg[2]}
                  step={sg[3]}
                  value={d.x}
                  onChange={(e) => setD({ ...d, x: Number(e.target.value) })}
                  style={{ "--fill": `${((d.x - sg[1]) / (sg[2] - sg[1])) * 100}%` } as CSSProperties}
                  aria-label={sg[0]}
                  data-testid="cmp-x"
                />
              </label>
            )}
          </div>
        }
      />
    </>
  );
  return (
    <LabShell
      title={def.title}
      question="自分で条件を決めて実験し、カードに残して重ねる"
      qLabel="比較"
      stepper={false}
      stage={0}
      reached={0}
      go={() => {}}
      onBack={onBack}
      onInfo={onInfo}
      body={body}
      cta={null}
    >
      {children}
    </LabShell>
  );
}

/** 値の表の実験室の入口（期待値。stats2-course の issue 119）：テーマ体系があれば「何を確かめたい？」から問いを選ぶ。
 *  今開けるのは open: shift（最初の問い＝今の実験室の流れ）だけ。ほかの問いの形は問いごとに足す。テーマ体系がなければ今のまま */
function TableEntry(props: Props & { def: TableDef }) {
  const { def } = props;
  const [pick, setPick] = useState<string | null>(props.open ?? (props.cards || !def.catalog?.length ? "shift" : null));
  const [grp, setGrp] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const item = pick ? def.catalog?.flatMap((g) => g.items).find((it) => it.open === pick && !it.retired) : undefined;
  if (pick === null && def.catalog?.length)
    return (
      <QuestionMenu
        title={def.title}
        groups={menuGroups(def.catalog, (op) =>
          op === "support" || op === "rare" ? "mean" : op === "same-mean" ? "var" : "shift",
        )}
        group={grp ?? undefined}
        onGroup={setGrp}
        onPick={setPick}
        onBack={props.onBack}
        onInfo={() => setInfo(true)}
      >
        {info && (
          <TableInfo
            def={def}
            theme={def.themes[0]!}
            reasonFormula={props.reasonFormula}
            definitions={props.definitions}
            onConcept={props.onConcept}
            conceptName={props.conceptName}
            onClose={() => setInfo(false)}
          />
        )}
      </QuestionMenu>
    );
  const back = def.catalog?.length && !props.open ? () => setPick(null) : props.onBack;
  return (
    <FoundContext.Provider value={foundOf(item, props)}>
      {/* 画面の問いは、開いた問いの題（catalog の title）から引く。同じことを2か所に書かない（stats2-course #379） */}
      {pick === "support" ? (
        <TableSupportQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : pick === "lln" ? (
        <TableLlnQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : pick === "price" ? (
        <TablePriceQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : pick === "linear" ? (
        <TableLinearQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : pick === "rare" ? (
        <TableRareQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : pick === "same-mean" ? (
        <TableSameMeanQ {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      ) : (
        <TableLab {...props} def={def} onBack={back} question={item?.title} apply={item?.apply} />
      )}
    </FoundContext.Provider>
  );
}
