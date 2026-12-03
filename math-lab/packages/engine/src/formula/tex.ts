// 式の木から TeX を作る（#72）。括弧は演算の強さから付ける（手で書かない）。
// 記号は symbols の symbol（μ・σ・A∩B など）を TeX にして使う。wrap を渡すと、記号ごとに印を付けられる
// （画面で「押すと意味・今の値・概念が出る」ために \htmlData{sym=…}{…} で包む。KaTeX は trust が要る）。
import { isNum, isSym, type FormulaNode, type FormulaSymbol, type OpNode } from "./types";

export type TexOptions = {
  symbols?: FormulaSymbol[];
  /** 記号の TeX を包む（key と、包む前の TeX を受け取る） */
  wrap?: (key: string, tex: string) => string;
  /** 節に印を付ける（開いた所など。返した名前で \\htmlData{open=名前}{…} に包む） */
  mark?: (node: FormulaNode) => string | undefined;
  /** 節に任意の印（\\htmlData{…} の中身。例 "part=0"）。作業台で意味のかたまりを押せるように（#110） */
  data?: (node: FormulaNode) => string | undefined;
  /** 数の書き方（既定：小数10桁までで丸め、末尾の0を落とす） */
  num?: (v: number) => string;
};

const GREEK: Record<string, string> = {
  α: "\\alpha",
  β: "\\beta",
  γ: "\\gamma",
  δ: "\\delta",
  ε: "\\varepsilon",
  θ: "\\theta",
  λ: "\\lambda",
  μ: "\\mu",
  ν: "\\nu",
  π: "\\pi",
  ρ: "\\rho",
  σ: "\\sigma",
  τ: "\\tau",
  φ: "\\varphi",
  χ: "\\chi",
  ω: "\\omega",
  Σ: "\\Sigma",
  Φ: "\\Phi",
  Ω: "\\Omega",
  "∩": "\\cap ",
  "∪": "\\cup ",
  "−": "-",
};
const NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(GREEK)
    .filter(([k]) => /\p{L}/u.test(k))
    .map(([k, v]) => [v.slice(1).replace("var", ""), v]),
);

/** 表示の記号（μ_X・A∩B・σ）を TeX に。symbols にない key は、ギリシャ文字の名前（mu・lambda）か、そのまま。 */
export function symbolTex(key: string, symbols: FormulaSymbol[] = []): string {
  const s = symbols.find((x) => x.key === key && !/[()]/.test(x.symbol))?.symbol;
  if (s) {
    // 1字ずつ TeX に。命令（\mu など）のすぐあとに文字が続くときだけ空白を入れる（\mu X が \muX にならないように）
    // 命令（\theta など）のすぐあとの結合文字（θ̂ の U+0302・θ̄ の U+0304）は、命令の上に付く印にする
    // （KaTeX は命令のあとの結合文字を読めない。文字のあとの結合文字（X̄）はそのまま読めるので変えない。stats2-course #47 の U17・U21）
    const ACCENT: Record<string, string> = { "\u0302": "\\hat", "\u0304": "\\bar" };
    let out = "";
    for (const c of s) {
      const acc = ACCENT[c];
      const cmd = /\\[A-Za-z]+$/.exec(out);
      if (acc && cmd) {
        out = out.slice(0, cmd.index) + `${acc}{${cmd[0]}}`;
        continue;
      }
      const t = GREEK[c] ?? c;
      out += /\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(t) ? ` ${t}` : t;
    }
    // 2字以上の添え字（S_xy・S_xx）は波かっこで包む（S_xy のままだと TeX は x だけを添え字にする。stats2-course #148）
    return out.replace(/_([A-Za-z0-9]{2,})/g, "_{$1}");
  }
  const m = /^([a-z]+)([A-Z0-9]*)$/.exec(key);
  if (m && NAMES[m[1]!]) return NAMES[m[1]!] + (m[2] ? `_{${m[2]}}` : "");
  return key.length > 1 && /^[A-Za-z]+$/.test(key) ? `\\mathrm{${key}}` : key;
}

