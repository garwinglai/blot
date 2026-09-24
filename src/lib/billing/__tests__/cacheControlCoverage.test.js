import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { PROMPT_CACHE_TTL, cacheWriteMultiplier } from "@/lib/billing/creditConfig";

/**
 * Structural guard: a cache write must be priced at the TTL it actually asked for.
 *
 * Anthropic charges a DIFFERENT write premium per TTL (5m → 1.25x input, 1h → 2x) and
 * reports cache creation back as ONE number with no TTL attached. Nothing in the usage
 * payload can tell us which rate we were charged, so `costUsdForLLM` prices every write
 * off the single shared PROMPT_CACHE_TTL constant. That is only correct while every call
 * site SENDS that same constant.
 *
 * ⚠️ ONE DID NOT, AND IT COST REAL MONEY FOR WEEKS. The analyzer wrote its breakpoint as
 * a bare `{ type: "ephemeral" }` with no `ttl`. Anthropic applied its 5m default and
 * billed 1.25x; creditConfig read the global "1h" and charged 2x. Every campaign analysis
 * over-billed the user by ~21%, silently, with both halves of the code looking correct on
 * their own. The creditConfig note already warned about the opposite direction (request
 * says 1h, price says 1.25x → we eat it); this is the same bug pointed at the customer.
 *
 * So: any cacheControl in src carries an explicit ttl, and it is the shared constant.
 * A call site that wants a different TTL has to make the price know about it first.
 */

const SRC = join(process.cwd(), "src");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "__tests__" || name === "__evals__" || name === "__fixtures__") continue;
      walk(full, out);
    } else if (name.endsWith(".js") || name.endsWith(".jsx")) {
      out.push(full);
    }
  }
  return out;
}

// `cacheControl:` followed by its object literal, non-greedy to the first closing brace.
// Comments are stripped first so prose ABOUT caching cannot satisfy or trip the guard —
// the same mistake meterCoverage.test.js had to fix when a comment passed its /\bmeter\b/.
const CACHE_CONTROL = /cacheControl\s*:\s*\{[^}]*\}/g;
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const sites = walk(SRC).flatMap((file) => {
  const code = stripComments(readFileSync(file, "utf8"));
  return (code.match(CACHE_CONTROL) || []).map((snippet) => ({
    rel: relative(SRC, file).split("\\").join("/"),
    snippet: snippet.replace(/\s+/g, " "),
  }));
});

describe("every prompt-cache breakpoint is priced at the TTL it requests", () => {
  it("finds the cacheControl sites at all (guards the scan itself)", () => {
    // If the shape is renamed, the regex matches nothing and this suite would "pass"
    // while checking absolutely nothing — the failure mode meterCoverage.test.js names.
    expect(sites.length).toBeGreaterThan(0);
  });

  it("has no cacheControl that omits an explicit ttl", () => {
    const bare = sites.filter((s) => !/\bttl\s*:/.test(s.snippet));
    expect(
      bare.map((s) => `${s.rel} → ${s.snippet}`),
      "A cacheControl with no `ttl` gets Anthropic's 5m default (1.25x write) while "
        + "costUsdForLLM charges the shared PROMPT_CACHE_TTL rate. Add `ttl: PROMPT_CACHE_TTL`.",
    ).toEqual([]);
  });

  it("has no cacheControl whose ttl is a literal rather than the shared constant", () => {
    const literal = sites.filter((s) => /\bttl\s*:/.test(s.snippet) && !/ttl\s*:\s*PROMPT_CACHE_TTL/.test(s.snippet));
    expect(
      literal.map((s) => `${s.rel} → ${s.snippet}`),
      "Hardcoding a TTL lets the request drift from the price. Import PROMPT_CACHE_TTL "
        + "from creditConfig — the pricing file owns this number on purpose.",
    ).toEqual([]);
  });

  it("prices the shared TTL at a rate we actually know", () => {
    // A typo'd constant falls through to the dearest known rate, which silently
    // OVER-charges every user rather than erroring. Pin it to a real entry.
    expect(["5m", "1h"]).toContain(PROMPT_CACHE_TTL);
    expect(cacheWriteMultiplier(PROMPT_CACHE_TTL)).toBe(PROMPT_CACHE_TTL === "1h" ? 2 : 1.25);
  });
});
