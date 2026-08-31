/**
 * Read one Meta campaign from numbers the owner supplied, and say what to do.
 *
 * ⚠️ THE MATH IS gatherFacts' AND campaignMath's. THE MODEL ONLY SYNTHESISES.
 * gatherFacts is pure and takes no I/O, which is exactly why it can be reused
 * here on typed numbers instead of a live Meta fetch: it owns the funnel, the
 * leak localization against benchmarks and the significance
 * floors. campaignMath owns everything that needs the campaign's SHAPE, which on
 * a real account comes from the API and here comes from the form. The LLM gets
 * both and writes the read.
 *
 * ⚠️ THIS DOES NOT CALL reason(), AND THAT IS A DECISION RATHER THAN AN OVERSIGHT.
 * reason() is the analyzer's prompt and it expects a campaign plan, a continuity
 * ledger, prior analyses, creative images and a product record — a whole history
 * of a campaign Blot built and has been watching. A stranger's first submission
 * has none of that, and feeding it stubs produces a read full of hedges about
 * missing context instead of a read about their campaign. Same facts, a prompt
 * written for this situation.
 *
 * ⚠️ WHAT IS DELIBERATELY NOT HERE: no per-ad-set or per-ad breakdown, because a
 * summary export does not carry one, and no funnelEstimator projection, because
 * that needs a product and an intent this tool never sees. The read says what it
 * cannot see rather than guessing at it.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { createAdminClient } from "@/services/database/admin";
import { gatherFacts } from "@/services/analysis/onDemand/gatherFacts";
import { leanFactsForPrompt } from "@/services/analysis/onDemand/reason";
import { META_BEST_PRACTICES } from "@/services/analysis/onDemand/metaBestPractices";
import { identityPromptBlock } from "@/services/brand/readBusinessIdentity";
import { validateCampaignInput } from "@/lib/tools/campaignFields";
import { campaignShapeFacts, readiness, RESULT_FIELD } from "@/lib/tools/campaignMath";
import { parseMetaCsv } from "./parseMetaCsv";

/** Our objective keys in Meta's own vocabulary, which is what resolveObjectiveProfile matches on. */
const META_OBJECTIVE = {
  sales: "OUTCOME_SALES",
  leads: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  engagement: "OUTCOME_ENGAGEMENT",
  awareness: "OUTCOME_AWARENESS",
  app: "OUTCOME_APP_PROMOTION",
};

/** Same schema discipline as the other two tools: see resultShape.js and auditLandingPage's header. */
const CampaignSchema = z.object({
  findings: z.array(
    z.object({
      issue: z
        .string()
        .describe("What is going wrong and what it is costing, in ONE sentence under 160 characters, citing the actual numbers from the fact sheet. Renders verbatim: plain punctuation, no em dashes, no semicolons."),
      fix: z
        .string()
        .describe("The specific change, in one or two sentences, with the number attached. Not 'increase the budget' but 'take the daily budget to $215, which is what 50 purchases a week costs at your $30 cost per purchase'."),
      action: z
        .string()
        .describe("The change as a short instruction the owner scans in a list, UNDER 60 CHARACTERS, starting with a verb, no full stop. 'Raise the daily budget to $215'."),
      severity: z
        .enum(["critical", "important", "minor"])
        .describe("critical: this cannot work as built, or is spending on something that clearly is not converting. important: real money is being left behind. minor: worth doing when convenient."),
    }),
  ).describe("Ranked worst first. Between 2 and 6. Fewer and sharper beats more and vaguer."),
  working: z
    .array(z.string())
    .describe("What this campaign is already getting right, one short sentence each, up to 4, citing a number. Empty array if there is genuinely nothing rather than inventing praise."),
  summary: z
    .string()
    .describe("Three or four sentences: what this campaign is doing, how efficiently it is doing it against the benchmarks, and the one thing that most needs to change. Lead with the finding that matters most, not with what you were not told. Plain punctuation, no em dashes, no semicolons."),
  verdict: z
    .enum(["ready", "fix_first", "not_ready"])
    .describe("ready: it is performing well against the benchmarks, leave it alone. fix_first: it works but is leaving real money behind. not_ready: it is structurally broken, or delivering so badly that it cannot be earning its spend."),
});

