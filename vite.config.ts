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
        find: /^@math-lab\/ui\/hands$/,
        replacement: fileURLToPath(new URL("math-lab/packages/ui/src/hands/index.ts", import.meta.url)),
      },
      {
        find: /^@math-lab\/engine$/,
        replacement: fileURLToPath(new URL("math-lab/packages/engine/src/index.ts", import.meta.url)),
      },
    ],
  },
  // CSS は1つのファイルにまとめる（実験室・作業台を開くときに読む形にしたら、部品の CSS が別のファイルに分かれて
  // base.css より前に読まれ、ボタンなどの決まりが上書きされた。CSS は小さいので、分けずに前と同じ順で読む）
  build: { cssCodeSplit: false },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
