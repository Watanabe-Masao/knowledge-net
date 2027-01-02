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
import { draws } from "./draws";
import { groups } from "./groups";
import { loss } from "./loss";
import { marks } from "./marks";
import { mix } from "./mix";
import { part } from "./part";
import { party } from "./party";
import { path } from "./path";
import { shift } from "./shift";
import { together } from "./together";
import { units } from "./units";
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
  draws: draws as unknown as Scene<never>,
  groups: groups as unknown as Scene<never>,
  loss: loss as unknown as Scene<never>,
  marks: marks as unknown as Scene<never>,
  mix: mix as unknown as Scene<never>,
  part: part as unknown as Scene<never>,
  party: party as unknown as Scene<never>,
  path: path as unknown as Scene<never>,
  shift: shift as unknown as Scene<never>,
  together: together as unknown as Scene<never>,
  units: units as unknown as Scene<never>,
  window: win as unknown as Scene<never>,
};
