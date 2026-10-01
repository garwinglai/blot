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
//
// ⚠️ `scrapePage` IS THE REAL WRAPPER NOW AND `scrapeWithScreenshot` IS A THIN
// ALIAS OVER IT. The alias stays listed because smartCrawl still calls it by that
// name, but a caller that asks for fewer formats calls scrapePage directly — and
// while that name was missing here, readBusinessIdentity's Firecrawl page was
// invisible to this guard. Same failure the Firecrawl entries above were added
// for, one rename later.
const SPEND_CALL =
  /\b(generateTextWithFallback|generateObjectWithFallback|runFalOp|getFirecrawlClient|scrapePage|scrapeWithScreenshot|scrapeMultiplePages|getTavilyClient)\s*\(/;

// What counts as "this file meters itself". recordScrapeUsage / recordWebSearchUsage
// are the per-call-billed equivalents of passing a meter — they debit against the
// ambient meter scope rather than taking one as an argument.
//
// ⚠️ `meter` HAS TO BE MATCHED AS CODE, NOT AS A WORD, or a comment satisfies the
// guard. A bare /\bmeter\b/ passed any file that so much as MENTIONED metering —
// found live when services/brand/analyzeBrandFromUrl.js sailed through this test
// on the strength of a comment saying it deliberately has no meter. The forms
// below are the ways a meter actually appears in code: passed as a property
// (`meter:`), as an argument (`meter,` / `meter)`), assigned, or built by one of
// the named helpers.
// `}` is in the character class for the shorthand forms, which are the common
// ones: `function f({ imageUrl, meter })` and `runFalOp({ ...input, meter })`.
const METERS_ITSELF =
  /\bmeter\s*[:,)}]|\bmeter\s*=[^=]|meterFor\b|runWithUsageMeter|recordScrapeUsage|recordWebSearchUsage/;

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
  // one (proposePlanDocument and the analyze route), so the spend is billed by
  // name rather than by whatever ambient scope happened to be open.
  "lib/ai/agents/strategist/relevanceMatcher.js": "runBlot (via computeBudgetRecommendation)",
  "lib/ai/agents/strategist/funnelEstimatorGrounded.js": "runBlot (via computeBudgetRecommendation)",
  "lib/ai/agents/blot/creativePhase/vision/describeProvidedImages.js": "runBlot",
  "lib/ai/agents/blot/creativePhase/vision/describeProvidedVideo.js": "runBlot (via describeProvidedImages)",
  "lib/ai/agents/blot/creativePhase/generation/regenerateFields.js": "runBlot (via propose_ad_regeneration tool) + redraft-part route",

  /**
   * Angle tagging has exactly one caller, competitorResearch, and inherits that
   * caller's two worlds: on /start there is no account and the flag is passed
   * through as unmetered:true; from the Research panel the whole run sits inside
   * runWithUsageMeter in services/research/runResearch.js, so this call is billed
   * with the other four. The `unmetered` it forwards is the SAME flag, which is
   * what keeps the two from drifting apart.
   */
  "services/research/tagAdAngles.js":
    "researchCompetitors — runWithUsageMeter in runResearch.js for the panel; "
    + "unmetered pre-signup, capped by the same per-IP lead limits as its caller",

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

  // The welcome tutorial's first action: read the owner's own site for up to
  // ten products. Firecrawl pages, not tokens — billed by recordScrapeUsage
  // inside scrapePage and scrapeMultiplePages, which read the scope the route
  // opens. One caller, and the page count is hard-capped at thirteen in the
  // service itself, so the scope covers a bounded spend.
  "services/products/scrapeSiteProducts.js": "api/tutorial/scrape-products route",

  // The same tutorial action down the software road, where there is no catalogue
  // to crawl. Bounded far harder than its sibling: at most two Firecrawl pages and
  // two vision calls, both inside the scope that same route opens. The second page
  // is spent only when the homepage showed no interface at all.
  "services/products/scrapeSoftwareProduct.js": "api/tutorial/scrape-products route",

  // Campaign push.
  "lib/ai/agents/strategist/generateAngleTestFraming.js": "api/plans/[id]/push route",

  // Brand import / onboarding.
  //
  // ⚠️ FOUR OF THESE HAVE A SECOND CALLER THAT IS DELIBERATELY UNMETERED.
  // services/brand/analyzeBrandFromUrl.js runs the same reads for a visitor at
  // /start who has no account yet, so there is nothing to debit — the caps are
  // the ONBOARDING_ANALYSES daily counter, the per-IP lead limit, and the 7-day
  // same-domain reuse check in leadStore. Named on each line rather than in one
  // note, because these entries are read one at a time.
  //
  // imageClassification is the exception and stays single-caller: the pre-signup
  // path skips image work entirely.
  "lib/ai/agents/brand/brandAnalysis.js":
    "api/brand-kit/import route (+ api/onboarding/analyze, unmetered by design)",
  "lib/ai/agents/brand/classifyIndustry.js":
    "api/brand-kit/import route (+ api/onboarding/analyze, unmetered by design)",
  "lib/ai/agents/brand/imageClassification.js": "api/brand-kit/import route",
  "lib/ai/agents/brand/visualProfileAnalysis.js":
    "api/brand-kit/import route (+ api/onboarding/analyze, unmetered by design)",
  // Covers BOTH kinds of spend here: the route wraps smartCrawlBrand in
  // runWithUsageMeter, so the router sees the meter for its LLM calls and
  // recordScrapeUsage sees it for the 1 + 3 + 3 pages Firecrawl fetches.
  //
  // ⚠️ IT HAS A SECOND CALLER NOW AND THAT ONE IS DELIBERATELY UNMETERED.
  // services/brand/analyzeBrandFromUrl.js runs the same crawl for a visitor who
  // has no account yet, so there is nothing to debit — see UNMETERED_BY_DESIGN
  // below for what caps it instead. Naming it here so this entry does not read
  // as "every crawl in the app is billed to somebody", which is no longer true.
  "services/scraping/smartCrawl.js":
    "api/brand-kit/import route (+ api/onboarding/analyze, unmetered by design)",
  "services/firecrawl/deriveBrandFeedstock.js":
    "api/brand-kit/import + derive-feedstock routes (+ api/onboarding/analyze, unmetered by design)",

  // Misc single-purpose calls.
  "lib/ai/agents/titler/generateTitle.js": "api/chat/stream route",
  "lib/ads/business/researchBenchmarkBands.js": "refreshProductBands",
};

