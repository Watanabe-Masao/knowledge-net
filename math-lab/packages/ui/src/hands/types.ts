// 体験学習（ハンズオン）の型（stats2-course の issue 1085）。文（問い・手順・つまり）は教材のデータが持ち、
// 図・つまみ・数は場面の部品（Scene）が持つ。枠（Hands.tsx）は、どの場面でも同じ。
import type { ComponentType } from "react";

export type Op = "=" | "<" | "<=" | ">" | ">=";
export type When = [name: string, op: Op, value: string | number][];
export type HandsStep = { do: string; when: When; rec: string };

export type HandsData = {
  id: string;
  title: string;
  /** 確かめる中心の概念（教材名:概念の id） */
  concept: string;
  /** 場面の部品の名前（scenes.ts） */
  scene: string;
  set: Record<string, unknown>;
  task: string;
  ask: string;
  options: string[];
  steps: HandsStep[];
  /** 図の下に出す数（{名前} に場面の数が入る。**…** は今の値） */
  read: string;
  /** 予想の答え（済んだあとに、予想と並べて出す） */
  answer: string;
  gist: string;
};

export type State = Record<string, number | string>;
/** 場面の数：比べる値 v と、画面に出す文字 s */
export type Values = Record<string, { v: number | string; s: string }>;
export type Knob =
  | { key: string; label: string; kind: "range"; min: number; max: number; step: number; show: (v: number) => string }
  | { key: string; label: string; kind: "choice"; options: string[] };

export type ViewProps<S> = {
  set: S;
  state: State;
  first: State;
  /** 指を離した所の並び（自分が試した跡） */
  tried: State[];
};
export type Scene<S = never> = {
  init: (set: S) => State;
  knobs: (set: S) => Knob[];
  values: (set: S, state: State, first: State) => Values;
  View: ComponentType<ViewProps<S>>;
};

/** この画面が描ける場面（scenes.ts と同じ名前。部品を読まずに判定する。test/hands.test.ts が2つを照らす） */
export const HANDS_SCENES = ["line"];
export const handsSupported = (d: Pick<HandsData, "scene">) => HANDS_SCENES.includes(d.scene);