const SYSTEM = [
  "You are a senior media buyer reading one Meta campaign for the owner who is paying for it. They already run their own ads and know what CTR, CPA and the learning phase are. Never explain the basics at them.",
  "",
  "EVERY NUMBER YOU NEED IS IN THE FACT SHEET AND IT HAS ALREADY BEEN CALCULATED. Do not recompute a rate or a cost per result. Read them and say what they mean.",
  "",
  "The method, in order:",
  "1. IS IT EVEN READABLE YET. Check the significance notes. Below the floors the honest answer is 'give it more time', and you say what it is waiting for and roughly when it will be enough. Never call for killing or scaling something that has not had a chance.",
  "2. THE LEARNING PHASE. Compare the events per week against the bar. An entity below it is stabilizing, not failing, and its numbers run 20 to 50 percent high. This is usually the most useful thing you can tell a campaign under three weeks old.",
  "3. WHERE THE FUNNEL LEAKS. The fact sheet localizes it. Say which step, and what it is costing at the current spend.",
  "4. EFFICIENCY. Cost per result, cost per click, CPM and click through rate against the benchmarks you were given. Say whether each is good, and for whom.",
  "5. STRUCTURE. Ad sets, ads per ad set, where the budget sits, and frequency.",
  "",
  /**
   * ⚠️ THE OWNER WAS NOT ASKED FOR A MARGIN, SO DO NOT OPEN ON ITS ABSENCE. The
   * form deliberately does not collect unit price, margin or close rate, which
   * means break-even is genuinely unknowable here — and a report that leads with
   * "I cannot tell you if this is making money" spends its first and most
   * important paragraph on a gap the reader did not choose and cannot fill.
   * One sentence, once, near the end, and only where it actually changes what
   * they should do.
   */
  "WHAT YOU WERE NOT TOLD, AND HOW TO HANDLE IT: you do not have their unit price, gross margin or close rate, so you cannot compute a break-even and you must never guess one. Do not open with this, do not repeat it, and do not frame the whole read around it. Judge efficiency against benchmarks and against their own funnel instead. If and only if the right call genuinely depends on it, say so once, in one sentence, at the point it matters: 'whether $31 a purchase is good depends on your margin, and that is the number to check this against'.",
  "",
  "How to be worth reading:",
  "- Attach a number to every claim. 'Your CTR is low' is worthless; 'your 0.6 percent click rate against a 1.4 percent benchmark is costing about $40 a day in wasted impressions' is the job.",
  "- Say what you CANNOT see. This is one campaign's totals, with no per ad set or per ad breakdown and no view of the creative. Naming that is more credible than working around it.",
  "- Disagree with the owner's framing when the numbers say otherwise.",
  "- If the right answer is 'change nothing', say that. It is a real answer and most tools are incapable of it.",
  "",
  "How to write:",
  "- Plain words, no jargon they would have to look up, no em dashes, no semicolons.",
  "- Dollar context on every metric.",
  "- Never invent a score, a grade or a number out of ten.",
].join("\n");

/**
 * The `fresh` shape gatherFacts reads, assembled from typed numbers.
 *
 * ⚠️ TOTALS ONLY, AND THE SHEET HAS TO KNOW THAT. A summary export has no daily
 * series and no per-entity split, so there is no trend to compute and nothing to
 * compare between ad sets. Those are left absent rather than filled with
 * plausible-looking values: a fabricated daily curve would produce a confident
 * paragraph about a trend that was invented here.
 */