export function formatNum(v: number): string {
  if (!Number.isFinite(v)) return v > 0 ? "\\infty" : v < 0 ? "-\\infty" : "\\mathrm{NaN}";
  const s = String(Number(v.toPrecision(10)));
  return s.includes("e") ? v.toExponential(4).replace(/e\+?(-?)(\d+)/, "\\times 10^{$1$2}") : s;
}

// 強さ：比べる・等しい 0 ＜ 足す・引く 1 ＜ 掛ける・割る・符号 2 ＜ 累乗 3 ＜ 1つのかたまり 4
type Out = { t: string; p: number; num?: boolean; neg?: boolean; fn?: boolean; numeric?: boolean; big?: boolean }; // numeric：記号を含まない（数だけの式）、big：Σ・Π（あとに掛けるものが続くなら括弧）

const ATOM = 4;
const REL = { lt: "<", le: "\\le ", gt: ">", ge: "\\ge " } as const;
// 括弧：中身が高い（分数・Σ・∫・根号）ときだけ \left( \right) で伸ばす。ふつうは ( ) のまま（E\left(X\right) は E と ( の間が空いて見える）
const TALL = /\\(dfrac|sum|prod|int|sqrt)/;
const wrapParen = (t: string) => (TALL.test(t) ? `\\left(${t}\\right)` : `(${t})`);
const paren = (o: Out, need: boolean) => (need ? wrapParen(o.t) : o.t);

const numericTree = (n: FormulaNode): boolean => isNum(n) || (!isSym(n) && n.args.every(numericTree));

