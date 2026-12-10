import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
// 手触りの値と土台（math-lab の tokens.css・base.css）。"@math-lab/ui" を名前なしで読むだけだと、部品の束（sideEffects は CSS だけ）
// として読み飛ばされるので、CSS を直に読む（実験室・作業台を開くときに読む形にしたとき。stats2-course の包括レビュー ST-02）
import "@math-lab/ui/tokens.css";
import "@math-lab/ui/base.css";
import App from "./App";
import FormulaHold from "./FormulaHold";

// 式の長押しの見張りは画面の一番外側に1つ（どの画面の式でも同じ働き。stats2-course の issue 751）
createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <FormulaHold />
  </>,
);
