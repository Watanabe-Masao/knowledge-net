// 分類ごとの量と割合の図（stats2-course の issue 696：図表を目的で分ける）：棒グラフ（bars）・帯グラフ（bands）・円グラフ（pie）。
// bars・bands は教材の figures.py の同じ名前の型を移した（設定の名前も同じ）。pie は新しく足した。
// 割合・合計・平均は図を作るときに数から求める（図の中に計算した数を手で書かない）。
// 同じ分類は、帯と円で同じ色（CAT_COLORS の順）にする。円と帯を並べて比べるため。
import { Canvas, esc, f1, num, wrap, type Theme } from "./svg";

/** 分類の色の順（帯・円で共通。figures.py の bands の BLUE・SOFT・ORANGE・VIOLET に AQUA を足した） */
// 強調の色（data-hi：注目する値）と、注目しない色（data-1-soft）は分類に使わない。1つの色に意味は1つ（画面の原則 8）。
// 第11章で、帯グラフのパン（data-hi）が、すぐ前のクロス集計表の「割る数」の塗りと同じ色になった（stats2-course の issue 944 の
// 外部レビュー R04・BLKB-17。2026-12-17）。5つ目（「その他」になりやすい）は中立の灰
export const CAT_COLORS = ["data-1", "data-2", "data-3", "data-1-soft", "ink-3"] as const;
const catColor = (j: number) => CAT_COLORS[j % CAT_COLORS.length]!;

/** 数に文字のふちを付けて書く（棒・帯の上でも読めるように） */
function label(c: Canvas, x: number, y: number, t: string, size: number, color: string, width = 4) {
  c.add(
    `<text x="${f1(x)}" y="${f1(y)}" font-size="${c.fs(size)}"${c.paint({ fill: color, stroke: c.halo })} stroke-width="${width}" paint-order="stroke" text-anchor="middle" font-weight="bold">${esc(t)}</text>`,
  );
}

export type BarsSpec = {
  type: "bars";
  /** [[分類の名前, 量], …] */
  bars: [string, number][];
  unit?: string;
  decimals?: number;
  title?: string;
  /** 基準の値の点線（何の線かは note に書く） */
  ref?: { value: number };
  /** 最大と最小の棒に色を付け、最大÷最小の倍率を下に書く */
  mark_extremes?: boolean;
  /** 棒と棒の間の言葉（倍率など） */
  between?: string[];
  /** 平均の点線（平均は図を作るときに求める） */
  mean?: boolean;
  /** パレート図：累積の割合の折れ線（右端で 100%）と、点ごとの累積の %。棒は渡した順（多い順に並べて渡す） */
  cumulative?: boolean;
  note?: string;
};

