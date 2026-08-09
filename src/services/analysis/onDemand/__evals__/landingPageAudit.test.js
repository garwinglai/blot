/**
 * What the analyzer's landing-page audit actually does, without a live campaign.
 *
 * The audit has two halves. PICKING which ad is leaking needs real Meta spend and funnel data,
 * so it can't run without a campaign that has spent money. READING the pages it picked is plain
 * code over a plain object, and that half is where all the recent change is: the 25k text cap,
 * the shared 400-word brief, the worst-bleeder-gets-both-viewports rule and the 3-page ceiling.
 *
 * So this hands `resolveLandingPages` the facts a real analysis would have produced and lets the
 * reading half run for real against real URLs. accessToken is null on purpose: it is only used to
 * chase a missing linkUrl, and every candidate here carries one.
 *
 * It also prints what the audit WEIGHS, which is invisible everywhere else and is the open
 * question after raising MAX_MARKDOWN_CHARS from 8k to 25k: three pages of text at the new cap is
 * a much bigger prompt than three at the old one.
 *
 * Opt-in. Up to 3 Firecrawl scrapes, no model calls:
 *   EVAL_LIVE=1 npx vitest run src/services/analysis/onDemand/__evals__/landingPageAudit.test.js
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// __evals__ → onDemand → analysis → services → src → root (5 up).
dotenv.config({ path: path.resolve(__dirname, "../../../../../.env.local") });

const LIVE = process.env.EVAL_LIVE === "1";

const PRODUCT = "https://www.nomohaus.com/products/the-ellie-pad-reusable-washable-dog-pee-pad";

// What a real analysis hands the audit. The numbers decide the ORDER pages are read in and which
// one gets the expensive full-page capture, so they are the whole point of the fixture.
const FACTS = {
  ads: [
    {
      ref: "ad_1", name: "Ellie Pad — living room", spend: 240, linkUrl: PRODUCT,
      funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.62 },
    },
    // Same page, tracking param only. Should dedupe to zero extra scrapes.
    {
      ref: "ad_2", name: "Ellie Pad — hallway", spend: 180, linkUrl: `${PRODUCT}?utm_source=fb`,
      funnel_graded: { weak_stage: "purchases", weak_shortfall: 0.4 },
    },
    // A second real page: lower money lost, so it must come after the product page and get the
    // cheap first-screen capture rather than the full-page one.
    {
      ref: "ad_3", name: "Homepage traffic", spend: 90, linkUrl: "https://www.nomohaus.com",
      funnel_graded: { weak_stage: "landing_page_views", weak_shortfall: 0.5 },
    },
    // Leaks before the page. A page read cannot explain this, so it must never be scraped.
    {
      ref: "ad_4", name: "High spender, leaks at the click", spend: 900, linkUrl: PRODUCT,
      funnel_graded: { weak_stage: "clicks", weak_shortfall: 0.9 },
    },
  ],
};

// Rough, and labelled rough. Text is ~4 chars/token; Anthropic bills an image at about
// (w × h) / 750, and these tiles are 640 × 1344.
const TOK_PER_TILE = Math.round((640 * 1344) / 750);
const estimate = (chars, tiles) => Math.round(chars / 4) + tiles * TOK_PER_TILE;

describe.skipIf(!LIVE)("the analyzer's landing-page audit, minus the Meta half", () => {
  it("reads the pages a real leak would have pointed it at", async () => {
    const { resolveLandingPages, pickCandidates } = await import("../landingPage");
    const { buildPageAnalysisBrief, PAGE_SITUATIONS } = await import("../pageAnalysisBrief");

    // ── who the audit would even consider, and in what order ──────────────
    const ranked = pickCandidates(FACTS);
    console.log("\n  RANKED BY MONEY LOST (spend × shortfall):");
    for (const a of ranked) {
      console.log(`    $${String(Math.round(a.spend * (a.funnel_graded.weak_shortfall || 1))).padStart(3)} lost`
        + `  ${a.name}  (leaks at ${a.funnel_graded.weak_stage})`);
    }
    const dropped = FACTS.ads.filter((a) => !ranked.includes(a));
    for (const a of dropped) {
      console.log(`    SKIPPED  ${a.name} — leaks at ${a.funnel_graded.weak_stage}, before the page loads`);
    }

    // ── the read itself ───────────────────────────────────────────────────
    const pages = await resolveLandingPages(null, FACTS);
    console.log(`\n  READ ${pages.length} destination(s):`);

    let totalChars = 0;
    let totalTiles = 0;
    for (const p of pages) {
      if (!p.scrapeable) {
        console.log(`    ${p.url || "(no url)"} — NOT READ (${p.skipped_reason})`);
        continue;
      }
      const chars = p.markdown?.length || 0;
      const shots = Object.entries(p.viewports || {}).filter(([, v]) => v?.tiles?.length);
      const tiles = shots.reduce((n, [, v]) => n + v.tiles.length, 0);
      totalChars += chars;
      totalTiles += tiles;
      console.log(`    ${p.url}`);
      console.log(`      text:  ${chars} chars${p.markdown_truncated ? " (TRUNCATED at the 25k cap)" : ""}`);
      console.log(`      shots: ${shots.map(([k, v]) => `${v.tiles.length} ${k}`).join(" + ") || "none"}`
        + `  → ${shots.length === 2 ? "FULL page, both devices (worst bleeder)" : "first screen only (secondary page)"}`);
      console.log(`      weighs ~${estimate(chars, tiles).toLocaleString()} tokens`);
    }

    // ── what it costs the analysis prompt ─────────────────────────────────
    // The number that decides whether the 25k cap should stay at 25k for every page or only for
    // the one the money is actually leaking through.
    console.log(`\n  TOTAL ADDED TO THE ANALYSIS PROMPT: ~${estimate(totalChars, totalTiles).toLocaleString()} tokens`);
    console.log(`    (${totalChars.toLocaleString()} chars of text + ${totalTiles} image tile(s))`);
    console.log(`    at the OLD 8k text cap this would have been`
      + ` ~${estimate(Math.min(totalChars, 8000 * pages.length), totalTiles).toLocaleString()}`);

    // ── and the standard they're all read against ──────────────────────────
    const brief = buildPageAnalysisBrief({
      situation: PAGE_SITUATIONS.DIAGNOSING,
      campaign: { selling: "the Ellie Pad", price: "$37.00", objective: "SALES" },
      viewports: ["mobile", "desktop"],
    });
    console.log(`\n  BRIEF: ${brief.split(/\s+/).length} words, shared with the other three surfaces`);
  }, 300000);
});
