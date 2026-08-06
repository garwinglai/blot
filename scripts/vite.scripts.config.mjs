import { defineConfig } from "vite";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Runner config for the one-off scripts in this folder (`vite-node -c ...`).
 *
 * Two things it exists for, both mirroring vitest.config.js:
 *   - the `@/…` aliases, so a script can import app modules the same way the app
 *     does instead of hand-rolling relative paths that break when files move;
 *   - `css.postcss: {}`, because the project's postcss.config.mjs is Next-shaped
 *     and vite-node otherwise fails to load it before running a single line.
 *
 * Without this, a plain `node script.mjs` also fails: the repo has no
 * "type": "module", so src/**\/*.js is CommonJS and an .mjs script cannot take
 * named imports from it.
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/playbooks\/(.*)/, replacement: path.resolve(root, "./playbooks/$1") },
      { find: /^@\/config\/(.*)/, replacement: path.resolve(root, "./config/$1") },
      { find: /^@\/(.*)/, replacement: path.resolve(root, "./src/$1") },
    ],
  },
  css: { postcss: {} },
});
