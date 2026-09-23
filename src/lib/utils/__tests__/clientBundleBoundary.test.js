/**
 * No "use client" file may reach a module that imports `next/headers`.
 *
 * ⚠️ IT IS A BUILD BREAK, NOT A WARNING, AND ONE IMPORT DID IT. Live 2026-09-23 the whole
 * app stopped building on "You're importing a component that needs next/headers". The
 * cause was a one-line pure function, `getAdCurrency`, living in `getMetaIntegration.js`
 * next to two functions that need `getAuthUser()`. A module is imported whole, so wanting
 * the pure line pulled the Supabase server client into the browser:
 *
 *   LearningNote.jsx ("use client")
 *     -> lib/ads/plan/readPlanLearning.js
 *        -> lib/ads/business/priceCampaign.js
 *           -> lib/ads/business/marketProfile.js   <- wanted only getAdCurrency
 *              -> lib/utils/getMetaIntegration.js -> withAuth.js -> database/server.js
 *
 * Nine client components broke through that single edge, and none of them had changed.
 * A component four hops away cannot see what it is dragging, so the check has to be the
 * graph rather than anyone's care at the call site.
 *
 * ⚠️ THE FIX IS ALWAYS THE BOUNDARY, NEVER A RE-ROUTE. When this fails, split the pure
 * part into its own module and re-export it from the server one — do not add a dynamic
 * import, and do not move the call. The pure thing was simply in the wrong file.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, dirname, resolve } from "path";

const SRC = resolve(__dirname, "../../..");
const SERVER_ONLY = ["services/database/server.js", "lib/utils/withAuth.js"].map((p) => join(SRC, p));

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) { if (entry !== "node_modules") walk(p); }
    else if (/\.(js|jsx)$/.test(entry)) files.push(p);
  }
})(SRC);

const resolveImport = (from, spec) => {
  let base;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.js`, `${base}.jsx`, join(base, "index.js"), join(base, "index.jsx")]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
};

const graph = new Map();
const clients = [];
for (const file of files) {
  const source = readFileSync(file, "utf8");
  if (/^\s*["']use client["']/m.test(source.slice(0, 400))) clients.push(file);
  /**
   * ⚠️ STRIP COMMENTS FIRST. `getMetaIntegration.js` carries a note reading
   * `import directly from "@/lib/utils/withAuth"`, and counting prose as an edge made 283
   * innocent files look poisoned while hiding which one actually was.
   */
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const deps = [];
  for (const m of code.matchAll(/(?:^|[\s;}])(?:from\s+|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/gm)) {
    const target = resolveImport(file, m[1]);
    if (target) deps.push(target);
  }
  graph.set(file, deps);
}

/** The shortest import chain from `start` to any server-only module, or null. */
function chainToServer(start) {
  const seen = new Set([start]);
  const queue = [[start]];
  while (queue.length) {
    const path = queue.shift();
    const node = path[path.length - 1];
    if (SERVER_ONLY.includes(node) && node !== start) return path;
    for (const dep of graph.get(node) || []) {
      if (!seen.has(dep)) { seen.add(dep); queue.push([...path, dep]); }
    }
  }
  return null;
}

describe("the client bundle never reaches next/headers", () => {
  // A test that scans nothing passes for the wrong reason.
  it("actually found the app to scan", () => {
    expect(files.length).toBeGreaterThan(2000);
    expect(clients.length).toBeGreaterThan(400);
    for (const server of SERVER_ONLY) expect(existsSync(server), server).toBe(true);
  });

  it("no client component imports its way to the server Supabase client", () => {
    const rel = (p) => p.replace(`${SRC}/`, "");
    const broken = clients
      .map((c) => chainToServer(c))
      .filter(Boolean)
      .map((chain) => chain.map(rel).join("\n     -> "));
    expect(broken, `client components reaching a server-only module:\n\n${broken.join("\n\n")}`)
      .toHaveLength(0);
  });
});