export function drawBars(sp: BarsSpec, theme: Theme = "file"): string {
  const c = new Canvas(theme);
  const data = sp.bars;
  const unit = sp.unit ?? "";
  const vmax = Math.max(...data.map(([, v]) => v));
  const top = 46,
    base = 196,
    left = 16,
    right = 344;
  const fmt = (v: number) => (sp.decimals !== undefined ? v.toFixed(sp.decimals) : num(v));
  if (sp.title) c.para(8, 20, sp.title, sp.mean ? 230 : 344, 13.5, "ink", "bold");
  // パレート図は棒も合計（100%）の目盛りで描く（累積の線と同じ目盛り。棒の上端がその分類までの累積の線より下に来る）
  const T0 = data.reduce((a, [, v]) => a + v, 0);
  const scale = (base - top - 16) / (sp.cumulative ? T0 : vmax);
  const n = data.length;
  const slot = (right - left) / n;
  const bw = Math.min(44, slot * 0.6);
  c.line(left, base, right, base, "ink-2", 1);
  const vals = data.map(([, v]) => v);
  if (sp.ref) {
    const ry = base - sp.ref.value * scale;
    c.line(left, ry, right, ry, "ink", 1.4, "5 4");
  }
  const hi = Math.max(...vals),
    lo = Math.min(...vals);
  data.forEach(([lab, v], i) => {
    const cx = left + slot * (i + 0.5);
    const color = sp.mark_extremes && (v === hi || v === lo) ? "data-1" : "data-1-soft";
    c.rect(cx - bw / 2, base - v * scale, bw, v * scale, color, 3);
    label(c, cx, base - v * scale - 6, fmt(v) + unit, 12.5, "ink");
    wrap(lab, slot - 4, 11.5).forEach((ln, k) => c.text(cx, base + 16 + k * 14, ln, 11.5, "ink-2", "middle"));
  });
  (sp.between ?? []).forEach((lab, i) => {
    const x = left + slot * (i + 1);
    const yv = base - Math.max(data[i]![1], data[i + 1]![1]) * scale - 26;
    label(c, x, yv, lab, 12.5, "data-hi");
  });
  if (sp.cumulative) {
    // 累積の割合（0〜100%）は棒と同じ目盛り。% は点の右上、棒と棒の間に書く（棒の上の数と重ねない）
    const T = T0;
    let acc = 0;
    const pts = data.map(([, v], i) => {
      acc += v;
      return [left + slot * (i + 0.5), base - (acc / T) * (base - top - 16)] as const;
    });
    c.add(
      `<polyline points="${pts.map(([x, y]) => `${f1(x)},${f1(y)}`).join(" ")}" fill="none"${c.paint({ stroke: "data-hi" })} stroke-width="2"/>`,
    );
    acc = 0;
    data.forEach(([, v], i) => {
      acc += v;
      const [x, y] = pts[i]!;
      c.circle(x, y, 3.5, "data-hi");
      label(c, Math.min(x + slot * 0.5, 340), y - 6, `${Math.round((acc / T) * 100)}%`, 11.5, "data-hi", 3);
    });
  }
  if (sp.mean) {
    const m = vals.reduce((a, b) => a + b, 0) / n;
    const my = base - m * scale;
    c.line(left, my, right, my, "data-hi", 2, "6 4");
    c.line(right - 112, 15, right - 88, 15, "data-hi", 2, "6 4");
    c.text(right, 20, `平均 ${fmt(m)}${unit}`, 12.5, "data-hi", "end", "bold");
  }
  let y = base + 16 + 14 * Math.max(...data.map(([lab]) => wrap(lab, slot - 4, 11.5).length)) + 8;
  if (sp.mark_extremes)
    y = c.para(
      8,
      y,
      `最大 ${fmt(hi)}${unit} ÷ 最小 ${fmt(lo)}${unit} ≒ ${(hi / lo).toFixed(1)}倍`,
      344,
      13,
      "ink",
      "bold",
    );
  if (sp.cumulative) {
    // 凡例は1つの印に1行（色と形だけで伝えない。画面の原則 7）
    y = c.para(8, y + 2, "棒：度数（多い順）", 344, 12, "ink-2");
    y = c.para(8, y, "折れ線：その分類までの累積の割合", 344, 12, "data-hi");
  }
  if (sp.note) y = c.para(8, y + 2, sp.note, 344, 12.5, "ink-2");
  return c.done(y + 4, sp.title ?? `棒グラフ：${data.map(([l, v]) => `${l} ${fmt(v)}${unit}`).join("、")}`);
}

export type BandsSpec = {
  type: "bands";
  /** [[全体の名前, [分類ごとの度数, …]], …] */
  rows: [string, number[]][];
  /** 分類の名前（凡例） */
  cats: string[];
  /** 最後に全体の帯を足す（既定は足す。figures.py と同じ）。false で足さない */
  total?: boolean;
  total_label?: string;
  lines?: string[];
};

export function drawBands(sp: BandsSpec, theme: Theme = "file"): string {
  const { rows, cats } = sp;
  const withTotal = sp.total !== false;
  const tot = cats.map((_, j) => rows.reduce((a, r) => a + r[1][j]!, 0));
  const all: [string, number[]][] = withTotal ? [...rows, [sp.total_label ?? "全体", tot]] : rows;
  const c = new Canvas(theme);
  const left = 64,
    right = 344,
    bh = 30,
    gap = 14;
  // 凡例：左から並べ、右の端を越えるときは次の行へ（分類が5つでも切れないように）
  let lx = 8,
    ly = 22;
  cats.forEach((name, j) => {
    const w = 19 + [...name].reduce((t, ch) => t + (ch.codePointAt(0)! < 0x2000 ? 0.55 : 1), 0) * c.fs(12) + 14;
    if (lx + w > 352 && lx > 8) {
      lx = 8;
      ly += 20;
    }
    c.rect(lx, ly - 12, 14, 14, catColor(j), 2);
    c.text(lx + 19, ly, name, 12, "ink");
    lx += w;
  });
  const top = ly + 12;
  const cut: number[] = [];
  const T = tot.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (const v of tot.slice(0, -1)) {
    acc += v;
    cut.push(acc / T);
  }
  all.forEach(([name, vals], i) => {
    const isTotal = withTotal && i === rows.length;
    const y = top + i * (bh + gap) + (isTotal ? gap : 0);
    const n = vals.reduce((a, b) => a + b, 0);
    c.text(left - 8, y + bh / 2 + 5, name, 12.5, "ink", "end", isTotal ? "bold" : undefined);
    let x = left;
    vals.forEach((v, j) => {
      const w = ((right - left) * v) / n;
      c.rect(x, y, w, bh, catColor(j), 0, 0.85);
      // 区画の間に地の色の細線（色だけでなく境目でも分ける。色覚によって隣の色が近く見える。issue 945 の再審査 N3）
      if (j > 0) c.line(x, y, x, y + bh, c.halo, 1.5);
      if (w > 30) label(c, x + w / 2, y + bh / 2 + 5, `${num(Math.round((v / n) * 1000) / 10)}%`, 12.5, "ink", 3);
      x += w;
    });
  });
  const ybot = top + all.length * (bh + gap) + gap;
  // 全体の区切りの点線は、全体の帯があるときだけ（どの帯がどれだけずれているかを見る基準）
  if (withTotal)
    for (const q of cut) {
      const x = left + (right - left) * q;
      c.line(x, top - 4, x, ybot - gap, "ink", 1.4, "4 3");
    }
  let y = ybot + 4;
  for (const ln of sp.lines ?? []) y = c.para(8, y, ln, 344, 12.5, "ink");
  return c.done(y + 4, `帯グラフ：${all.map(([n]) => n).join("・")}の内訳（${cats.join("・")}）`);
}

