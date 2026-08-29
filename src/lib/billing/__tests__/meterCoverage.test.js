import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Structural guard against silent COGS leaks.
 *
 * Metering is OPT-IN: a router or Fal call with no meter still runs, still costs
 * us real money, and returns a perfectly normal-looking response. Nothing fails.
 * That has now caused the same class of bug more than once — most recently free
 * reel generation at roughly $2 a clip, and an unmetered LLM call inside every
 * campaign analysis.
 *
 * So the rule is: every file that spends provider money must be ACCOUNTED FOR
 * here. Either it wires a meter itself, or it names the scope that covers it. A
 * new AI call site fails this test until someone makes that decision on purpose.
 *
 * What this test can and cannot do: it proves someone DECLARED coverage, not
 * that the declaration is true (an AsyncLocalStorage scope crosses files, so no
 * static check can follow it). The runtime "UNMETERED" warnings in router.js and
 * fal/run.js are what catch a declaration that is wrong. Together: this stops
 * omissions, the warnings stop mistakes.
 */

// Calls that spend money. streamTextWithFallback is deliberately absent — the
// chat stream is metered by runBlot's debitLLM, and metering it here too would
// double-charge (see the invariant in usageContext.js).
//
// Firecrawl is here because it was the third billing provider and the one this
// test could not see: it spends per PAGE, not per token or per generation, so
// none of the LLM/Fal names below ever matched a scrape. Every landing-page read
// fetched two pages for free until we added the entries. `getFirecrawlClient` is
// the choke point — you cannot scrape without it — plus the scraping service's
// own exported wrappers, which hold their own client.
//
// Tavily is the fourth, and it went unseen the same way: it spends per SEARCH.
// All three of its call sites ran free until we metered them. `getTavilyClient`
// is the choke point, and unlike Firecrawl there is no second wrapper holding
// its own client — every search goes through the singleton.
const SPEND_CALL =
  /\b(generateTextWithFallback|generateObjectWithFallback|runFalOp|getFirecrawlClient|scrapeWithScreenshot|scrapeMultiplePages|getTavilyClient)\s*\(/;

// What counts as "this file meters itself". recordScrapeUsage / recordWebSearchUsage
// are the per-call-billed equivalents of passing a meter — they debit against the
// ambient meter scope rather than taking one as an argument.
const METERS_ITSELF = /\bmeter\b|runWithUsageMeter|recordScrapeUsage|recordWebSearchUsage/;

/**
 * Files that spend money without wiring a meter themselves, and the scope that
 * covers them. `runWithUsageMeter` at the named entry point puts a meter in
 * AsyncLocalStorage for the whole async subtree, which the router reads.
 *
 * Adding a line here is a claim you are making. Check it.
 */
const COVERED_BY_SCOPE = {
  // Chat turn — runBlot wraps every tool, strategist, and creative call it makes.
  "lib/ai/agents/strategist/adaptiveStrategist/generateChoice.js": "runBlot (via proposeCampaignPlan tool)",
  "lib/ai/agents/strategist/adaptiveStrategist/judgeChoice.js": "runBlot (via generateChoice)",
  "lib/ai/agents/strategist/llmPlanGenerator/index.js": "runBlot",
  // checkPlanDestination is no longer listed here and must not come back: it stopped reading pages
  // itself and now delegates to auditLandingPage, which takes an EXPLICIT meter. Its callers pass
  // one (proposePlanDocument, analyze_landing_page, the analyze route), so the spend is billed by
  // name rather than by whatever ambient scope happened to be open.
  "lib/ai/agents/strategist/relevanceMatcher.js": "runBlot (via computeBudgetRecommendation)",
  "lib/ai/agents/strategist/funnelEstimatorGrounded.js": "runBlot (via computeBudgetRecommendation)",
  "lib/ai/agents/blot/creativePhase/vision/describeProvidedImages.js": "runBlot",
  "lib/ai/agents/blot/creativePhase/vision/describeProvidedVideo.js": "runBlot (via describeProvidedImages)",
  "lib/ai/agents/blot/creativePhase/generation/regenerateFields.js": "runBlot (via propose_ad_regeneration tool) + redraft-part route",

  // Campaign analysis — analyzeCampaign wraps the whole pipeline.
  "lib/ai/agents/strategist/funnelEstimator.js": "runBlot + analyzeCampaign",

  // Creative generation — generateOneCreative and buildCohortCreatives each open
  // a scope, so everything they call downstream is attributed.
  "lib/ai/agents/blot/creativePhase/generation/generateSingleAd.js": "generateOneCreative + creative tools",
  "lib/ai/agents/blot/creativePhase/generation/generateReplicationConcept.js": "generateOneCreative",
  "lib/ai/agents/blot/creativePhase/generation/planCohortBriefs.js": "buildCohortCreatives",
  // ⚠️ Metered by generateCarouselCards ITSELF, not by an outer entry point: it
  // runs on the cohort build (which has a scope) AND on the regen path (which
  // does not), so only the immediate caller covers both.
  "lib/ai/agents/blot/creativePhase/generation/planCardLines.js": "generateCarouselCards",
  // Re-fetches the advertiser's own pages when the stored copy is over a week
  // old, so ad copy isn't grounded in a snapshot of a site that has since
  // changed. Firecrawl pages, not tokens — billed by recordScrapeUsage inside
  // scrapeMultiplePages, which reads the scope buildCohortCreatives opens
  // ("creative") before it calls this.
  "lib/brand/refreshStalePages.js": "buildCohortCreatives",
  // Two entry points now: the campaign build (generateOneCreative opens its own
  // scope) and the chat generate_ad tool, which runs inside runBlot's turn scope.
  "lib/ai/agents/blot/creativePhase/generation/artDirectAd.js": "generateOneCreative + runBlot (via generate_ad tool)",
  // Reads an existing ad's on-image words back so a redraw can keep them. Only
  // ever called from the ask_redraw_options chat tool, inside runBlot's turn scope.
  "lib/ai/agents/blot/creativePhase/generation/readAdImageText.js": "runBlot (ask_redraw_options + propose_ad_regeneration) + redraft-part route",

  // Canvas editor — the route opens a runWithUsageMeter scope around the call,
  // since it sits outside any chat turn.
  "lib/ai/agents/blot/imageTools/directCanvasEdit.js": "api/canvas/edit route",

  // Campaign push.
  "lib/ai/agents/strategist/generateAngleTestFraming.js": "api/plans/[id]/push route",

  // Brand import / onboarding.
  "lib/ai/agents/brand/brandAnalysis.js": "api/brand-kit/import route",
  "lib/ai/agents/brand/classifyIndustry.js": "api/brand-kit/import route",
  "lib/ai/agents/brand/imageClassification.js": "api/brand-kit/import route",
  "lib/ai/agents/brand/visualProfileAnalysis.js": "api/brand-kit/import route",
  // Covers BOTH kinds of spend here: the route wraps smartCrawlBrand in
  // runWithUsageMeter, so the router sees the meter for its LLM calls and
  // recordScrapeUsage sees it for the 1 + 3 + 3 pages Firecrawl fetches.
  "services/scraping/smartCrawl.js": "api/brand-kit/import route",
  "services/firecrawl/deriveBrandFeedstock.js": "api/brand-kit/import + derive-feedstock routes",

  // Misc single-purpose calls.
  "lib/ai/agents/titler/generateTitle.js": "api/chat/stream route",
  "lib/ads/business/researchBenchmarkBands.js": "refreshProductBands",
};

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

const spenders = walk(SRC)
  .filter((f) => !f.endsWith(join("ai", "core", "router.js")))
  // The Firecrawl client FACTORY, like router.js above: it is where the name is
  // defined, not a place that spends. Every real caller is still scanned.
  .filter((f) => !f.endsWith(join("services", "firecrawl", "client.js")))
  // Same for the Tavily client factory — defines getTavilyClient, never searches.
  .filter((f) => !f.endsWith(join("services", "tavily", "client.js")))
  .map((f) => ({ rel: relative(SRC, f).split("\\").join("/"), body: readFileSync(f, "utf8") }))
  .filter((f) => SPEND_CALL.test(f.body));

describe("every money-spending call site is accounted for", () => {
  it("finds the spend call sites at all (guards the scan itself)", () => {
    // If a refactor renames the router functions, the regex silently matches
    // nothing and this suite would "pass" while checking absolutely nothing.
    expect(spenders.length).toBeGreaterThan(10);
  });

  it("has no AI call site that neither meters itself nor declares a scope", () => {
    const unaccounted = spenders
      .filter((f) => !METERS_ITSELF.test(f.body))
      .filter((f) => !COVERED_BY_SCOPE[f.rel])
      .map((f) => f.rel);

    expect(
      unaccounted,
      "These files spend provider money with no meter and no declared covering scope. "
        + "Either pass meterFor/meterForLLM, wrap the entry point in runWithUsageMeter, "
        + "or add the file to COVERED_BY_SCOPE naming what covers it.",
    ).toEqual([]);
  });

  it("keeps the coverage list free of stale entries", () => {
    // A file that now meters itself, or no longer spends money, should come OFF
    // the list — otherwise the list slowly stops meaning anything.
    const stale = Object.keys(COVERED_BY_SCOPE).filter(
      (rel) => !spenders.some((f) => f.rel === rel),
    );
    expect(stale, "Listed as scope-covered but no longer spends money").toEqual([]);
  });

  it("names a real covering scope for each entry, not a placeholder", () => {
    for (const [file, scope] of Object.entries(COVERED_BY_SCOPE)) {
      expect(scope, file).toBeTruthy();
      expect(scope.length, file).toBeGreaterThan(4);
    }
  });
});