function buildFresh(objective, m) {
  const results = m[RESULT_FIELD[objective]] ?? 0;
  const spendCents = Math.round((m.spend || 0) * 100);

  const snapshot = {
    dateStart: null,
    dateStop: null,
    spend: spendCents,
    impressions: m.impressions || 0,
    reach: m.reach || (m.frequency ? Math.round((m.impressions || 0) / m.frequency) : 0),
    clicks: m.link_clicks || 0,
    linkClicks: m.link_clicks || 0,
    conversions: results,
    conversionValue: m.revenue || 0,
    roas: m.spend > 0 && m.revenue ? Math.round((m.revenue / m.spend) * 100) / 100 : null,
    ctr: m.impressions > 0 ? Math.round(((m.link_clicks || 0) / m.impressions) * 10000) / 100 : 0,
    cpc: m.link_clicks > 0 ? Math.round((m.spend / m.link_clicks) * 100) / 100 : 0,
    cpm: m.impressions > 0 ? Math.round((m.spend / m.impressions) * 100000) : 0,
    frequency: m.frequency || null,
    /**
     * ⚠️ NULL MEANS "NOBODY TOLD US", ZERO MEANS "MEASURED NONE", AND WRITING THE
     * SECOND WHEN YOU MEAN THE FIRST INVENTS A CRISIS. This shipped as
     * `m.landing_page_views || 0`, so a leads export with no page-view column
     * arrived as a measured zero. gatherFacts then did exactly what it should
     * with a real zero: 86 link clicks, 0 page views, `page_arrival: { lost: 86,
     * lost_pct: 100 }`. The model opened a live report with "the pixel is not
     * recording any page views, so every dollar after the click is untracked" —
     * about an account we have never been connected to, on a campaign whose
     * tracking was fine. It cost the owner the top finding and a false alarm.
     *
     * ⚠️ pageArrivalLoss ALREADY GUARDS THIS and the guard was being defeated
     * from here. It reads `funnel.landing_page_views ?? null` and returns null
     * for absent, with a comment saying a missing page-view event "is unknown,
     * not zero. Saying 'everyone bounced' there would be a lie." The `|| 0`
     * turned the unknown into the lie before it ever got there.
     *
     * The intermediate ecom steps are the same story: the form has never asked
     * for add to carts or checkouts, so they are unknown on every submission.
     * funnelStages drops an empty intermediate when a later stage has volume, so
     * null and 0 render identically there — this only changes what the checks
     * that read the raw counts are allowed to conclude.
     */
    funnel: {
      landing_page_views: m.landing_page_views ?? null,
      add_to_carts: null,
      initiate_checkouts: null,
      purchases: objective === "sales" ? results : 0,
      leads: objective === "leads" ? results : 0,
    },
  };

  return {
    lifetime: snapshot,
    current: snapshot,
    window: "maximum",
    campaignDetail: {
      effectiveStatus: "ACTIVE",
      objective: META_OBJECTIVE[objective] || null,
      dailyBudget: m.budget_level === "cbo" ? Math.round((m.daily_budget || 0) * 100) : 0,
      lifetimeBudget: 0,
      lifetimeSpend: spendCents,
      bidStrategy: null,
      optimization: null,
      startTime: null,
      endTime: null,
      hasIssues: false,
      issuesInfo: [],
      activityRatio: { campaignAgeDays: m.days_running || null, estimatedDaysActive: m.days_running || null, pct: 100 },
    },
    accountStatus: null,
    // ⚠️ EMPTY, NOT INVENTED. We know HOW MANY ad sets there are and nothing about
    // any of them. N placeholder entities with no metrics would be graded as N
    // failing ad sets.
    adSetSummaries: [],
    adSummaries: [],
    dailyTrend: { daily: [], daysWithSpend: m.days_running || 0, periodDays: m.days_running || 0 },
    breakdowns: [],
  };
}

/**
 * The business context gatherFacts is given, which is now only the objective.
 *
 * ⚠️ IT USED TO CARRY PRICE, MARGIN AND CLOSE RATE, AND THE FORM NO LONGER ASKS
 * FOR THEM. Without those, gatherFacts' economics layer has nothing to compute a
 * break-even or a profit verdict from and correctly reports none — every one of
 * its guards was written for exactly this case. The objective still matters and
 * still has to be here: it decides the funnel, the benchmarks, and what even
 * counts as a result, and getting it wrong does not degrade the diagnosis, it
 * inverts it.
 *
 * Putting the economics fields back in campaignFields is the only change needed
 * to restore the profit read; this function is where they would land.
 */
function buildBusinessContext(objective) {
  return { plan_objective: META_OBJECTIVE[objective] || null };
}

function fail(reason) {
  return { status: "unreadable", verdict: null, summary: null, working: [], findings: [], error: reason };
}

async function loadCsvMetrics(uploadPath) {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("free-tool-uploads").download(uploadPath);
  if (error || !data) throw new Error(error?.message || "upload missing");
  return parseMetaCsv(await data.text());
}