export type PieSpec = {
  type: "pie";
  /** [[分類の名前, 度数か量], …]（どれも 0 以上。割合は図を作るときに合計で割る） */
  parts: [string, number][];
  title?: string;
  /** 全体の大きさの単位（「人」「万円」など。凡例に量と割合を書く） */
  unit?: string;
  note?: string;
};

/** 円グラフ：12時から時計回りに、分類の順に扇形を並べる。割合（中心角）は合計で割って求める。
 *  25° 以上の扇形には割合を中に書き、凡例には名前・量・割合を1行ずつ書く（色だけで伝えない。画面の原則 7） */
export function drawPie(sp: PieSpec, theme: Theme = "file"): string {
  const c = new Canvas(theme);
  const parts = sp.parts;
  if (parts.some(([, v]) => v < 0)) throw new Error("円グラフの量は 0 以上だけ");
  const T = parts.reduce((a, [, v]) => a + v, 0);
  if (!(T > 0)) throw new Error("円グラフの合計が 0");
  let y = 8;
  if (sp.title) y = c.para(8, 22, sp.title, 344, 13.5, "ink", "bold");
  const r = 78,
    cx = 104,
    cy = y + r + 12;
  let a0 = -Math.PI / 2;
  const pt = (a: number, rr = r) => `${f1(cx + rr * Math.cos(a))} ${f1(cy + rr * Math.sin(a))}`;
  parts.forEach(([, v], j) => {
    const a1 = a0 + (2 * Math.PI * v) / T;
    if (v > 0) {
      if (v === T) c.circle(cx, cy, r, catColor(j));
      else {
        const big = a1 - a0 > Math.PI ? 1 : 0;
        c.add(
          `<path d="M${f1(cx)} ${f1(cy)} L${pt(a0)} A${r} ${r} 0 ${big} 1 ${pt(a1)} Z"${c.paint({ fill: catColor(j), stroke: c.halo })} stroke-width="1.5"/>`,
        );
      }
      if (((a1 - a0) * 180) / Math.PI >= 25) {
        const am = (a0 + a1) / 2;
        const [lx, ly] = pt(am, r * 0.62)
          .split(" ")
          .map(Number) as [number, number];
        label(c, lx, ly + 5, `${Math.round((v / T) * 100)}%`, 12.5, "ink", 3);
      }
    }
    a0 = a1;
  });
  // 凡例：右に1行ずつ（■ 名前 量（割合））
  const lx = cx + r + 22;
  parts.forEach(([name, v], j) => {
    const ly = cy - (parts.length * 20) / 2 + j * 20 + 10;
    c.rect(lx, ly - 11, 12, 12, catColor(j), 2);
    const amount = sp.unit ? ` ${num(v)}${sp.unit}` : "";
    c.text(lx + 17, ly, `${name}${amount}（${num(Math.round((v / T) * 1000) / 10)}%）`, 11.5, "ink");
  });
  y = cy + r + 16;
  if (sp.unit) y = c.para(8, y + 4, `全体 ${num(T)}${sp.unit}`, 344, 12.5, "ink-2");
  if (sp.note) y = c.para(8, y + 2, sp.note, 344, 12.5, "ink-2");
  return c.done(
    y + 4,
    sp.title ?? `円グラフ：${parts.map(([n, v]) => `${n} ${Math.round((v / T) * 100)}%`).join("、")}`,
  );
}
