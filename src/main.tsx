import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "@math-lab/ui"; // 手触りの値と土台（math-lab の部品の写し。tokens.css・base.css）
import App from "./App";
import FormulaHold from "./FormulaHold";

// 式の長押しの見張りは画面の一番外側に1つ（どの画面の式でも同じ働き。stats2-course の issue 751）
createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <FormulaHold />
  </>,
);
