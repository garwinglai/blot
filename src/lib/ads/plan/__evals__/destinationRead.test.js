/**
 * What did the read actually do, and why?
 *
 * The check goes TEXT FIRST and only pays for eyes on doubt, so the two questions worth answering
 * against a real page are (a) what verdict came back, and (b) did it escalate, and was it right
 * to. Both are invisible in the app: the verdict arrives as one sentence and the escalation
 * decision lives in a console line on whichever server instance handled the turn.
 *
 * This runs the real thing against a real URL and prints every stage: how much text the page
 * gave up (the thin-page trigger), whether it went and looked, what it found at each depth, and
 * the full error with its cause chain when something throws.
 *
 * Opt-in. One Firecrawl scrape and one cheap model call on the common path, three scrapes and a
 * vision call when it escalates:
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
    // Full, both viewports. Not what the check itself fetches first any more, but this eval is
    // here to show what IS available to it, including the half it now only buys on doubt.
    let scraped;
    try {
      scraped = await scrapeLandingPage(TARGET);
    } catch (err) {
      console.log("  SCRAPE THREW — the page never opened:");
      unwrap(err);
      return;
    }
    const chars = scraped?.markdown?.length || 0;
    console.log(`  scrape:   ${chars} chars of text`
      + `  → ${chars < 600 ? "THIN, the check will go and look" : "enough to read, no escalation from this"}`);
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
    const fatal = (check?.findings || []).filter((f) => f.severity === "critical");
    for (const f of check?.findings || []) console.log(`    - [${f.severity}] ${f.issue} → ${f.fix}`);

    // What the OWNER ends up seeing, which is not the same list. Only the fatal findings reach
    // the launch moment; the rest wait in the viewer and the Review step.
    console.log("\n  WHAT REACHES THE LAUNCH MOMENT:");
    console.log(fatal.length
      ? `    ${fatal.length} fatal finding(s) on the card and in chat`
        + `${check.findings.length > fatal.length ? `, ${check.findings.length - fatal.length} suggestion(s) held back` : ""}`
      : `    nothing fatal — the card reads as a pass`
        + `${check?.findings?.length ? `, with ${check.findings.length} suggestion(s) offered` : ""}`);

    if (failures.length) {
      console.log("\n  WHAT FAILED:");
      failures.forEach((f) => console.log(`    ${f}`));
    }
    if (check?.status === "unjudged") {
      console.log("\n  The page opened but no read produced a verdict. The messages above are the"
        + "\n  reason: the text read, and the visual one behind it if the check escalated.");
    }
  }, 180000);
});
