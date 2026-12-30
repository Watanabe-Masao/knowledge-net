// 場面 groups：呼ぶ順番を自分で決めて並びを作り、同じ顔ぶれの並びが1本の帯に集まるのを見る（組合せ。教科書 第15章 15.4。stats2-course の issue 1085）
import s from "./Hands.module.css";
import type { Scene, State } from "./types";

type Set = { names: string[]; r: number };
const keys = (set: Set) => Array.from({ length: set.r }, (_, i) => `p${i}`);
const seq = (set: Set, st: State) => keys(set).map((k) => String(st[k]));
const team = (set: Set, q: string[]) => set.names.filter((n) => q.includes(n)).join("・");
/** 作った並び（同じ並びは1回） */
const made = (set: Set, tried: State[]) => {
  const all = new Map<string, string[]>();
  for (const st of tried) {
    const q = seq(set, st);
    if (new Set(q).size === set.r) all.set(q.join(""), q);
  }
  return [...all.values()];
};
/** 選び方の全部（帯の名前） */
const teams = (set: Set): string[] => {
  const pick = (from: number, left: number): string[][] =>
    left === 0
      ? [[]]
      : set.names.slice(from).flatMap((n, i) => pick(from + i + 1, left - 1).map((rest) => [n, ...rest]));
  return pick(0, set.r).map((q) => q.join("・"));
};
const fact = (n: number): number => (n < 2 ? 1 : n * fact(n - 1));
const W = 360,
  L = 74,
  h = 30;

export const groups: Scene<Set> = {
  init: (set) => Object.fromEntries(keys(set).map((k, i) => [k, set.names[i]!])),
  knobs: (set) => keys(set).map((k, i) => ({ key: k, label: `${i + 1}人目`, kind: "choice", options: set.names })),
  // 同じ人を2回は選べないので、もう選んである人を押したら、2人を入れ替える
  fix(set, state, key, v) {
    const other = keys(set).find((k) => k !== key && state[k] === v);
    return { ...state, [key]: v, ...(other ? { [other]: state[key]! } : {}) };
  },
  values(set, state, first, tried) {
    const q = seq(set, state),
      all = made(set, tried),
      t = team(set, q);
    const same = all.filter((a) => team(set, a) === t).length;
    return {
      seq: { v: q.join(""), s: q.join("→") },
      team: { v: t, s: t },
      same: { v: same, s: String(same) },
      teams: { v: new Set(all.map((a) => team(set, a))).size, s: String(new Set(all.map((a) => team(set, a))).size) },
      // 今の並びの帯が、はじめの3人の帯と違うか（前に作った並びの数だけで、手順が済まないように）
      moved: { v: t === team(set, seq(set, first)) ? "同じ帯" : "別の帯", s: "" },
      made: { v: all.length, s: String(all.length) },
    };
  },
  View({ set, state, tried }) {
    const all = made(set, tried),
      now = seq(set, state).join("");
    const cols = fact(set.r),
      w = (W - L) / cols;
    return (
      <svg
        viewBox={`0 0 ${W} ${teams(set).length * (h + 6)}`}
        className={s.svg}
        role="img"
        aria-label={teams(set)
          .map((t) => `${t}の帯：${all.filter((q) => team(set, q) === t).length}つ`)
          .join("。")}
      >
        {teams(set).map((t, r) => {
          const row = all.filter((q) => team(set, q) === t),
            y = r * (h + 6);
          return (
            <g key={t}>
              <text x={0} y={y + h / 2 + 4}>
                {t}
              </text>
              {Array.from({ length: cols }, (_, i) => {
                const q = row[i]?.join("");
                return (
                  <g key={i}>
                    <rect
                      x={L + i * w + 1}
                      y={y}
                      width={w - 3}
                      height={h}
                      rx={4}
                      className={q ? (q === now ? s.hiSoft : s.mainSoft) : s.slot}
                    />
                    {q && (
                      <text x={L + i * w + w / 2 - 0.5} y={y + h / 2 + 4} textAnchor="middle">
                        {q}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    );
  },
};
