// 問いの形の部品（stats2-course issue 161。試作「二項分布の問いの試作」版2 の形）。どの問いも同じ部品で組む：
// - 分布の行（数と割合つきの横棒）・理論の行・前と後を並べる行・実験と理論を比べる行
// - 数の比べ表（実験・理論・差と揺れの目安。「中／外」で言い、一致したとは言わない）
// - 移り変わりの図（倍々の時点・再生・理論の破線と値・線の名前・揺れの目安は初めは隠す。縦の範囲は線と理論から決め、再生の間は動かさない）
// - 下の操作の帯（札を押すと、その操作だけが出る）・桁の目盛りの予想・3つから選ぶ
import { NUM2, PCT0, SIG3, formatApply } from "@math-lab/engine";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { haptic, reduced } from "./motion";
import s from "./QuestionParts.module.css";

export const pShort = (v: number) =>
  !Number.isFinite(v) ? "—" : v === 0 ? "0%" : v < 0.001 ? "<0.1%" : `${Number((v * 100).toFixed(1))}%`;
/** 割合どうしの差は % ではなくポイントで呼ぶ（⑦ の 4：割合の % と差のポイントを分ける。stats2-course #379） */
export const ptShort = (v: number) =>
  // 10 ポイントより小さい差は有効数字2桁（±0.97 を ±1 に丸めて、照らしの ±0.97 と食い違わせない。stats2-course #379）
  !Number.isFinite(v) ? "—" : `${Number(v * 100 < 10 ? (v * 100).toPrecision(2) : (v * 100).toFixed(1))} ポイント`;
/** 頻度を「約 x%」で言う（0.1% より小さければ「0.1% 未満」。丸めて 0% に見せない。⑦ の 2。stats2-course #379） */
export const about = (v: number) =>
  !Number.isFinite(v) ? "—" : v < 0.001 ? "0.1% 未満" : `約 ${Number((v * 100).toPrecision(2))}%`;
/** 有効数字3桁の％（丸めて 0 に見せない）。応用の課題の答えと同じ関数（engine の formatApply。stats2-course #171） */
export const pctSig = (v: number) => formatApply(v, SIG3);
/** 約 N セットに1回 */
export const oneIn = (v: number) => {
  if (!(v > 0)) return "起きない";
  if (v >= 0.5) return v >= 1 ? "毎セット" : "2セットに1回より多い";
  const n = 1 / v,
    r = n >= 1e4 ? Number(n.toPrecision(2)) : Math.round(n);
  const t =
    r >= 1e8 ? `${Number((r / 1e8).toPrecision(2))}億` : r >= 1e4 ? `${Number((r / 1e4).toPrecision(2))}万` : String(r);
  return `約 ${t} セットに1回`;
};
export const r2 = (v: number | undefined) => (v === undefined ? "—" : formatApply(v, NUM2));
/** 回数の照らし：実験の回数は整数、理論の回数とずれは小数1桁（見えている数どうしの引き算が合う。29 − 26.7 ＝ ＋2.3。stats2-course #200 の ⑥） */
export const fmtCount = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
export const fmtN = (x: number) =>
  x >= 10 ? String(Math.round(x)) : x >= 0.1 ? String(Number(x.toPrecision(2))) : String(Number(x.toPrecision(1)));
export const pc = (p: number) => formatApply(p, PCT0);
/** 照らし（実験・理論・ずれ・ずれの目安）の小数の桁：目安が有効数字2桁で読める桁（少なくとも base 桁、多くて4桁）。
 * 1つの行の数は同じ桁で、末尾の 0 も残して出す（見えている 実験−理論 が ずれ になる。27.0% − 26.7% ＝ ＋0.3。stats2-course #200） */
export const cmpDigits = (se: number | undefined, base: number) =>
  se !== undefined && se > 0 && Number.isFinite(se)
    ? Math.min(4, Math.max(base, 1 - Math.floor(Math.log10(se))))
    : base;
/** 見えている桁に丸めた値（ずれは丸めた 実験 − 丸めた 理論 で出す。3.4% − 2.8% を ＋0.5 と出さない。stats2-course #200） */
export const shown = (x: number, dp: number) => Number(x.toFixed(dp));
/** ずれの符号：丸めて 0 になるずれには符号を付けない（「−0」と出さない） */
export const signed = (d: number, dp: number) => {
  const t = Math.abs(d).toFixed(dp);
  return Number(t) === 0 ? t : `${d > 0 ? "＋" : "−"}${t}`;
};

