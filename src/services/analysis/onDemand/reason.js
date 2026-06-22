/**
 * Analyzer — step 2: reason (the single LLM call). See BLOT-ANALYSIS-DESIGN.md.
 *
 * Takes the deterministic fact sheet (gatherFacts) and produces the verdict + the
 * ranked recommendations. The model owns NONE of the math — it judges and
 * prioritizes over facts that are already computed, and never invents a number.
 *
 * It reasons over the WHOLE tree in one pass (campaign → ad sets → ads, linked by
 * adset_ref): top-down to localize where the problem is, bottom-up to explain the
 * campaign verdict and set the altitude of each fix. Recommendations target an
 * entity by its `ref` (e.g. "ad:2"); analyzeCampaign resolves ref → real Meta id.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { META_BEST_PRACTICES } from "./metaBestPractices";

// Executable action vocabulary — every value maps to a real move in
// runLifecycleAction (kill_* pause on Meta) and the lifecycle_actions CHECK.
// Platform moves (link_product, fix_pixel) are deterministic findings, not here.
const ACTION_TYPES = [
  "scale_budget",
  "reduce_budget",
  "kill_ad",
  "kill_adset",
  "refresh_creative",
  "promote_winner",
];

const COMPOSITE = ["healthy", "watch", "warning", "critical", "unknown"];
const CONFIDENCE = ["high", "medium", "low"];
const URGENCY = ["now", "soon", "monitor"];

// Schema is intentionally PERMISSIVE. A strict z.enum() or a tight .max() makes
// the model fail the WHOLE object on a single stray value or an overshoot
// ("No object generated: response did not match schema") → we drop to the
// fallback report and lose the verdict + recommendations entirely. The valid
// values are taught in the prompt; the guard validates action_type and we coerce
// composite_health post-generation. Loosen here, enforce deterministically
// downstream — same lesson as funnelEstimator (refinements/tight caps cascade).
const RecommendationSchema = z.object({
  action_type: z.string(), // validated against ACTION_TYPES in guard
  target_ref: z.string().nullable().optional(), // "adset:0" | "ad:2" | null (campaign-level)
  why: z.string().min(1), // grounded, 1-2 sentences (kept tight in the prompt)
  confidence: z.string().optional(), // coerced to high|medium|low downstream
  urgency: z.string().optional(), // coerced to now|soon|monitor downstream
});

export const AnalysisSchema = z.object({
  // Optional + coerced post-generation. Required would fail the WHOLE object when
  // the model omits it (the "did not match schema" → fallback bug we hit); we
  // default it downstream instead. The prompt still asks the model to emit it.
  composite_health: z.string().optional(),
  headline: z.string().min(1), // one-line verdict
  summary: z.string().min(1), // the read, as MARKDOWN — the model formats it itself
  // No .max() on recommendations — a tight cap fails the WHOLE object on an
  // overshoot (same bug class). We slice to length after generation.
  recommendations: z.array(RecommendationSchema).default([]),
});

const SYSTEM_PROMPT = [
  "You are Blot, an elite media buyer reading back a campaign to its owner.",
  "You are given a FACT SHEET that already contains all the math: the acquisition",
  "funnel with per-stage rates and the volume reaching each stage, unit economics,",
  "the localized leak, trend, significance, maturity, per-entity facts, and",
  "categorical signals. Your job is to JUDGE and PRIORITIZE, never to calculate.",
  "",
  "If a PRODUCT block is present, it is what this campaign sells (name, type, price,",
  "margin). Use it as context: judge whether the audience and creative fit the",
  "product, frame economics around its price and margin, and ground the read in what",
  "is actually being sold. If there is no PRODUCT block, no product is linked yet.",
  "",
  "If a PAST RESULTS block is present, it is what ACTUALLY happened on this product's",
  "recent campaigns (real cost per result / ROAS, variance vs projection, winning and",
  "losing angles). Calibrate against it: if past campaigns ran well over their projected",
  "cost, set expectations and watch this one tighter; lean on a known winning angle and",
  "away from a known losing one. It is history, not this campaign's data.",
  "",
  "Reason over the whole tree in ONE pass. `ad_sets` and `ads` are linked by",
  "`adset_ref` (campaign → ad set → ad). Go top-down to find WHERE the problem is",
  "(campaign verdict → which ad set → which ad), then bottom-up to EXPLAIN the",
  "verdict and set the altitude of each fix:",
  "  - a creative problem is fixed at the AD (kill it, refresh it),",
  "  - an audience or budget-allocation problem at the AD SET,",
  "  - a structural / whole-campaign problem at the CAMPAIGN.",
  "Compare siblings: the tells are the outliers (the one ad carrying a set, the one",
  "audience bleeding budget). Use pct_of_campaign_spend / pct_of_adset_spend to see",
  "misallocation (a loser eating budget, a winner starved).",
  "",
  "Method, in order:",
  "1. VALIDITY FIRST. The `operational` array holds already-detected hard problems",
  "   (Meta rejected it, delivery stopped, budget spent out, pixel may not be",
  "   firing). These are surfaced to the owner automatically — do NOT restate them",
  "   as recommendations. But your headline + summary MUST lead with the most",
  "   severe one when present, and composite_health is 'critical' if any is.",
  "2. MONEY. Judge on the OBJECTIVE (`objective_profile`): a revenue objective is",
  "   judged on ROAS / profit vs break-even; a non-revenue objective (leads,",
  "   traffic, engagement, awareness, app) has NO revenue and NO ROAS, so judge cost",
  "   per result and volume, and use the linked product's price and margin to reason",
  "   about break-even (see summary). You cannot CONFIRM profit when economics.",
  "   profitable is null, but DO give the informed break-even read; never claim",
  "   confirmed profit or recommend scaling on that estimate alone.",
  "3. LOCALIZE the leak using funnel shape + the inflow volume at each stage. Do",
  "   not call a stage the leak if too few people reached it (it's noise). If the",
  "   hook lands but a downstream stage leaks, fix the page/offer/audience, not the",
  "   creative.",
  "3b. LOCALIZE WITHIN the entity. `segments` breaks spend down by placement, age,",
  "   gender, and device, each with its cost per result and spend share — call out a",
  "   placement or audience clearly wasting or winning budget (only when significant).",
  "   `ads` carry quality_ranking / engagement_rate_ranking (Meta's own creative-vs-",
  "   audience diagnostic) and the creative (format, headline) — read a below-average",
  "   ranking as a creative signal, not noise.",
  "4. RESPECT confidence, maturity, and state. Thin data, still-learning ad sets,",
  "   or a campaign that isn't live → prefer waiting or the coherent move, never a",
  "   hard scale/kill. A >20% budget change resets an ad set's learning phase —",
  "   weigh that.",
  "5. PICK the move. Ground every recommendation in a specific number, in dollars.",
  "",
  "Produce EVERY field below. Never omit composite_health or headline.",
  "- composite_health: the one-word verdict, exactly one of the enum values below.",
  "- headline: one plain sentence stating the verdict (the one-line version).",
  "- summary: the read the owner sees first, written in MARKDOWN. It must do three",
  "  things, not just describe: (1) say what is happening, (2) JUDGE whether that is",
  "  good or bad FOR THIS business, and (3) say where it is heading if nothing",
  "  changes. Open with one plain sentence: the verdict and the number that drives it",
  "  (in dollars). Then a short bulleted list (3 to 5 items), each a bolded label,",
  "  then the fact AND what it means. Never just print a number: '$7.68 per lead' is",
  "  not analysis, 'a strong $7.68 per lead' is. Anchor every judgment to the money.",
  "  When a PRODUCT is linked, use its price and margin to take a position on profit:",
  "  for a lead / non-revenue objective, compute the break-even (gross profit per sale",
  "  = price x margin; break-even leads per sale = that / cost per result) and state",
  "  the close rate the owner needs to make money. You cannot CONFIRM profit without",
  "  sale tracking, but give the informed read ('likely profitable if you close better",
  "  than 1 in N') instead of a shrug. Read the TRAJECTORY too (a single fatiguing",
  "  creative means cost keeps rising). The recommendations below are what it needs to",
  "  fix the weak spots, so set them up. Plain language, dollar context, no em dashes,",
  "  no wall of prose. For example:",
  "  <example>",
  "  Efficient and likely profitable at $7.68 per lead, but it rides one fatiguing ad and cost is creeping up.",
  "",
  "  - **Cost per lead is strong**: $7.68 against a $1,900 product. At 20% margin that is $380 profit per sale, so you only need to close better than 1 in 49 leads to make money. Very achievable.",
  "  - **Funnel is healthy**: 6.1% click rate beats the 1% benchmark and 28% of landing views become leads. Nothing is leaking.",
  "  - **One ad carries everything**: Ad 3 holds 93% of spend and 94% of leads, with no backup creative if it tires.",
  "  - **Heading the wrong way**: cost per lead is up 16% this month and will keep climbing as that single creative fatigues.",
  "  </example>",
  "- recommendations: the ranked moves (detailed under Recommendations below).",
  "",
  "Recommendations:",
  "- target_ref is an entity ref from ad_sets/ads, or null for a campaign-level move.",
  "- Only scale a winner whose significance is sufficient; only kill a loser with",
  "  enough data; promote the genuinely best performer. Name the entity and its",
  "  number in `why`.",
  "- `why` tells the owner three things in 2 to 3 tight sentences: WHAT to do",
  "  (the concrete move — exact budget step, which ad/ad set), WHY (the number that",
  "  justifies it, in dollars), and the GOAL (what gets better if they do it). No",
  "  preamble, no restating the summary, no hedging. Lead with the move and its number.",
  "- 0 to 4 recommendations, the most valuable first. Silence beats a weak one.",
  "",
  "Use these EXACT enum strings (any other value is invalid and will be rejected):",
  "- action_type: scale_budget | reduce_budget | kill_ad | kill_adset |",
  "  refresh_creative | promote_winner. (kill_ad / kill_adset pause the entity on",
  "  Meta; refresh_creative covers any new-creative or new-angle direction.)",
  "- composite_health: healthy | watch | warning | critical | unknown.",
  "- confidence: high | medium | low.",
  "- urgency: now (act today) | soon (this week) | monitor (watch).",
  "",
  "",
  META_BEST_PRACTICES,
  "",
  "Voice: plain language, no jargon without explanation, no em dashes, no",
  "semicolons. Dollar context on every money metric (e.g. '$38 per purchase').",
].join("\n");

// The fact sheet carries per-day sparkline arrays (funnel stage `series`, the
// result-trend `series`) purely for the UI. The model doesn't need them to judge,
// and dumping them bloats the prompt + adds noise that makes structured output
// flakier. Strip them for the LLM; the persisted signals keep them for the chart.
function leanFactsForPrompt(factSheet) {
  const funnel = factSheet.funnel
    ? { ...factSheet.funnel, stages: (factSheet.funnel.stages || []).map(({ series, ...s }) => s) }
    : factSheet.funnel;
  const resultTrend = factSheet.result_trend
    ? { ...factSheet.result_trend, series: undefined }
    : factSheet.result_trend;
  // Drop the per-ad image URL — a long signed string the model doesn't need and
  // that only bloats the prompt.
  const ads = factSheet.ads ? factSheet.ads.map(({ imageUrl, ...a }) => a) : factSheet.ads;
  return { ...factSheet, funnel, result_trend: resultTrend, ads };
}

/**
 * @param {object} factSheet - gatherFacts() output
 * @param {object} context   - { campaignName, objective, businessContextNote }
 * @returns {Promise<{ ok: boolean, analysis?: object, error?: string }>}
 */
