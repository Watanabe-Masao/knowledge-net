// 体験ノートの進み（予想 → 手順 → つまり）。画面を持たない純粋関数（stats2-course の issue 1085）
import type { HandsData, State, Values, When } from "./types";

export type Progress = {
  /** 予想。まだなら null（動かしても、1つ目の手順が済むまでは選べる）、予想せずに済ませたか、予想を置かない体験なら "" */
  pick: string | null;
  /** 動かして、数を見たあとに選んだ（予想とは呼ばない。外部の別レビュー 2026-12-30） */
  late?: boolean;
  /** 手順ごとの、済んだときに分かった数。まだなら null */
  recs: (string | null)[];
  /** 動かして通った所（引く途中も入れる。離した所だけだと、最小を通り過ぎて離したときに「試した中の最小」が違う数になる） */
  tried: State[];
};

const same = (a: State, b: State) => Object.keys(a).every((k) => a[k] === b[k]);
export const pass = (tried: State[], st: State): State[] => (tried.some((t) => same(t, st)) ? tried : [...tried, st]);

export const start = (d: Pick<HandsData, "steps" | "ask">, first: State): Progress => ({
  pick: d.ask ? null : "",
  recs: d.steps.map(() => null),
  tried: [first],
});

export function meets(when: When, vals: Values): boolean {
  return when.every(([k, op, want]) => {
    const got = vals[k]?.v;
    if (got === undefined) throw new Error(`体験ノート：場面にない数の名前 ${k}`);
    if (op === "=") return typeof want === "number" ? Math.abs(Number(got) - want) < 1e-9 : got === want;
    const a = Number(got),
      b = Number(want);
    if (op === "<") return a < b - 1e-9;
    if (op === "<=") return a <= b + 1e-9;
    if (op === ">") return a > b + 1e-9;
    return a >= b - 1e-9;
  });
}

/** 予想の前は、数を「？」にする（wait）。図に初めから見えている数（open）は隠さない */
export const veiled = (vals: Values): Values =>
  Object.fromEntries(Object.entries(vals).map(([k, x]) => [k, x.open ? x : { ...x, s: "？" }]));

export const fill = (text: string, vals: Values): string =>
  text.replace(/\{([^{}]+)\}/g, (_, k: string) => {
    const v = vals[k];
    if (!v) throw new Error(`体験ノート：場面にない数の名前 ${k}`);
    return v.s;
  });

/** 指を離した所（または −・＋ を押した所）で、今の手順だけを見る。順に済ませるので、通りすぎた途中の値では済まない */
export function settle(
  d: Pick<HandsData, "steps">,
  p: Progress,
  state: State,
  vals: Values,
  /** 「この数に決める」を押した（decide の手順は、これでだけ済む） */
  decided = false,
): Progress {
  const now = p.recs.indexOf(null);
  const done = now >= 0 && !!d.steps[now]!.decide === decided && meets(d.steps[now]!.when, vals);
  return {
    ...p,
    pick: done ? (p.pick ?? "") : p.pick,
    recs: done ? p.recs.map((r, i) => (i === now ? fill(d.steps[now]!.rec, vals) : r)) : p.recs,
    tried: pass(p.tried, state),
  };
}

/** 予想を選ぶ。数を伏せていない体験では、動かしたあとの答えは「動かしてから選んだ」と残す */
export const choose = (d: Pick<HandsData, "wait">, p: Progress, pick: string): Progress => ({
  ...p,
  pick,
  late: !d.wait && p.tried.length > 1,
});

/** 今の番号（0＝予想、1〜＝手順、手順の数+1＝つまり） */
export const nowAt = (p: Progress): number => {
  if (p.pick === null) return 0;
  const i = p.recs.indexOf(null);
  return i < 0 ? p.recs.length + 1 : i + 1;
};