/** 成功の回数ごとのセット数と割合（数つきの横棒）。inEvent の行は色を変える */
export function DistRows({
  counts,
  sets,
  inEvent,
  label = "成功の回数ごとのセット数と割合",
}: {
  counts: number[];
  sets: number;
  inEvent?: (k: number) => boolean;
  label?: string;
}) {
  const max = Math.max(1, ...counts);
  return (
    <>
      <div className={s.rowsHead} aria-hidden="true">
        <span>成功</span>
        <span />
        <span>セット</span>
        <span>割合</span>
      </div>
      <div className={s.rows} role="list" aria-label={label} data-testid="q-dist">
        {counts.map((c, k) => (
          <div key={k} role="listitem" className={inEvent?.(k) ? s.in : undefined} data-k={k} data-count={c}>
            <span>{k} 回</span>
            <span className={s.bar}>
              <i style={{ width: `${(c / max) * 100}%` }} />
            </span>
            <span>{c.toLocaleString()}</span>
            <span>{sets ? pShort(c / sets) : "—"}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** 理論の確率の行 */
/** 理論の確率の行。onPick を渡すと行を押して k を選べる（予測を表の行で直接選ぶ。UI レビュー「操作と入力」。stats2-course の issue 224・U6b）。
 *  選ぶときは radiogroup（行が radio）で、押せる高さを 44px にする */
export function TheoryRows({
  pmf,
  inEvent,
  mark,
  onPick,
  picked,
  pickLabel = "選ぶ",
}: {
  pmf: number[];
  inEvent?: (k: number) => boolean;
  mark?: number;
  onPick?: (k: number) => void;
  picked?: number | null;
  pickLabel?: string;
}) {
  const max = Math.max(1e-12, ...pmf);
  const cells = (v: number, k: number) => (
    <>
      <span>{k} 回</span>
      <span className={s.bar}>
        <i style={{ width: `${(v / max) * 100}%` }} />
      </span>
      <span>{onPick && picked === k ? "選んだ" : ""}</span>
      <span>{v > 0 && v < 1e-5 ? "<0.001%" : pctSig(v)}</span>
    </>
  );
  const cls = (k: number) =>
    [k === mark ? s.mark : inEvent?.(k) ? s.in : "", onPick && picked === k ? s.picked : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <>
      <div className={s.rowsHead} aria-hidden="true">
        <span>成功</span>
        <span />
        <span />
        <span>確率</span>
      </div>
      {onPick ? (
        <div className={`${s.rows} ${s.pickRows}`} role="radiogroup" aria-label={pickLabel} data-testid="q-theory">
          {pmf.map((v, k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={picked === k}
              aria-label={`${k} 回`}
              className={cls(k)}
              onClick={() => onPick(k)}
              data-testid={`q-pick-${k}`}
            >
              {cells(v, k)}
            </button>
          ))}
        </div>
      ) : (
        <div className={s.rows} role="list" aria-label="成功の回数ごとの理論の確率" data-testid="q-theory">
          {pmf.map((v, k) => (
            <div key={k} role="listitem" className={cls(k)} data-mark={k === mark ? "answer" : undefined}>
              {cells(v, k)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** 前と後（2つ）を1行に並べる。a・b は割合か確率。pk の行は色を変える */
export function PairRows({
  labels,
  a,
  b,
  names,
  pk,
}: {
  labels: string[];
  a: number[];
  b: number[];
  names: [string, string];
  pk?: number;
}) {
  const max = Math.max(1e-12, ...a, ...b);
  return (
    <>
      <div className={s.legend}>
        <span>
          <i className={s.kB} />
          {names[0]}
        </span>
        <span>
          <i />
          {names[1]}
        </span>
      </div>
      <div className={s.rowsHead} aria-hidden="true">
        <span />
        <span />
        <span>{names[0]}</span>
        <span>{names[1]}</span>
      </div>
      <div className={s.rows} role="list" data-testid="q-pair">
        {labels.map((l, k) => (
          <div key={k} role="listitem" className={k === pk ? s.pk : undefined}>
            <span>{l}</span>
            <span className={s.pair}>
              <span>
                <i style={{ width: `${((a[k] ?? 0) / max) * 100}%` }} />
              </span>
              <span>
                <i style={{ width: `${((b[k] ?? 0) / max) * 100}%` }} />
              </span>
            </span>
            <span>{a[k] === undefined ? "" : pShort(a[k]!)}</span>
            <span>{b[k] === undefined ? "" : pShort(b[k]!)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** 分布の比べ：k ごとに実験の割合（棒）と理論の確率（印）、ずれ（ポイント。2 以上を濃く） */
export function CompareRows({
  counts,
  sets,
  pmf,
  inEvent,
  thName = "理論",
}: {
  counts: number[];
  sets: number;
  pmf: number[];
  inEvent?: (k: number) => boolean;
  thName?: string;
}) {
  const fr = pmf.map((_, k) => (sets ? (counts[k] ?? 0) / sets : 0)),
    max = Math.max(1e-12, ...fr, ...pmf);
  return (
    <>
      <div className={s.legend}>
        <span>
          <i />
          実験の割合
        </span>
        <span>
          <i className={s.kLine} />
          {thName}の確率
        </span>
      </div>
      <div className={`${s.rowsHead} ${s.cmp}`} aria-hidden="true">
        <span>成功</span>
        <span />
        <span>実験</span>
        <span>{thName}</span>
        <span>ずれ</span>
      </div>
      <div
        className={`${s.rows} ${s.cmp}`}
        role="list"
        aria-label={`実験の割合と${thName}の確率`}
        data-testid="q-cmprows"
      >
        {pmf.map((v, k) => {
          const e = fr[k]!,
            d = e - v,
            // 強調の基準はずれの目安（±2×標準誤差）と同じ（固定の 2 ポイントを別に置かない。⑦ の 4。stats2-course #389）
            out = sets > 0 && Math.abs(d) > 2 * Math.sqrt((v * (1 - v)) / sets) + 1e-12;
          return (
            <div key={k} role="listitem" className={inEvent?.(k) ? s.in : undefined}>
              <span>{k} 回</span>
              <span className={s.bar}>
                <i style={{ width: `${(e / max) * 100}%` }} />
                <u style={{ left: `calc(${Math.min(99.5, (v / max) * 100)}% - 1px)` }} />
              </span>
              {/* 実験・理論・ずれは小数1桁にそろえる（理論の 0.05% 未満だけは「<0.1%」。丸めて 0 に見せない） */}
              <span>{`${(e * 100).toFixed(1)}%`}</span>
              <span>{v > 0 && v < 0.0005 ? "<0.1%" : `${(v * 100).toFixed(1)}%`}</span>
              <span className={out ? s.bigD : undefined} data-out={out ? "true" : undefined}>
                {signed(shown(e * 100, 1) - shown(v * 100, 1), 1)}
              </span>
            </div>
          );
        })}
      </div>
      <p className={s.muted}>
        ずれは実験−{thName}
        （ポイント）。ずれの目安（±2×標準誤差）の外の行を濃く出す（理論どおりでも1行につき約5%は外に出る）。
      </p>
    </>
  );
}

export type CmpRow = {
  label: string;
  exp: number | undefined;
  th: number;
  se?: number;
  fmt?: (v: number) => string;
  /** 注目する行（文から「色の行」と指す行） */
  hi?: boolean;
};
/** 数の比べ表：実験・理論・差（揺れの目安 ±2×標準誤差）と「中／外」。一致したとは言わない */
export function CompareTable({ rows, independent = false }: { rows: CmpRow[]; independent?: boolean }) {
  // 目安（se）のある行がなければ、差の列と「中・外」の凡例を出さない（目安のない行に目安の見出しを付けない。⑦ の 4。stats2-course #379）
  const hasSe = rows.some((r) => r.se !== undefined);
  // 行が多い照らしは、表全体のどれかが外に出る頻度も書く（⑦ の 2。stats2-course #389・issue 659）。
  // ±2×標準誤差の目安は、1行ずつの約5%が正規分布の近似なので、表全体の確率を「最大で」とは言わない（近似の和は上限にならない）。
  // 別々の実験の行（independent）は 1−0.95^k を近似の値として、同じ実験の行は 1行ずつを足した値を目安として書く
  const k = rows.filter((r) => r.se !== undefined).length,
    anyOutIndep = 1 - 0.95 ** k;
  return (
    <>
      <table className={s.table} data-testid="q-cmp">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">実験</th>
            <th scope="col">理論</th>
            {hasSe && <th scope="col">ずれ（ずれの目安）</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            // 割合（%・差はポイント）・回数・平均などの数は、行ごとに同じ桁で出す（cmpDigits）。それ以外の書き方の行は渡された fmt のまま
            const kind =
                r.fmt === pShort
                  ? "pct"
                  : r.fmt === fmtCount
                    ? "count"
                    : r.fmt === undefined || r.fmt === r2
                      ? "num"
                      : undefined,
              sc = kind === "pct" ? 100 : 1,
              dp = cmpDigits(r.se === undefined ? undefined : r.se * sc, kind === "num" ? 2 : 1),
              f =
                kind === undefined
                  ? r.fmt!
                  : (v: number) =>
                      kind === "count" && Number.isInteger(v)
                        ? String(v)
                        : `${(v * sc).toFixed(dp)}${kind === "pct" ? "%" : ""}`,
              d = r.exp === undefined ? undefined : r.exp - r.th,
              unit = kind === "pct" ? " ポイント" : "",
              // ずれは見えている 実験 と 理論 の差、中・外は見えている ずれ と 目安 で決める（表の数どうしで食い違わせない）
              dS = d === undefined || kind === undefined ? d : shown(r.exp! * sc, dp) - shown(r.th * sc, dp),
              dTxt = (x: number) =>
                kind === undefined ? `${x >= 0 ? "＋" : "−"}${r.fmt!(Math.abs(x))}` : signed(x, dp) + unit,
              seTxt = (x: number) => (kind === undefined ? r.fmt!(x) : (x * sc).toFixed(dp) + unit),
              inside =
                r.se === undefined || dS === undefined
                  ? undefined
                  : kind === undefined
                    ? Math.abs(dS) <= r.se
                    : Math.abs(shown(dS, dp)) <= shown(r.se * sc, dp);
            return (
              <tr
                key={r.label}
                data-inside={inside === undefined ? undefined : String(inside)}
                style={r.hi ? { fontWeight: 700, color: "var(--data-hi)" } : undefined}
              >
                <td>{r.label}</td>
                <td>{r.exp === undefined ? "—" : f(r.exp)}</td>
                <td>{f(r.th)}</td>
                {hasSe && (
                  <td>
                    {dS === undefined ? "—" : dTxt(dS)}
                    {r.se !== undefined && (
                      <small>
                        ±{seTxt(r.se)} <b className={inside ? s.inside : s.outside}>{inside ? "中" : "外"}</b>
                      </small>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {hasSe && (
        <p className={s.muted}>
          「中」：ずれがずれの目安（±2×標準誤差。理論どおりなら約95%
          がこの中に入る）の中。このずれは偶然のばらつきと矛盾しない。ただし、これだけで理論のモデルの前提が正しいとは言えない。「外」：偶然にしては大きいずれ。ただし理論が正しくても、1行につき約5%（20回に1回）は外に出る。
          {k >= 2 && (
            <span data-testid="q-cmp-any">
              {independent
                ? `理論どおりでも、この表の ${k} 行のどれかが外に出るのは${about(anyOutIndep)}（行は別々に作るので 1−0.95^${k}。1行ずつの約5%が正規分布の近似なので、これもおおよその値）。`
                : `理論どおりでも、この表の ${k} 行のどれかが外に出ることは珍しくない（同じ実験から出した行なので、1行ずつの約5%を足した約 ${k * 5}% が目安。1行ずつが正規分布の近似なので、上限とは言えない）。`}
            </span>
          )}
          セットを足しても外が続くなら、理論の前提が合っていないかを考える。
        </p>
      )}
    </>
  );
}

const CHECKS = [1, 3, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000];
export type RunSeries = { name: string; path: number[]; th: number; se?: (i: number) => number };
/** 移り変わりの図。series は 1〜2 本（2本なら1本目が前・灰、2本目が後・青） */
export function RunChart({
  title,
  ylab,
  fmt = r2,
  series,
  note,
  per = "セット",
  axis,
}: {
  title: string;
  ylab: string;
  fmt?: (v: number) => string;
  series: RunSeries[];
  note: string;
  /** 横軸の1つの単位（ふだんはセット。C-01 は1回の実験。⑦ の 4：実験の単位を同じ名前で。stats2-course #379） */
  per?: string;
  axis?: string;
}) {
  // 系列が1本のときは系列の名前を出さない（「実験 実験」と重ねない）
  const nm = (x: RunSeries) => (series.length > 1 ? `${x.name} ` : "");
  const N = Math.max(0, ...series.map((x) => x.path.length));
  const [upto, setUpto] = useState<number | null>(null);
  const [band, setBand] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    setUpto(null);
  }, [N]);
  if (!N) return null;
  const u = Math.min(upto ?? N, N);
  const W = 340,
    H = 190,
    L = 40,
    RR = 50,
    T = 14,
    B = 34;
  const xs = (i: number) => L + (N > 1 ? Math.log(i) / Math.log(N) : 0) * (W - L - RR);
  // 縦の範囲：線の実際の動きと理論（揺れの目安は入れない。再生の間も動かさない）
  const vals = series.flatMap((x) => [x.th, ...x.path]);
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  lo -= pad;
  hi += pad;
  const ys = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticksY = (() => {
    const span = hi - lo,
      st0 = 10 ** Math.floor(Math.log10(span / 4));
    const st = [1, 2, 2.5, 5, 10].map((m) => m * st0).find((x) => span / x <= 5) ?? st0 * 10;
    const out: number[] = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(Number(v.toPrecision(6)));
    return out;
  })();
  const one = series.length === 1,
    cls = (j: number) => (one || j === 1 ? [s.lineA, s.fillA, s.textA] : [s.lineB, s.fillB, s.textB]);
  const step = Math.max(1, Math.floor(u / 400));
  const pts = (x: RunSeries) => {
    const p: string[] = [];
    for (let i = 1; i <= u; i += i < 50 ? 1 : step) p.push(`${xs(i).toFixed(1)},${ys(x.path[i - 1]!).toFixed(1)}`);
    p.push(`${xs(u).toFixed(1)},${ys(x.path[u - 1]!).toFixed(1)}`);
    return p.join(" ");
  };
  const bandOf = (x: RunSeries) => {
    if (!x.se) return "";
    const up: string[] = [],
      dn: string[] = [];
    for (let i = 1; i <= N; i = Math.max(i + 1, Math.ceil(i * 1.15))) {
      up.push(`${xs(i).toFixed(1)},${ys(Math.min(hi, x.th + x.se(i))).toFixed(1)}`);
      dn.unshift(`${xs(i).toFixed(1)},${ys(Math.max(lo, x.th - x.se(i))).toFixed(1)}`);
    }
    return `${up.join(" ")} ${dn.join(" ")}`;
  };
  const ticks = CHECKS.filter((t) => t <= N);
  const under = ticks.filter((t) => t < N),
    chips = [...(under.length > 4 ? under.filter((t) => [1, 10, 100, 1000, 10000].includes(t)) : under), N];
  const thY = series.map((x) => ys(x.th));
  if (thY.length === 2 && Math.abs(thY[0]! - thY[1]!) < 12) {
    const m = (thY[0]! + thY[1]!) / 2,
      d = thY[0]! <= thY[1]! ? -6 : 6;
    thY[0] = m + d;
    thY[1] = m - d;
  }
  const top = Math.max(...series.map((x) => x.path[u - 1]!));
  const replay = () => {
    haptic();
    if (timer.current) clearInterval(timer.current);
    // 動きを減らす設定でも、1セット目から順に進む（線を伸ばす動きでなく、時点の切り替えで見せる。#142 の再生と同じ）
    let i = 1;
    setUpto(1);
    timer.current = setInterval(
      () => {
        i = Math.min(N, Math.max(i + 1, Math.ceil(i * 1.18)));
        setUpto(i);
        if (i >= N && timer.current) {
          clearInterval(timer.current);
          setUpto(null);
        }
      },
      reduced() ? 120 : 70,
    );
  };
  return (
    <div data-testid="q-run" data-upto={u}>
      {/* 目盛りのボタンの単位は、並びの上の1行で言う（ボタンを44px より細くしない。⑦ の 4。stats2-course #389） */}
      <p className={s.muted} data-testid="q-run-unit">
        何{per}目までを見るか（全部で {N.toLocaleString()} {per}）
      </p>
      <div
        className={s.chips}
        style={{ gridTemplateColumns: `repeat(${chips.length + 1}, 1fr)` }}
        role="radiogroup"
        aria-label={`何${per}目まで`}
      >
        {chips.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={u === t}
            onClick={() => {
              if (timer.current) clearInterval(timer.current);
              setUpto(t === N ? null : t);
            }}
          >
            {t === N ? "全部" : t.toLocaleString()}
          </button>
        ))}
        <button type="button" onClick={replay}>
          ▶ 再生
        </button>
      </div>
      <p className={s.muted} data-testid="q-run-stat">
        <b>
          {u.toLocaleString()} {per}まで
        </b>
        ：実験 {series.map((x) => `${nm(x)}${fmt(x.path[u - 1]!)}`).join("・")}／理論{" "}
        {series.map((x) => `${nm(x)}${fmt(x.th)}`).join("・")}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.chart}
        role="img"
        aria-label={title}
        data-testid="q-run-chart"
        data-lo={lo}
        data-hi={hi}
      >
        <text x={L} y={9}>
          {ylab}
        </text>
        <text x={W - 2} y={9} textAnchor="end">
          理論（破線・右の値）
        </text>
        {ticksY.map((v) => (
          <g key={v}>
            <line className={s.grid} x1={L} x2={W - RR} y1={ys(v)} y2={ys(v)} />
            <text x={L - 4} y={ys(v) + 3} textAnchor="end">
              {fmt(v)}
            </text>
          </g>
        ))}
        {band &&
          series.map(
            (x, j) =>
              x.se && (
                <polygon
                  key={`b${j}`}
                  className={cls(j)[1]}
                  opacity={0.14}
                  points={bandOf(x)}
                  data-testid="q-run-band"
                />
              ),
          )}
        {series.map((x, j) => (
          <g key={`t${j}`}>
            <line className={cls(j)[0]} x1={L} x2={W - RR} y1={ys(x.th)} y2={ys(x.th)} strokeDasharray="4 3" />
            <circle className={cls(j)[1]} cx={W - RR} cy={ys(x.th)} r={3} />
            <text className={cls(j)[2]} x={W - RR + 6} y={thY[j]! + 3}>
              {fmt(x.th)}
            </text>
          </g>
        ))}
        {series.map((x, j) => (
          <polyline
            key={`l${j}`}
            className={cls(j)[0]}
            fill="none"
            strokeWidth={2}
            points={pts(x)}
            data-testid={`q-run-line-${j}`}
          />
        ))}
        {series.map((x, j) => {
          const up = one || x.path[u - 1]! >= top;
          return (
            <text
              key={`n${j}`}
              className={cls(j)[2]}
              x={Math.min(W - RR - 4, xs(u))}
              y={ys(x.path[u - 1]!) + (up ? -7 : 14)}
              textAnchor="end"
              fontWeight={700}
            >
              {x.name}
            </text>
          );
        })}
        {ticks.map((t) => (
          <text key={t} x={xs(t)} y={H - 18} textAnchor="middle">
            {t.toLocaleString()}
          </text>
        ))}
        <text x={(L + W - RR) / 2} y={H - 3} textAnchor="middle">
          {axis ?? `${per}数`}（対数目盛：1・3・10・30…と約3倍ずつ進む）
        </text>
      </svg>
      {series.some((x) => x.se) && (
        <>
          <button type="button" className={s.toggle} onClick={() => setBand(!band)} data-testid="q-run-band-toggle">
            {band ? "ずれの目安を非表示" : "ずれの目安を表示"}
          </button>
          {band && (
            <p className={s.muted}>
              色の帯はずれの目安（理論 ±2×標準誤差）。多くはこの中に入るが、いつも必ずこの中に入る範囲ではない。
            </p>
          )}
        </>
      )}
      <p className={s.note} data-testid="q-run-note">
        {note}
      </p>
    </div>
  );
}

/** 下の操作の帯（渡辺さん 2026-11-03：iPhone の流儀）：ふだんは値の出た札だけ。札を押すとその1つのつまみが札の上に出て、
 *  触らないまま idle ミリ秒たつと自動でたたむ（つまみを押さえている間・動かしている間は消えない）。同じ札をもう一度押すか Esc でも閉じる。
 *  移動（別の問いへ）は帯に置かない：上の「戻る」と同じ機能なので1か所にする。action は学ぶ操作（この条件で予想から など）だけ */
export function Dock({
  chips,
  sel,
  onSel,
  children,
  action,
  mark,
  idle = 2000,
}: {
  chips: [string, string][];
  sel: string;
  onSel: (k: string) => void;
  children: ReactNode;
  action?: ReactNode;
  mark?: string;
  idle?: number;
}) {
  // 閉じるときはいきなり消さず、つまみの欄がすっと縮んで消える（closing の間だけ出しておく。渡辺さん 2026-11-03）
  const [open, setOpenRaw] = useState(false),
    [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    down = useRef(false),
    out = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const setOpen = (o: boolean) => {
    if (out.current) {
      clearTimeout(out.current);
      out.current = null;
    }
    if (o) {
      setClosing(false);
      setOpenRaw(true);
      return;
    }
    setOpenRaw(false);
    setClosing(true);
    out.current = setTimeout(() => {
      setClosing(false);
      out.current = null;
    }, 360); // 縮む動き（--dur-sheet 前後）のあと。動きを減らす設定でも必ず消える
  };
  const arm = () => {
    stop();
    if (!down.current) timer.current = setTimeout(() => setOpen(false), idle);
  };
  useEffect(
    () => () => {
      stop();
      if (out.current) clearTimeout(out.current);
    },
    [],
  );
  // 帯の上の端を --dock-gap（画面の下からの距離）に出す。道具で確かめる段のシートは、つまみが出ても帯の上に乗る（重ならない）
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const de = document.documentElement;
    let el: HTMLElement | null = root.current; // 帯を包む下の固定の欄（余白ごと）の上の端を測る。見つからなければ帯そのもの
    while (el && el !== document.body && getComputedStyle(el).position !== "fixed") el = el.parentElement;
    if (!el || el === document.body) el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const box = el,
      put = () => {
        for (const [k, v] of Object.entries({
          "--dock-gap": `${Math.max(0, window.innerHeight - box.getBoundingClientRect().top)}px`,
        }))
          de.style.setProperty(k, v);
      };
    const ro = new ResizeObserver(put);
    ro.observe(box);
    if (root.current && root.current !== box) ro.observe(root.current);
    window.addEventListener("resize", put);
    put();
    // 下の欄が動いて出てくる間（transform）は大きさが変わらず ResizeObserver が知らせないので、動きの終わりにも測る
    document.addEventListener("animationend", put, true);
    document.addEventListener("transitionend", put, true);
    const late = setTimeout(put, 500);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", put);
      document.removeEventListener("animationend", put, true);
      document.removeEventListener("transitionend", put, true);
      clearTimeout(late);
      de.style.removeProperty("--dock-gap");
    };
  }, []);
  const tap = (k: string) => {
    haptic();
    if (open && sel === k) {
      stop();
      setOpen(false);
      return;
    }
    onSel(k);
    setOpen(true);
    arm();
  };
  return (
    <div className={s.dock} ref={root}>
      {(open || closing) && (
        <div
          className={open ? s.dockCtl : `${s.dockCtl} ${s.dockOut}`}
          id="q-dock-ctl"
          data-testid={open ? "q-dock-ctl" : undefined}
          aria-hidden={!open || undefined}
          inert={!open || undefined}
          onPointerDown={() => {
            down.current = true;
            stop();
          }}
          onPointerUp={() => {
            down.current = false;
            arm();
          }}
          onPointerCancel={() => {
            down.current = false;
            arm();
          }}
          onInput={arm}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              stop();
              setOpen(false);
            } else arm();
          }}
        >
          {children}
        </div>
      )}
      <div
        className={s.chips}
        style={{ gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))` }}
        aria-label="変える条件"
      >
        {chips.map(([k, t]) => (
          <button
            key={k}
            type="button"
            aria-expanded={open && sel === k}
            aria-controls={open && sel === k ? "q-dock-ctl" : undefined}
            onClick={() => tap(k)}
            data-testid={`q-chip-${k}`}
            className={k === mark ? s.chipMark : undefined}
            data-mark={k === mark ? "answer" : undefined}
          >
            {t}
          </button>
        ))}
      </div>
      {action}
    </div>
  );
}

/** つまみ（名前と値の行の下）。動かしている間も onChange する */
/** つまみの両端の − ＋（1刻みずつ。押し続けると続けて動く）。高さはつまみと同じ（見た目は小さく、押せる範囲は 44px） */
function StepBtn({
  dir,
  value,
  min,
  max,
  step,
  onChange,
  label,
}: {
  dir: -1 | 1;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const cur = useRef(value);
  cur.current = value;
  const rep = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dec = (String(step).split(".")[1] ?? "").length;
  const at = dir < 0 ? value <= min : value >= max;
  const once = () => {
    const v = Math.min(max, Math.max(min, Number((cur.current + dir * step).toFixed(dec))));
    if (v !== cur.current) {
      cur.current = v;
      onChange(v);
      return true;
    }
    return false;
  };
  const end = () => {
    if (rep.current) clearTimeout(rep.current);
    rep.current = null;
  };
  const hold = (wait: number) => {
    rep.current = setTimeout(() => {
      if (once()) hold(70);
    }, wait);
  };
  useEffect(() => end, []);
  return (
    <button
      type="button"
      className={s.stepBtn}
      disabled={at}
      aria-label={`${label}を${dir < 0 ? "下げる" : "上げる"}`}
      data-testid={`${label}-${dir < 0 ? "minus" : "plus"}`}
      onPointerDown={(e) => {
        e.preventDefault();
        haptic();
        once();
        hold(380);
      }}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      onClick={(e) => {
        if (e.detail === 0) once();
      }}
    >
      {dir < 0 ? "−" : "＋"}
    </button>
  );
}
export function Field({
  label,
  value,
  min,
  max,
  step,
  show,
  onChange,
  id,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  show: (v: number) => string;
  onChange: (v: number) => void;
  id: string;
}) {
  return (
    <div className={s.field}>
      <label htmlFor={id}>
        <span>{label}</span>
        <b>{show(value)}</b>
      </label>
      <div className={s.fieldRow}>
        <StepBtn dir={-1} value={value} min={min} max={max} step={step} onChange={onChange} label={id} />
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          data-testid={id}
        />
        <StepBtn dir={1} value={value} min={min} max={max} step={step} onChange={onChange} label={id} />
      </div>
    </div>
  );
}

/** 切り替え（ちょうど／以上／以下 など） */
export function Seg<T extends string>({
  name,
  items,
  value,
  onChange,
  small,
}: {
  name: string;
  items: [T, string][];
  value: T;
  onChange: (v: T) => void;
  /** 小さな札（式の読み方など、面の中のさらに下の段。UI レビュー 11：切り替えの3段を形で分ける） */
  small?: boolean;
}) {
  return (
    <div
      className={small ? s.segSmall : s.seg}
      style={small ? undefined : { gridTemplateColumns: `repeat(${items.length}, 1fr)` }}
      role="radiogroup"
      aria-label={name}
    >
      {items.map(([v, t]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => {
            haptic();
            onChange(v);
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** 桁の目盛りの予想（大きい順の境目から選び肢を作る。何セットに1回の言い換えつき） */
export function scaleChoices(scale: number[]) {
  const labels = [
    ...scale.map((b, i) => (i === 0 ? `${pc(b)}以上` : `${pShort(b)}〜${pShort(scale[i - 1]!)}`)),
    `${pShort(scale[scale.length - 1]!)}未満`,
  ];
  const hints = [
    ...scale.map((b, i) =>
      i === 0
        ? `${Math.round(1 / b)}セットに1回以上`
        : `${Math.round(1 / scale[i - 1]!)}〜${Math.round(1 / b)}セットに1回`,
    ),
    `${Math.round(1 / scale[scale.length - 1]!)}セットに1回より少ない`,
  ];
  const of = (v: number) => {
    const i = scale.findIndex((b) => v >= b);
    return i < 0 ? scale.length : i;
  };
  const nearEdge = (v: number) => scale.some((b) => Math.abs(v - b) < b * 0.1);
  return { labels, hints, of, nearEdge };
}
export function ScaleChoice({
  name,
  scale,
  value,
  onChange,
}: {
  name: string;
  scale: number[];
  value: number | undefined;
  onChange: (i: number) => void;
}) {
  const c = scaleChoices(scale);
  return (
    <div className={s.scale} role="radiogroup" aria-label={name}>
      {c.labels.map((t, i) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === i}
          onClick={() => {
            haptic();
            onChange(i);
          }}
        >
          <span>{t}</span>
          <small>{c.hints[i]}</small>
        </button>
      ))}
    </div>
  );
}

export const qs = s;
