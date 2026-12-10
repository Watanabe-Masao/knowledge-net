import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// GitHub Pages では https://watanabe-masao.github.io/knowledge-net/ に置く
export default defineConfig({
  base: "./",
  plugins: [react()],
  // 計算と部品は math-lab/packages（npm workspaces。以前は別のリポジトリの写しだった。stats2-course #210）
  resolve: {
    // 実験室と作業台は開くときに読むので、入口を別にする（src/lazyParts.tsx。stats2-course の包括レビュー ST-02）
    alias: [
      {
        find: /^@math-lab\/ui$/,
        replacement: fileURLToPath(new URL("math-lab/packages/ui/src/index.ts", import.meta.url)),
      },
      {
        find: /^@math-lab\/ui\/experiment$/,
        replacement: fileURLToPath(new URL("math-lab/packages/ui/src/Experiment.tsx", import.meta.url)),
      },
      {
        find: /^@math-lab\/ui\/workspace$/,
        replacement: fileURLToPath(new URL("math-lab/packages/ui/src/Workspace.tsx", import.meta.url)),
      },
      {
        find: /^@math-lab\/engine$/,
        replacement: fileURLToPath(new URL("math-lab/packages/engine/src/index.ts", import.meta.url)),
      },
    ],
  },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
