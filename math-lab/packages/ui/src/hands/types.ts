// 体験ノート（ハンズオン）の型（stats2-course の issue 1085）。文（問い・手順・つまり）は教材のデータが持ち、
// 図・つまみ・数は場面の部品（Scene）が持つ。枠（Hands.tsx）は、どの場面でも同じ。
import type { ComponentType } from "react";

export type Op = "=" | "<" | "<=" | ">" | ">=";
export type When = [name: string, op: Op, value: string | number][];
export type HandsForm = "予想して確かめる" | "動かして気づく" | "並べて比べる" | "作って理解する" | "判断して使う";
/** decide：学ぶ人が決める手順のボタンの字（「判断して使う」）。押したときの値を残す。正しい値はないので、動かしただけでは済みにしない */
export type HandsStep = { do: string; when: When; rec: string; decide?: string };

export type HandsData = {
  id: string;
  title: string;
  /** 確かめる教科書の「つまり」の題（どの学習目標のための体験か） */
  goal: string;
  /** 親の概念（教材名:概念の id。教科書の「つまり」の枠が持つ） */
  concept: string;
  /** 場面の部品の名前（scenes.ts） */
  scene: string;
  set: Record<string, unknown>;
  /** 学び方の形（画面の題の下に出す） */
  form: HandsForm;
  task: string;
  /** 予想の問いと選び肢。予想が気づきを助ける場面だけに置く（必須にしない。渡辺さん 2026-12-30） */
  ask?: string;
  options?: string[];
  steps: HandsStep[];
  /** 図の下に出す数（{名前} に場面の数が入る。**…** は今の値） */
  read: string;
  /** 予想の答え（ask があるときだけ。済んだあとに、予想と並べて出す） */
  answer?: string;
  gist: string;
  /** 説明できるか：別のデータの問いと、答えの例。手順が済んだこと（操作）とは分け、点も記録も付けない */
  check: { ask: string; answer: string };
  /** 予想するまで、数と図の答えを伏せる（開いた時の数で、予想の答えが分かる場面だけ） */
  wait?: boolean;
};

export type State = Record<string, number | string>;
/** 場面の数：比べる値 v と、画面に出す文字 s。open は、予想の前から見せてよい数 */
export type Values = Record<string, { v: number | string; s: string; open?: boolean }>;
export type Knob =
  | { key: string; label: string; kind: "range"; min: number; max: number; step: number; show: (v: number) => string }
  | { key: string; label: string; kind: "choice"; options: string[] };

export type ViewProps<S> = {
  set: S;
  state: State;
  first: State;
  /** 動かして通った所の並び（引く途中も入る。自分が試した跡） */
  tried: State[];
  /** 予想の前で、答えの分かる数を伏せるとき true（wait の体験だけ） */
  veil: boolean;
};
export type Scene<S = never> = {
  init: (set: S) => State;
  knobs: (set: S) => Knob[];
  /** tried は動かして通った所の並び（「試した中でいちばん小さい」のような数に使う） */
  values: (set: S, state: State, first: State, tried: State[]) => Values;
  /** つまみの組が決まりに合わないときの直し方（同じ人を2回選んだら入れ替える、など）。ないときは、そのまま置く */
  fix?: (set: S, state: State, key: string, v: number | string) => State;
  /** 予想の前に、図・目盛り・読み上げの答えも伏せられる場面だけ true（ない場面に wait を書くと、教材の試験が止める） */
  veils?: boolean;
  View: ComponentType<ViewProps<S>>;
};

/** この画面が描ける場面（scenes.ts と同じ名前。部品を読まずに判定する。test/hands.test.ts が2つを照らす） */
export const HANDS_SCENES = [
  "line",
  "flag",
  "order",
  "repeat",
  "bins",
  "cross",
  "window",
  "level",
  "stock",
  "groups",
  "draws",
  "mix",
  "units",
  "marks",
  "part",
  "path",
  "shift",
  "loss",
  "together",
  "party",
];
export const handsSupported = (d: Pick<HandsData, "scene">) => HANDS_SCENES.includes(d.scene);
