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
  test: {
    include: ["src/**/*.test.js", "playbooks/**/*.test.js", "evals/**/*.test.js"],
    environment: "node",
  },
});
