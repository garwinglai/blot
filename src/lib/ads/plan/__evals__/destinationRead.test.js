/**
 * WHY did the read fail?
 *
 * "Blot opened your landing page but couldn't finish reading it" (status `unjudged`) means BOTH
 * model passes threw — the vision read and the text read behind it. In the app that arrives as a
 * single apologetic sentence with the actual error buried in a console.warn on whichever server
 * instance handled the turn, which is no way to diagnose anything.
 *
 * This runs the real thing against a real URL and prints what actually came back at every stage:
 * the scrape, the tiles, each model attempt, and the full error with its cause chain.
 *
 * Opt-in (it costs two Firecrawl scrapes and up to two model calls):
 *   EVAL_LIVE=1 EVAL_PAGE_URL=https://nomohaus.com npx vitest run src/lib/ads/plan/__evals__/destinationRead.test.js
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// __evals__ → plan → ads → lib → src → root (5 up).
dotenv.config({ path: path.resolve(__dirname, "../../../../../.env.local") });

const LIVE = process.env.EVAL_LIVE === "1";
const TARGET = process.env.EVAL_PAGE_URL || "https://nomohaus.com";

// Everything an error is hiding. AI SDK wraps provider failures several layers deep, and the
// message at the top is usually the least informative part of it.
function unwrap(err, depth = 0) {
  if (!err || depth > 4) return;
  const pad = "    ".repeat(depth + 1);
  console.log(`${pad}${err.name || "Error"}: ${err.message}`);
  for (const k of ["statusCode", "responseBody", "text", "value", "finishReason", "usage"]) {
    if (err[k] != null) console.log(`${pad}  ${k}: ${JSON.stringify(err[k]).slice(0, 600)}`);
  }
  unwrap(err.cause, depth + 1);
}

describe.skipIf(!LIVE)("reading a real destination end to end", () => {
  it("reports exactly where it fell over", async () => {
    const { scrapeLandingPage } = await import("@/services/analysis/onDemand/landingPage");
    const { checkPlanDestination } = await import("../checkPlanDestination");

    console.log(`\n  TARGET: ${TARGET}\n`);

    // ── 1. the scrape ──────────────────────────────────────────────────
    let scraped;
    try {
      scraped = await scrapeLandingPage(TARGET);
    } catch (err) {
      console.log("  SCRAPE THREW — the page never opened:");
      unwrap(err);
      return;
    }
    console.log(`  scrape:   ${scraped?.markdown?.length || 0} chars of text`);
    console.log(`            phone:   ${scraped?.viewports?.mobile?.tiles?.length || 0} section(s)`
      + `${scraped?.viewports?.mobile?.tiles_truncated ? " (truncated)" : ""}`);
    console.log(`            desktop: ${scraped?.viewports?.desktop?.tiles?.length || 0} section(s)`
      + `${scraped?.viewports?.desktop?.tiles_truncated ? " (truncated)" : ""}`);
    const sizes = (scraped?.viewports?.mobile?.tiles || []).map((t) => Math.round(t.length / 1024));
    console.log(`            tile sizes (kb): ${sizes.join(", ") || "none"}`);
    if (!scraped?.markdown) console.log("  → no text: the check would stop at 'empty' before any model call");

    // ── 2. the read, with the router's failures made loud ───────────────
    const warn = console.warn;
    const failures = [];
    console.warn = (...a) => { failures.push(a.join(" ")); warn(...a); };

    const { check, notes } = await checkPlanDestination({
      planData: { product_focus: { name: "the product", landing_url: TARGET } },
      businessUrl: null,
      usesWebsiteDestination: true,
      objective: "SALES",
    });
    console.warn = warn;

    console.log(`\n  VERDICT: ${check?.status}`);
    console.log(`  findings: ${check?.findings?.length ?? 0}, notes: ${notes.length}`);
    for (const f of check?.findings || []) console.log(`    - [${f.severity}] ${f.viewport} §${f.section ?? "?"} ${f.issue} → ${f.fix}`);
    if (failures.length) {
      console.log("\n  WHAT FAILED:");
      failures.forEach((f) => console.log(`    ${f}`));
    }
    if (check?.status === "unjudged") {
      console.log("\n  Both model passes threw. The messages above are the reason — read them from"
        + "\n  the bottom up: the LAST one is the text read, which is the one that decided this.");
    }
  }, 180000);
});