/**
 * Files that spend money with NO USER TO BILL, on purpose.
 *
 * ⚠️ THIS IS A DIFFERENT CLAIM FROM COVERED_BY_SCOPE, WHICH IS WHY IT IS A
 * DIFFERENT LIST. "Covered" means somebody pays and an outer scope attributes
 * it. These mean NOBODY pays: the spend is ours, it happens before the visitor
 * has an account, and it is acquisition cost rather than cost of goods.
 *
 * ⚠️ "NOBODY PAYS" NO LONGER MEANS "NOBODY COUNTS", AND THAT CHANGED ON
 * 2026-08-31. Every entry here now runs inside a PUBLIC meter scope
 * (runWithUsageMeter with `publicSource` and no userId) opened at its route, so
 * the cost lands in `public_spend` and shows up on /admin/cogs. It still debits
 * nobody — there is nobody to debit — but the money is visible.
 *
 * The distinction this list was drawn on was who PAYS. Read as "this spend is
 * unmeasured" it was true for a long time and is now wrong: the whole ledger
 * held 27 comp rows worth $0.26 while these paths ran a 7-page crawl for every
 * visitor. With a no-card trial in front of signup, that gap was the first half
 * of every acquisition cost.
 *
 * ⚠️ EVERY LINE HERE IS AN UNBOUNDED PUBLIC SPEND UNLESS SOMETHING ELSE BOUNDS
 * IT, so each one names its cap as well as its reason. A credit balance is what
 * limits every other call site in this file; these have rate limits instead, and
 * an entry added without one is a bill waiting to happen.
 */
