import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/playbooks\/(.*)/, replacement: path.resolve(__dirname, "./playbooks/$1") },
      { find: /^@\/config\/(.*)/, replacement: path.resolve(__dirname, "./config/$1") },
      { find: /^@\/(.*)/, replacement: path.resolve(__dirname, "./src/$1") },
    ],
  },
  css: { postcss: {} }, // Disable PostCSS processing for tests
  // Match Next's JSX runtime. esbuild defaults to the classic transform, which
  // needs React in scope — our components rely on the automatic runtime, so a
  // test importing one would fail on "React is not defined".
  esbuild: { jsx: "automatic" },
  test: {
    include: ["src/**/*.test.js", "playbooks/**/*.test.js", "evals/**/*.test.js"],
    environment: "node",
  },
});
