// 式を画像にする（stats2-course の issue 724。渡辺さん 2026-12-06「数式系は画像で保存、TeX 形式でコピーなどあれば学習者にとって親切」）。
// 画面の式は KaTeX の HTML なので、そのままでは画像にならない。保存するときだけ MathJax（式を線の形の SVG にする）を読み込み、
// SVG → PNG にする。字体を使わない線の形なので、iPhone の Safari でも絵の板（canvas）が汚れず（taint）、PNG に書き出せる。
// 地は白・字は黒（ノートや資料に貼る前提。色は tokens.json の静止図の地 figure-bg と字 ink）。
import { colorOf } from "@math-lab/ui";

let conv: Promise<(tex: string, display: boolean) => string> | null = null;

/** 画像の部品（MathJax）を読み込めなかった：画面を開いたまま公開が更新され、古い名前の部品を探した、など */
export class ImportFailed extends Error {}

/** MathJax を初めて使うときにだけ読み込む（本を読むだけの人に重い部品を読ませない）。読み込めなかったときは ImportFailed */
function converter() {
  conv ??= (async () => {
    let parts;
    try {
      parts = await Promise.all([
        import("mathjax-full/js/mathjax.js"),
        import("mathjax-full/js/input/tex.js"),
        import("mathjax-full/js/output/svg.js"),
        import("mathjax-full/js/adaptors/liteAdaptor.js"),
        import("mathjax-full/js/handlers/html.js"),
        import("mathjax-full/js/input/tex/base/BaseConfiguration.js"),
        import("mathjax-full/js/input/tex/ams/AmsConfiguration.js"),
      ]);
    } catch (e) {
      throw new ImportFailed(String(e));
    }
    const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }] = parts;
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const doc = mathjax.document("", {
      InputJax: new TeX({ packages: ["base", "ams"] }),
      OutputJax: new SVG({ fontCache: "none" }),
    });
    return (tex: string, display: boolean) => adaptor.innerHTML(doc.convert(tex, { display }) as never);
  })();
  // 読み込みに失敗したら、画面の側では覚えない（一時の失敗なら次の長押しで読み込める。ただし失敗したモジュールの読み込みを覚えるブラウザがあり、
  // 公開の更新で古い名前を探した失敗は読み込み直しでしか直らない。だからカードは「読み込み直す」を案内する。渡辺さん 2026-12-08 の実機確認）
  conv.catch(() => (conv = null));
  return conv;
}

/** TeX を、白い地・黒い字の SVG の文字列にする（大きさは字の高さ px で決める） */
export async function texToSvg(tex: string, px = 48): Promise<{ svg: string; w: number; h: number }> {
  const html = (await converter())(tex, true);
  const m = /<svg[\s\S]*<\/svg>/.exec(html);
  if (!m) throw new Error("式を SVG にできなかった");
  const inner = new DOMParser().parseFromString(m[0], "image/svg+xml").documentElement;
  const vb = (inner.getAttribute("viewBox") ?? "0 0 1000 1000").split(/\s+/).map(Number);
  const pad = px / 2;
  const w = Math.ceil((vb[2]! / 1000) * px + pad * 2),
    h = Math.ceil((vb[3]! / 1000) * px + pad * 2);
  inner.setAttribute("x", String(pad));
  inner.setAttribute("y", String(pad));
  inner.setAttribute("width", String(w - pad * 2));
  inner.setAttribute("height", String(h - pad * 2));
  inner.removeAttribute("style");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="${colorOf("figure-bg")}"/>` +
    `<g color="${colorOf("ink")}" fill="${colorOf("ink")}" stroke="${colorOf("ink")}">${new XMLSerializer().serializeToString(inner)}</g></svg>`;
  return { svg, w, h };
}

/** TeX を PNG にする（字の高さ 48px。細かく見えるよう 2 倍の画素） */
export async function texToPng(tex: string): Promise<Blob> {
  const { svg, w, h } = await texToSvg(tex);
  const img = new Image();
  // decode() ではなく読み込みの知らせで待つ（Safari で SVG の decode() が失敗する形があるため。読み込めたかだけを見る）
  await new Promise<void>((ok, ng) => {
    img.onload = () => ok();
    img.onerror = () => ng(new Error("式の画像を読み込めなかった"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const k = 2;
  const cv = document.createElement("canvas");
  cv.width = w * k;
  cv.height = h * k;
  cv.getContext("2d")!.drawImage(img, 0, 0, w * k, h * k);
  return new Promise((ok, ng) => cv.toBlob((b) => (b ? ok(b) : ng(new Error("PNG にできなかった"))), "image/png"));
}

/** 保存する：iPhone では共有の画面（「画像を保存」で写真へ）、できないときは書き出し（ダウンロード） */
export async function saveImage(blob: Blob, name: string): Promise<"shared" | "downloaded"> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return "shared";
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a); // 文書の外の a では、名前（download）を使わない形がある
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return "downloaded";
}