export function toTex(node: FormulaNode, opt: TexOptions = {}): string {
  const fmt = opt.num ?? formatNum;
  const sym = (k: string) => {
    const t = symbolTex(k, opt.symbols);
    return opt.wrap ? opt.wrap(k, t) : t;
  };

  const go = (n: FormulaNode): Out => {
    const o: Out = isSym(n)
      ? { t: sym(n.sym), p: ATOM }
      : isNum(n)
        ? n.num < 0
          ? { t: fmt(n.num), p: 2, num: true, neg: true }
          : { t: fmt(n.num), p: ATOM, num: true }
        : opNode(n);
    o.numeric = isNum(n) || (!isSym(n) && n.args.every((a) => isNum(a) || (!isSym(a) && numericTree(a))));
    const m = opt.mark?.(n),
      d = opt.data?.(n);
    let t = m ? `\\htmlData{open=${m}}{${o.t}}` : o.t;
    if (d) t = `\\htmlData{${d}}{${t}}`;
    return t === o.t ? o : { ...o, t };
  };

  const opNode = (n: OpNode): Out => {
    const a = n.args.map(go);
    switch (n.op) {
      case "eq":
        return { t: a.map((x) => x.t).join("="), p: 0 };
      // 比べる（関係の連なり）：引数の間に記号を置く。中に関係（強さ 0）があれば括弧（stats2-course #72）
      case "lt":
      case "le":
      case "gt":
      case "ge":
        return { t: a.map((x) => paren(x, x.p < 1)).join(REL[n.op]), p: 0 };
      case "add":
        return {
          t: a
            .map((x, i) => (i === 0 ? paren(x, x.p < 1) : x.neg && !x.num ? x.t : `+${paren(x, x.p < 1 || !!x.neg)}`))
            .join(""),
          p: 1,
        };
      case "sub":
        return {
          t: a.map((x, i) => (i === 0 ? paren(x, x.p < 1) : `-${paren(x, x.p <= 1 || !!x.neg)}`)).join(""),
          p: 1,
        };
      case "mul": {
        let t = "";
        a.forEach((x, i) => {
          const part = paren(x, x.p < 2 || (i > 0 && !!x.neg) || (!!x.big && i < a.length - 1)); // Σ・Π のあとに掛けるものが続くなら括弧（中身と読み違えない）
          if (i > 0) {
            const prev = a[i - 1]!;
            // 数のあとの数・括弧・分数、数字どうしが続く所は × を書く（2X・np はそのまま）
            // 数のあとの数・括弧・分数、数字どうし、数だけの式どうし（₁₀C₃ × 0.3³ × (1−0.3)⁷）は × を書く（2X・np(1−p) はそのまま）
            const times =
              x.num ||
              /^[\d.]/.test(part) ||
              (prev.numeric && x.numeric) ||
              (prev.num && /^(\\left|\\dfrac|\()/.test(part));
            t += times
              ? "\\times "
              : prev.fn && x.fn
                ? "\\,"
                : /\\[A-Za-z]+$/.test(t) && /^[A-Za-z]/.test(part)
                  ? " "
                  : ""; // \lambda e が \lambdae にならないように
          }
          t += part;
        });
        return { t, p: 2, neg: !!a[0]?.neg };
      }
      case "div":
        return { t: `\\dfrac{${a[0]!.t}}{${a[1]!.t}}`, p: ATOM };
      case "neg":
        return { t: `-${paren(a[0]!, a[0]!.p < 2 || !!a[0]!.neg)}`, p: 2, neg: true }; // −λx はそのまま、−(a+b) と −(−a) だけ括弧
      case "pow":
        return {
          t: `${paren(a[0]!, a[0]!.p < ATOM || !!a[0]!.neg || /^\\dfrac/.test(a[0]!.t) || !!a[0]!.fn)}^{${a[1]!.t}}`,
          p: 3,
        };
      case "sqrt":
        return { t: `\\sqrt{${a[0]!.t}}`, p: ATOM };
      case "abs":
        return { t: `\\left|${a[0]!.t}\\right|`, p: ATOM };
      case "sum":
      case "prod": {
        const big = n.op === "sum" ? "\\sum" : "\\prod";
        const v = n.var ? sym(n.var) : "";
        const sub = n.lower ? `${v}=${go(n.lower).t}` : v;
        const sup = n.upper ? `^{${go(n.upper).t}}` : "";
        return { t: `${big}_{${sub}}${sup}${paren(a[0]!, a[0]!.p < 2)}`, p: 2, big: true };
      }
      case "int": {
        const lo = n.lower ? go(n.lower).t : "-\\infty",
          hi = n.upper ? go(n.upper).t : "\\infty";
        return { t: `\\int_{${lo}}^{${hi}}${paren(a[0]!, a[0]!.p < 2)}\\,d${n.var ? sym(n.var) : "x"}`, p: 2 };
      }
      case "fn":
        return fn(n.name ?? "f", a);
    }
  };

  const fn = (name: string, a: Out[]): Out => {
    const list = a.map((x) => x.t).join(",\\,");
    switch (name) {
      case "comb":
        return { t: `{}_{${a[0]!.t}}\\mathrm{C}_{${a[1]!.t}}`, p: ATOM, fn: true };
      case "perm":
        return { t: `{}_{${a[0]!.t}}\\mathrm{P}_{${a[1]!.t}}`, p: ATOM, fn: true };
      case "fact":
        return { t: `${paren(a[0]!, a[0]!.p < ATOM || !!a[0]!.neg)}!`, p: ATOM };
      case "exp":
      case "log":
        return { t: `\\${name}${wrapParen(list)}`, p: ATOM, fn: true };
      default: {
        // データの記号（kind: data）を添え字1つで呼ぶ x(i) は、i 番目の値 xᵢ として下付きで書く（stats2-course の issue 673。値は env.fns の x）
        const sym = opt.symbols?.find((x) => x.key === name);
        if (sym?.kind === "data" && a.length === 1) {
          const base = symbolTex(name, opt.symbols);
          return { t: `${opt.wrap ? opt.wrap(name, base) : base}_{${a[0]!.t}}`, p: ATOM };
        }
        // ギリシャ文字の名前の関数（Phi・phi）は文字にする（\\mathrm{Phi} と書かない。stats2-course の issue 608）
        const head = NAMES[name] ?? (name.length > 1 ? `\\mathrm{${name}}` : name);
        return { t: `${opt.wrap ? opt.wrap(name, head) : head}${wrapParen(list)}`, p: ATOM, fn: true };
      }
    }
  };

  return go(node).t;
}
