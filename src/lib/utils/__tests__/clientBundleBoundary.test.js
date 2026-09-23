/**
 * No "use client" file may import its way into server-only code.
 *
 * ⚠️ IT IS A BUILD BREAK, AND IT HAPPENED TWICE IN ONE DAY OFF ONE CAUSE. Live 2026-09-23
 * the app stopped building on "You're importing a component that needs next/headers". That
 * edge was cut, and it immediately broke again on `Can't resolve 'net'` — a different
 * builtin, down a different subtree, from the same client component:
 *
 *   LearningNote.jsx ("use client")
 *     -> lib/ads/plan/readPlanLearning.js
 *        -> lib/ads/business/priceCampaign.js     <- wanted only budgetAtCost
 *           -> funnelProjection -> funnelEstimatorGrounded -> @tavily/core -> net
 *           -> projectExpectedResultCost -> ai/core/router -> billing/usageContext
 *              -> node:async_hooks
 *
 * Both times the defect was a PURE helper living in a module that also does server work,
 * and a component four hops away that could not see what it was dragging. Nine client
 * components broke and none of them had changed.
 *
 * ⚠️⚠️ THE FIRST VERSION OF THIS TEST PASSED WHILE THE BUILD WAS BROKEN, which is the worse
 * failure. It hardcoded the two modules from the first incident — `database/server.js` and
 * `withAuth.js` — so it was a check for one symptom rather than for the class, and `net`
 * walked straight past it. The seeds are DERIVED now: anything importing `next/headers`, a
 * Node builtin, or a package that pulls one. A new server dependency is caught the day it
 * lands rather than the next time someone builds.
 *
 * ⚠️ THE FIX IS ALWAYS THE BOUNDARY, NEVER A RE-ROUTE. Split the pure part into its own
 * module and re-export it from the server one (see adCurrency.js, learningBudget.js). Do
 * not add a dynamic import and do not move the call: the pure thing was in the wrong file.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, dirname, resolve } from "path";

const SRC = resolve(__dirname, "../../..");

/** Builtins that simply do not exist in a browser bundle. */
const NODE_BUILTINS = new Set([
  "net", "fs", "http", "https", "child_process", "dns", "tls", "stream", "os", "zlib",
  "worker_threads", "perf_hooks", "cluster", "readline", "v8", "vm", "module", "async_hooks",
]);
/** Packages whose own dependencies reach a builtin. Add to this when one bites. */
const NODE_ONLY_PACKAGES = new Set(["@tavily/core", "https-proxy-agent", "agent-base"]);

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
const seeds = new Map(); // file -> why it is server-only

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
    const spec = m[1];
    const bare = spec.replace(/^node:/, "");
    if (spec.startsWith("node:") || NODE_BUILTINS.has(bare)) seeds.set(file, `imports the Node builtin "${spec}"`);
    else if (spec === "next/headers") seeds.set(file, 'imports "next/headers"');
    else if (NODE_ONLY_PACKAGES.has(spec)) seeds.set(file, `imports "${spec}", which pulls a Node builtin`);
    const target = resolveImport(file, spec);
    if (target) deps.push(target);
  }
  graph.set(file, deps);
}

/** The shortest import chain from `start` into server-only code, or null. */
function chainToServer(start) {
  const seen = new Set([start]);
  const queue = [[start]];
  while (queue.length) {
    const path = queue.shift();
    const node = path[path.length - 1];
    if (seeds.has(node) && node !== start) return path;
    for (const dep of graph.get(node) || []) {
      if (!seen.has(dep)) { seen.add(dep); queue.push([...path, dep]); }
    }
  }
  return null;
}

describe("the client bundle never reaches server-only code", () => {
  // A test that scans nothing, or finds no server code to scan FOR, passes for the wrong reason.
  it("actually found the app, its client components, and its server modules", () => {
    expect(files.length).toBeGreaterThan(2000);
    expect(clients.length).toBeGreaterThan(400);
    expect(seeds.size).toBeGreaterThan(10);
  });

  /**
   * ⚠️ BOTH DETECTORS, NAMED. The search returns the SHORTEST chain, so when two leaks exist
   * at once only one of them is ever reported — which is how the `next/headers` half of this
   * went unproven while the suite looked green. These assert each kind is recognised at all,
   * independently of whether anything currently reaches it.
   */
  it("recognises both kinds of server-only module", () => {
    const seedFor = (rel) => seeds.get(join(SRC, rel));
    expect(seedFor("services/database/server.js"), "next/headers detector").toMatch(/next\/headers/);
    expect(seedFor("lib/billing/usageContext.js"), "node builtin detector").toMatch(/Node builtin/);
  });

  it("no client component imports its way to a Node builtin or next/headers", () => {
    const rel = (p) => p.replace(`${SRC}/`, "");
    const broken = clients
      .map((c) => chainToServer(c))
      .filter(Boolean)
      .map((chain) => `${rel(chain[0])}\n     ${seeds.get(chain[chain.length - 1])}\n     ${chain.map(rel).join("\n     -> ")}`);
    expect(broken, `client components reaching server-only code:\n\n${broken.join("\n\n")}`)
      .toHaveLength(0);
  });
});
