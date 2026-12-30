// 場面の一覧。新しい体験ノートは、まず今ある場面で書けるかを見て、書けなければここに1つ足す
import { bins } from "./bins";
import { cross } from "./cross";
import { flag } from "./flag";
import { level } from "./level";
import { line } from "./line";
import { order } from "./order";
import { repeat } from "./repeat";
import { stock } from "./stock";
import { win } from "./window";
import type { Scene } from "./types";

export const SCENES: Record<string, Scene<never>> = {
  line: line as unknown as Scene<never>,
  flag: flag as unknown as Scene<never>,
  order: order as unknown as Scene<never>,
  repeat: repeat as unknown as Scene<never>,
  bins: bins as unknown as Scene<never>,
  cross: cross as unknown as Scene<never>,
  level: level as unknown as Scene<never>,
  stock: stock as unknown as Scene<never>,
  window: win as unknown as Scene<never>,
};
