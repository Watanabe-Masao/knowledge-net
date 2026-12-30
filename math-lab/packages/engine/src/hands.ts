// 体験学習（ハンズオン）の計算（stats2-course の issue 1085）。画面を持たない純粋関数。
import { dataMean } from "./describe";
import { fitLine } from "./scatter";

export type TurnedLine = {
  /** 傾き・切片（平均の点を通るので、切片は ȳ−傾き×x̄） */
  m: number;
  c: number;
  mx: number;
  my: number;
  /** 各点の縦のずれ（y−線の高さ）と、その2乗の和 */
  dev: number[];
  sum: number;
  /** 線がぴったり通る点の数 */
  hit: number;
  /** 2乗の和がいちばん小さい傾き */
  best: number;
};

/** 平均の点を軸に回した直線（傾き m）の、縦のずれとその2乗の和。どの傾きでも、2乗の和がいちばん小さい高さは平均の点を通るときなので、
 *  傾きだけを動かして最小二乗の直線にたどり着ける */
export function turnedLine(x: number[], y: number[], m: number): TurnedLine {
  const mx = dataMean(x),
    my = dataMean(y);
  const c = my - m * mx;
  const dev = x.map((v, i) => y[i]! - (c + m * v));
  return {
    m,
    c,
    mx,
    my,
    dev,
    sum: dev.reduce((s, e) => s + e * e, 0),
    hit: dev.filter((e) => Math.abs(e) < 1e-9).length,
    best: fitLine(x, y).b,
  };
}
