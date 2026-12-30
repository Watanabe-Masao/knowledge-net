// 場面の一覧。新しい体験学習は、まず今ある場面で書けるかを見て、書けなければここに1つ足す
import { line } from "./line";
import type { Scene } from "./types";

export const SCENES: Record<string, Scene<never>> = { line: line as unknown as Scene<never> };
