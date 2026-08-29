/**
 * What did the read actually do, and why?
 *
 * The build-time check no longer has a reader of its own: it runs the SAME analysis the Landing
 * Page panel runs (auditLandingPage, via pageAuditStore), reuses one from the last week when there
 * is one, and stores the result as a row the owner opens from the chat pill. So the two questions
 * worth answering against a real page changed too — (a) what verdict came back and what reached
 * the launch moment, and (b) how much of the read did NOT reach it, because that half is the
 * reason the pill exists.
 *
 * Both are invisible in the app: the verdict arrives as one sentence in Blot's reply, and the
 * slicing decision lives in a console line on whichever server instance handled the turn.
 *
 * ⚠️ NO SESSION IS PASSED HERE, SO NOTHING IS STORED AND NOTHING IS REUSED. Every run pays for a
 * full read — two screenshot scrapes, a speed measurement and a vision call — which is what makes
 * this an eval rather than something to leave running. In the product the second build against the
 * same page costs nothing at all.
 *
 * Opt-in:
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
  it("reports exactly what reached the owner and what did not", async () => {
    const { scrapeLandingPage } = await import("@/services/analysis/onDemand/landingPage");
    const { checkPlanDestination } = await import("../checkPlanDestination");

    console.log(`\n  TARGET: ${TARGET}\n`);

    // ── 1. the scrape ──────────────────────────────────────────────────
    // Shown on its own first so a failure here is distinguishable from a failure in the read. The
    // check fetches the same thing, both viewports, on every fresh analysis.
    let scraped;
    try {
      scraped = await scrapeLandingPage(TARGET);
    } catch (err) {
      console.log("  SCRAPE THREW — the page never opened:");
      unwrap(err);
      return;
    }
    const chars = scraped?.markdown?.length || 0;
    console.log(`  scrape:   ${chars} chars of text`);
    console.log(`            phone:   ${scraped?.viewports?.mobile?.tiles?.length || 0} section(s)`
      + `${scraped?.viewports?.mobile?.tiles_truncated ? " (truncated)" : ""}`);
    console.log(`            desktop: ${scraped?.viewports?.desktop?.tiles?.length || 0} section(s)`
      + `${scraped?.viewports?.desktop?.tiles_truncated ? " (truncated)" : ""}`);
    const sizes = (scraped?.viewports?.mobile?.tiles || []).map((t) => Math.round(t.length / 1024));
    console.log(`            tile sizes (kb): ${sizes.join(", ") || "none"}`);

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
    console.log(`  the read found ${check?.total_findings ?? 0}; ${check?.findings?.length ?? 0} of them reached the plan`);
    console.log(`  stored as: ${check?.audit_id || "NOTHING — no session was passed, so no pill would show"}`
      + `${check?.reused ? "  (REUSED, not re-read)" : ""}`);
    for (const f of check?.findings || []) console.log(`    - [${f.severity}] ${f.issue} → ${f.fix}`);

    // What the OWNER ends up hearing, which is not the same list. The fatal findings and a count
    // reach the launch moment; the rest of the read waits behind the "View Page Analysis" pill.
    const fatal = (check?.findings || []).filter((f) => f.severity === "critical");
    const held = (check?.total_findings ?? 0) - (check?.findings?.length ?? 0);
    console.log("\n  WHAT REACHES THE LAUNCH MOMENT:");
    console.log(fatal.length
      ? `    ${fatal.length} fatal finding(s) in Blot's reply`
      : "    nothing fatal — the reply reads as a pass");
    console.log(held > 0
      ? `    ${held} more finding(s) are in the analysis only, behind the pill`
      : "    the analysis holds nothing the reply did not carry");

    console.log("\n  NOTES ON THE BRIEF:");
    notes.forEach((n) => console.log(`    [${n.severity}] ${n.title}`));

    if (failures.length) {
      console.log("\n  WHAT FAILED:");
      failures.forEach((f) => console.log(`    ${f}`));
    }
    if (check?.status === "unjudged") {
      console.log("\n  The page opened but the analysis produced no verdict. The messages above are"
        + "\n  the reason — the read threw, or came back with a status the plan can't use.");
    }
  }, 300000);
});