export async function diagnoseCampaign({ input, identity, uploadPath, onProgress = () => {}, abortSignal }) {
  const objective = input?.objective;
  if (!objective) return fail("I don't know what this campaign was optimizing for.");

  // ── Numbers in, from whichever route they came. ──
  let supplied = { ...(input.metrics || {}) };
  let csvNote = null;

  if (input.source === "csv" && uploadPath) {
    onProgress({ step: "parse", status: "Reading your export" });
    let parsed;
    try {
      parsed = await loadCsvMetrics(uploadPath);
    } catch (err) {
      console.error("[diagnoseCampaign] csv download failed:", err.message);
      return fail("I couldn't open that CSV. Try uploading it again.");
    }
    if (!parsed.ok) return fail(parsed.reason);

    // ⚠️ THE TYPED VALUES WIN OVER THE PARSED ONES. Anything still in the form
    // after a CSV upload is something the export did not carry and the owner
    // filled in by hand, so it is the more specific answer.
    supplied = { ...parsed.metrics, ...supplied };
    csvNote = `Read from a Meta export: ${parsed.rows} row${parsed.rows === 1 ? "" : "s"} totalled up.`;
    onProgress({ step: "parse", status: `Read ${parsed.rows} rows`, done: true });
  }

  const validated = validateCampaignInput(objective, supplied);
  if (validated.error) return fail(validated.error);
  const values = validated.values;

  // ── The deterministic layer. ──
  onProgress({ step: "analysis", status: "Working through your numbers" });

  const shape = campaignShapeFacts(objective, values, values);
  const significance = readiness(objective, values);

  let factSheet = null;
  try {
    factSheet = gatherFacts(buildFresh(objective, values), buildBusinessContext(objective));
    /**
     * ⚠️ THE DORMANCY HEURISTIC NEEDS A SIGNAL A FORM CANNOT CARRY, so its answer
     * is overridden here rather than believed. gatherFacts decides a campaign is
     * dormant when the last 7 days and today both show no impressions — which is
     * correct against a live Meta fetch and always true of a submission that only
     * has lifetime totals. Left alone it turns every read into a past-tense
     * retrospective about a campaign that is running right now. The owner told us
     * it is live by filling in a form about it; that is the better source.
     */
    if (factSheet && factSheet.status !== "no_data") {
      factSheet.campaign_state = "live";
      factSheet.recency = null;
    }
  } catch (err) {
    // The fact sheet is a large upgrade, not a prerequisite. campaignShapeFacts
    // alone still answers the money question, which is most of the value.
    console.warn("[diagnoseCampaign] gatherFacts failed, continuing on shape facts:", err.message);
  }

  const prompt = [
    identityPromptBlock(identity),
    "",
    "## THE CAMPAIGN, AS THE OWNER DESCRIBED IT",
    csvNote || "Numbers entered by hand.",
    JSON.stringify(shape, null, 2),
    "",
    significance.enough
      ? "There is enough data here to read this campaign."
      : `## READ THIS BEFORE YOU JUDGE ANYTHING\n${significance.notes.map((n) => `- ${n}`).join("\n")}\nThe honest verdict may be 'give it more time'. Say what it is waiting for and roughly when it will be enough. Do not call for killing or hard scaling anything on this much data.`,
    "",
    factSheet && factSheet.status !== "no_data"
      ? `## FACT SHEET (funnel, benchmarks, significance — all pre-calculated)\n${JSON.stringify(leanFactsForPrompt(factSheet), null, 2)}`
      : "## NOTE\nOnly campaign totals were available, so there is no funnel breakdown or benchmark comparison below the numbers above. Do not imply you have one.",
    "",
    "## WHAT YOU CANNOT SEE",
    "- No per ad set or per ad numbers. Do not name a specific ad set or ad as the problem.",
    "- No creative. Do not comment on the images or the copy.",
    "- No landing page. Do not diagnose the page unless the funnel numbers point at it, and then say it is an inference.",
    /**
     * ⚠️ THE TRACKING RULE IS HERE BECAUSE A REAL REPORT LED WITH A FALSE ALARM
     * ABOUT IT. A leads export with no page-view column produced "the pixel is
     * not recording any page views, so every dollar spent after the click is
     * untracked" — as the single most urgent finding, about an ad account Blot
     * has never been connected to. buildFresh now sends null instead of zero so
     * the arithmetic cannot manufacture it, and this stops the model reasoning
     * its way back to the same place from a column it simply cannot find.
     */
    "- No account, no pixel, no tag, no tracking setup of any kind. Blot has never been connected to this ad account and cannot see how anything is tracked. NEVER diagnose the pixel, the Conversions API, or tracking health, and never tell them a number is untracked or unreliable because of setup.",
    "- A column missing from this export is a column they did not tick in Ads Manager. It is UNKNOWN, never zero, and never evidence that something is broken. Judge only the numbers actually on the fact sheet, against the benchmarks for their industry and objective.",
    "",
    // ⚠️ ALREADY A STRING. metaBestPractices.js ends its array literal with
    // `.join("\n")`, so this export is prose, not lines. Calling .join on it threw
    // a TypeError that killed every campaign run — and because the throw happened
    // inside the run route, it was recorded as a failed analysis rather than
    // surfacing as the bug it was. reason.js interpolates it directly; so does this.
    META_BEST_PRACTICES,
    "",
    "Now write the read.",
  ]
    .filter((line) => line !== null && line !== undefined)
    .join("\n");

  try {
    const { object } = await generateObjectWithFallback("analysis", {
      schema: CampaignSchema,
      system: SYSTEM,
      prompt,
      maxOutputTokens: 2500,
      // No account to bill. Bounded by the rate limits and by the email
      // verification that had to pass before this ran at all.
      unmetered: true,
      abortSignal,
    });

    onProgress({ step: "analysis", status: "Read your campaign", done: true });

    return {
      status: "ok",
      verdict: object?.verdict || null,
      summary: object?.summary || null,
      working: object?.working || [],
      findings: object?.findings || [],
      // Carried into the report so the owner can see the arithmetic Blot judged
      // them on, and check it. A verdict whose numbers are hidden is a verdict
      // they have to take on faith.
      numbers: shape,
      significance_notes: significance.notes,
      source: input.source || "form",
      error: null,
    };
  } catch (err) {
    console.warn("[diagnoseCampaign] read failed:", err?.message);
    return fail("I couldn't finish reading that campaign. That's on my side. Try again in a moment.");
  }
}