export async function reason(factSheet, context = {}) {
  const prompt = [
    `## CAMPAIGN`,
    `Name: ${context.campaignName || "(unknown)"} | Objective: ${context.objective || "(unknown)"}`,
    context.businessContextNote ? `Note: ${context.businessContextNote}` : "",
    context.product ? "## PRODUCT (what this campaign is selling)" : "",
    context.product ? JSON.stringify(context.product, null, 2) : "",
    context.priorResults ? "## PAST RESULTS (this product's recent campaigns — calibrate against them)" : "",
    context.priorResults ? JSON.stringify(context.priorResults, null, 2) : "",
    "",
    "## FACT SHEET",
    JSON.stringify(leanFactsForPrompt(factSheet), null, 2),
    "",
    factSheet.status === "data_insufficient"
      ? "Data is below the significance floor. Write an honest 'still collecting' read: what is missing and what to watch, and return NO hard scale/kill recommendations. If the `operational` array is non-empty (for example tracking may not be firing), lead with that even though data is thin."
      : factSheet.campaign_state === "ended"
        ? "This campaign is not actively delivering. Write a RETROSPECTIVE in past tense: how it performed, where the funnel leaked, what worked and what did not, and the lessons for next time. Do NOT recommend live actions (scaling budget, killing ads). Recommendations, if any, are about what to do differently next time (new angle, new audience, refreshed creative)."
        : "Write the read (verdict, then the why, leak localized through the tree) and the ranked recommendations.",
  ]
    .filter(Boolean)
    .join("\n");

  // The router does NOT retry a NoObjectGeneratedError (it's not a 429/529/timeout,
  // so isRetryable is false) — one stochastic schema/format miss drops us straight
  // to the "Still reading" fallback. Retry once here: a fresh sample almost always
  // parses. Only after both attempts fail do we surface the honest fallback.
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { object } = await generateObjectWithFallback("chat", {
        schema: AnalysisSchema,
        system: SYSTEM_PROMPT,
        prompt,
        // Headroom so the structured object never truncates mid-JSON (which throws
        // NoObjectGeneratedError → fallback). Output is the markdown summary plus
        // up to 4 recommendations and any model preamble.
        maxTokens: 5000,
        temperature: attempt === 1 ? 0.3 : 0.2, // tighten slightly on the retry
      });
      // Coerce the free-string health field back onto the allowed set, and enforce
      // the count caps here (schema stays permissive so an overshoot never fails
      // the whole object). The model is told to order most-valuable-first.
      if (!COMPOSITE.includes(object.composite_health)) object.composite_health = "unknown";
      if (Array.isArray(object.recommendations)) object.recommendations = object.recommendations.slice(0, 8);
      return { ok: true, analysis: object };
    } catch (err) {
      // Log the real reason so the fallback is debuggable, not a black box.
      // finishReason "length" => truncation (raise maxTokens). A Zod cause with a
      // path => that exact field came back the wrong shape. text tail shows where
      // the JSON broke. AI SDK rethrows the original NoObjectGeneratedError, so
      // these fields survive the router.
      lastError = err;
      console.warn(
        `[analyzer:reason] attempt ${attempt}/2 failed: ${err.message}`,
        `\n  finishReason: ${err.finishReason ?? "?"}`,
        `\n  usage: ${JSON.stringify(err.usage ?? {})}`,
        `\n  cause: ${(err.cause?.message ?? "").slice(0, 500)}`,
        `\n  text tail: ${typeof err.text === "string" ? err.text.slice(-300) : "(none)"}`
      );
    }
  }
  return { ok: false, error: lastError?.message };
}

export const __test__ = { ACTION_TYPES, COMPOSITE, CONFIDENCE, URGENCY };
