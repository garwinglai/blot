/**
 * What the analyzer's landing-page read actually does, without a live campaign.
 *
 * ⚠️ THIS EVAL USED TO WEIGH THE PAGE IN TOKENS, AND THAT QUESTION IS GONE. It printed the page
 * text and the screenshot tiles the analysis prompt was carrying, because the analyzer read pages
 * itself and the open question was whether the 25k text cap belonged in a prompt already judging
 * creatives, budgets and audiences. The page is now read by auditLandingPage — the same engine the
 * panel and the campaign build use — and the analysis prompt carries a finished read instead. That
 * is a couple of hundred words where it used to be tens of thousands of tokens, so there is nothing
 * left to weigh.
 *
 * What is worth looking at now is whether the analyzer's SITUATION changes the read. It is the only
 * surface that opens a page knowing money is already leaking through a specific step, and the only
 * one holding the ad whose clicks land there. So this runs the real read twice on the same URL —
 * once as the panel would (the owner asked), once as the analyzer does (diagnosing a leak, with the
 * ad's promise) — and prints both, side by side.
 *
 * The picking half still needs real Meta spend, so the ranking runs on a fixture and only prints.
 *
 * Opt-in. 2 full page reads (Firecrawl + screenshots + 2 vision calls):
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

// What a real analysis hands the walk. The numbers decide which page is opened and in what order,
// so they are the whole point of the fixture.
const FACTS = {
  ads: [
    {
      ref: "ad_1", name: "Ellie Pad — living room", spend: 240, linkUrl: PRODUCT,
      headline: "Never scrub a puddle again", body: "The washable pee pad that actually holds.",
      funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.62 },
    },
    // Same page, tracking param only. Must dedupe to zero extra reads.
    {
      ref: "ad_2", name: "Ellie Pad — hallway", spend: 180, linkUrl: `${PRODUCT}?utm_source=fb`,
      funnel_graded: { weak_stage: "purchases", weak_shortfall: 0.4 },
    },
    {
      ref: "ad_3", name: "Homepage traffic", spend: 90, linkUrl: "https://www.nomohaus.com",
      funnel_graded: { weak_stage: "landing_page_views", weak_shortfall: 0.5 },
    },
    // Leaks before the page. A page read cannot explain this, so it must never be opened.
    {
      ref: "ad_4", name: "High spender, leaks at the click", spend: 900, linkUrl: PRODUCT,
      funnel_graded: { weak_stage: "clicks", weak_shortfall: 0.9 },
    },
  ],
};

const CAMPAIGN = { selling: "the Ellie Pad", what_it_is: "A washable dog pee pad", price: "$37.00" };

function printAudit(label, audit) {
  console.log(`\n  ── ${label} ──`);
  if (audit.status !== "ok") {
    console.log(`    NOT READ: ${audit.status} — ${audit.error}`);
    return;
  }
  console.log(`    read as: ${audit.page_type}`);
  console.log(`    verdict: ${audit.verdict}`);
  console.log(`    summary: ${audit.summary}`);
  for (const f of audit.findings || []) {
    console.log(`      [${f.severity}] ${f.issue}`);
    console.log(`         fix: ${f.fix}`);
  }
  if ((audit.working || []).length) console.log(`    working: ${audit.working.join(" / ")}`);
}

describe.skipIf(!LIVE)("the analyzer's landing-page read, minus the Meta half", () => {
  it("opens the same page as the owner would, and as a leak diagnosis", async () => {
    const { pickCandidates, destinationKey } = await import("../landingPage");
    const { auditLandingPage } = await import("../auditLandingPage");
    const { PAGE_SITUATIONS } = await import("../pageAnalysisBrief");
    const { __test__ } = await import("../reason");

    // ── who the walk would even consider, and in what order ───────────────
    const ranked = pickCandidates(FACTS);
    console.log("\n  RANKED BY MONEY LOST (spend × shortfall):");
    for (const a of ranked) {
      console.log(`    $${String(Math.round(a.spend * (a.funnel_graded.weak_shortfall || 1))).padStart(3)} lost`
        + `  ${a.name}  (leaks at ${a.funnel_graded.weak_stage})`);
    }
    for (const a of FACTS.ads.filter((x) => !ranked.includes(x))) {
      console.log(`    SKIPPED  ${a.name} — leaks at ${a.funnel_graded.weak_stage}, before the page loads`);
    }
    const distinct = new Set(ranked.map((a) => destinationKey(a.linkUrl)));
    console.log(`    → ${ranked.length} leaking ad(s) across ${distinct.size} distinct page(s)`);

    // ── the same page, read two ways ──────────────────────────────────────
    // storage: null — nothing is kept, so an eval never pollutes the owner's audit history or
    // becomes a row a later reuse hands back as a real read.
    const asOwner = await auditLandingPage({ url: PRODUCT, product: CAMPAIGN, storage: null });
    const asAnalyzer = await auditLandingPage({
      url: PRODUCT,
      product: { ...CAMPAIGN, ad_promise: "Never scrub a puddle again — The washable pee pad that actually holds." },
      storage: null,
      situation: PAGE_SITUATIONS.DIAGNOSING,
      leakNote: "add to carts is the step losing people",
    });

    printAudit("as the OWNER asked (what the panel and the build get)", asOwner);
    printAudit("as the ANALYZER asks (money already leaking at add_to_carts)", asAnalyzer);

    /**
     * The open question this eval exists to answer: does naming the leaking step actually change the
     * read, or does it come back with the same list in a different order? If the two are identical
     * the DIAGNOSING situation is costing a prompt branch and buying nothing.
     */
    const issues = (a) => new Set((a.findings || []).map((f) => f.issue));
    const onlyDiagnosing = [...issues(asAnalyzer)].filter((i) => !issues(asOwner).has(i));
    const onlyOwner = [...issues(asOwner)].filter((i) => !issues(asAnalyzer).has(i));
    console.log(`\n  DID THE LEAK CHANGE THE READ?`);
    console.log(`    only when diagnosing: ${onlyDiagnosing.length ? onlyDiagnosing.join(" | ") : "(nothing)"}`);
    console.log(`    only when asked:      ${onlyOwner.length ? onlyOwner.join(" | ") : "(nothing)"}`);

    // ── and what the analysis prompt now pays for it ──────────────────────
    const block = __test__.buildLandingPageBlock([{
      readable: true, url: PRODUCT, ad_name: "Ellie Pad — living room", weak_stage: "add_to_carts",
      matched_ad: true, reused: false, audit: asAnalyzer,
    }]);
    console.log(`\n  ADDED TO THE ANALYSIS PROMPT: ~${Math.round(block.length / 4).toLocaleString()} tokens, no images.`);
    console.log(`    (it carried the page's text and up to 14 screenshot tiles per page before this)`);
  }, 600000);
});
