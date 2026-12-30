// 場面の一覧。新しい体験学習は、まず今ある場面で書けるかを見て、書けなければここに1つ足す
import { flag } from "./flag";
import { line } from "./line";
import { order } from "./order";
import { repeat } from "./repeat";
import type { Scene } from "./types";

export const SCENES: Record<string, Scene<never>> = {
  line: line as unknown as Scene<never>,
  flag: flag as unknown as Scene<never>,
  order: order as unknown as Scene<never>,
  repeat: repeat as unknown as Scene<never>,
};