const UNMETERED_BY_DESIGN = {
  // The deep read of a business's site into business_facts. Ours to pay, like the onboarding
  // scrape it finishes: it runs once at signup and on a re-import, one at a time per business
  // (readIsLive), and a caller with a meter passes it.
  "services/brand/readBusinessFacts.js":
    "Capped at one read at a time per business (readIsLive), run at signup and after a website re-import, at most 4 new pages.",
  // The three free tools. Each passes `unmetered: true` explicitly, so the intent
  // is not in doubt — they run for strangers with no account, and the caps are
  // the ones their own rate limiter documents.
  "services/tools/critiqueAdCreative.js":
    "Free tool, no account exists. Gated on email verification, plus the DAILY_RUN_CEILING "
    + "daily cap and the per-IP cap, both counted in Postgres by freeToolStore.",
  "services/tools/diagnoseCampaign.js":
    "Free tool, no account exists. Gated on email verification, plus the DAILY_RUN_CEILING "
    + "daily cap and the per-IP cap, both counted in Postgres by freeToolStore.",
  "services/tools/parseMetaCsv.js":
    "Free tool, no account exists. Gated on email verification, plus the DAILY_RUN_CEILING "
    + "daily cap and the per-IP cap, both counted in Postgres by freeToolStore.",

  // Was api/onboarding/identify/route.js until the read was extracted here to be
  // shared with the free tools. One Firecrawl page + one fast-tier caption.
  // Competitor research on the pre-signup panel. One ScrapeCreators search plus
  // one fast-tier pick, both for a stranger with no account.
  "services/onboarding/competitorResearch.js":
    "TWO CALLERS, AND ONLY THE PRE-SIGNUP ONE IS UNMETERED. On /start no user exists, so "
    + "there is nothing to debit; it is capped by the per-IP limit on lead creation "
    + "(3/hour, 10/day) in api/onboarding/lead and the ONBOARDING_ANALYSES daily counter, "
    + "the same two bounds as the brand read it runs beside. The signed-in Research panel "
    + "calls the SAME function with unmetered:false, inside the runWithUsageMeter scope in "
    + "services/research/runResearch.js, so those four model calls are billed normally. "
    + "The `unmetered: true` this scan matches on is now conditional — if that flag ever "
    + "becomes unconditional again, the panel's runs go free and nothing here would notice.",

  "services/brand/readBusinessIdentity.js":
    "No user exists on either caller. Pre-signup onboarding is capped by the per-IP "
    + "limit on lead creation (3/hour, 10/day) in api/onboarding/lead; the free tools "
    + "are gated on email verification plus the DAILY_RUN_CEILING daily cap and the per-IP "
    + "cap, both counted in Postgres by freeToolStore.",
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
      .filter((f) => !UNMETERED_BY_DESIGN[f.rel])
      .map((f) => f.rel);

    expect(
      unaccounted,
      "These files spend provider money with no meter and no declared covering scope. "
        + "Either pass meterFor/meterForLLM, wrap the entry point in runWithUsageMeter, "
        + "add the file to COVERED_BY_SCOPE naming what covers it, or — if there is "
        + "genuinely no account to bill — to UNMETERED_BY_DESIGN naming what caps it.",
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

  it("keeps the unmetered list free of stale entries", () => {
    // Same rule, and it matters more here: a file that stopped spending but is
    // still listed as deliberately-free is a standing invitation to add a new
    // unmetered call to it without anyone noticing.
    const stale = Object.keys(UNMETERED_BY_DESIGN).filter(
      (rel) => !spenders.some((f) => f.rel === rel),
    );
    expect(stale, "Listed as unmetered-by-design but no longer spends money").toEqual([]);
  });

  it("names a cap for every unmetered-by-design entry", () => {
    // These are the only money-spending paths in the app with no credit balance
    // in front of them. The reason string has to say what stops them running
    // away, because nothing else does.
    for (const [file, reason] of Object.entries(UNMETERED_BY_DESIGN)) {
      expect(reason, file).toMatch(/cap|limit|reuse|counter/i);
    }
  });

  it("names a real covering scope for each entry, not a placeholder", () => {
    for (const [file, scope] of Object.entries(COVERED_BY_SCOPE)) {
      expect(scope, file).toBeTruthy();
      expect(scope.length, file).toBeGreaterThan(4);
    }
  });
});
