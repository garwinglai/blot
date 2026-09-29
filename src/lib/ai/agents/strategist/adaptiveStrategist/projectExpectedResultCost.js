/**
 * projectExpectedResultCost — the strategist's EXPECTED cost-per-result call.
 *
 * The break-even and target CPA are deterministic margin math (a ceiling — the
 * most you can pay and still profit). The EXPECTED cost per result is a
 * different, harder question: what will a sale / lead ACTUALLY cost? That is a
 * judgment call, and the two sources that answer it can disagree hard — a
 * product with real history ("$7.75/lead across two recent campaigns") vs. a
 * category benchmark that knows nothing about this product ("$113/lead"). The
 * old pipeline was gated: it quoted the category number and ignored the history.
 *
 * This un-gates that judgment:
 * we hand the model BOTH evidence blocks and let it reason to a single central
 * estimate, weighing recency, volume, cleanliness, and objective-match against
 * the category estimate. Deterministic guardrails then clamp the number to the
 * plausible band the evidence spans (so a grounded judgment can't become a
 * hallucinated one), and a deterministic fallback covers an LLM miss.
 *
 * Same grounding-step shape as groundUpperFunnelResultCost: best-effort, returns
 * a { cents, confidence, source, rationale, weighted_toward } object or null. The
 * caller lands it in decision_context.expected_outcome, which is what the plan
 * brief and the analysis ledger read.
 *
 * No history → no LLM call: the category research passes through unchanged (the
 * prior behavior), so we only spend a turn when there's a real weighing to do.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { projectCpaRangeFromFunnel } from "@/lib/ads/business/mathHelpers";

const CONF_RANK = { high: 3, moderate: 2, low: 1 };

const ProjectionSchema = z
  .object({
    // Reason FIRST (field order = generation order) so the estimate is the
    // conclusion of the weighing, not a number rationalized after the fact.
    // Cap sized to real output: a genuine weighing (own history vs category,
    // sample size, recency, regression-to-mean) runs ~1800-2200 chars live —
    // capping at 1200 REJECTED every good rationale, silently dropping the call
    // to the deterministic fallback (dogfood 2026-07-11). Same lesson choiceSchema's
    // `bet`/`objective_advisory` caps learned. Generous, still bounded.
    reasoning: z.string().min(1).max(4000),
    expected_cost_per_result_cents: z.number().int().positive(),
    confidence: z.enum(["high", "moderate", "low"]),
    weighted_toward: z.enum(["own_history", "category_research", "blend"]),
  })
  .strict();

/**
 * Turn a raw funnelEstimator output into the normalized research band this
 * module reasons over. Returns null when the estimator declined or lacks the
 * metrics to project a CPA (same discipline as buildFunnelProjection).
 */
export function normalizeFunnelToResearch(est) {
  if (!est || est.declined) return null;
  if (!est.cpm_cents || !est.ctr_pct || !est.cvr_pct) return null;
  const range = projectCpaRangeFromFunnel({
    cpmLowCents: est.cpm_cents.low,
    cpmHighCents: est.cpm_cents.high,
    ctrPct: est.ctr_pct.mid,
    cvrPct: est.cvr_pct.mid,
    ctrRange: est.ctr_pct,
    cvrRange: est.cvr_pct,
  });
  if (!range) return null;
  const confidence = [est.cpm_cents.confidence, est.ctr_pct.confidence, est.cvr_pct.confidence].reduce(
    (acc, c) => ((CONF_RANK[c] || 0) < (CONF_RANK[acc] || 0) ? c : acc),
    "high",
  );
  const src = est.cvr_pct.sources?.[0] || est.ctr_pct.sources?.[0] || null;
  return {
    low: range.low,
    mid: range.mid,
    high: range.high,
    confidence,
    source: src ? (src.year ? `${src.name} (${src.year})` : src.name) : "Meta category benchmarks",
  };
}

const dollars = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);

function ageDays(lastRunDate, nowIso) {
  if (!lastRunDate) return null;
  const then = Date.parse(lastRunDate);
  const now = Date.parse(nowIso);
  if (Number.isNaN(then) || Number.isNaN(now)) return null;
  return Math.max(0, Math.round((now - then) / 86400000));
}

function buildProjectionPrompt({ objective, resultNoun, productName, history, research, breakEvenCpaCents, nowIso }) {
  const blocks = [];
  if (history?.economics?.cpa_cents) {
    const b = history.economics.cpa_cents;
    const scope = history.objective_matched ? "same-objective" : "different-objective (weigh loosely)";
    const age = ageDays(history.last_run_date, nowIso);
    const lines = [
      `${history.campaign_count} settled ${scope} campaign(s) for ${productName}.`,
      `Own cost per ${resultNoun} range: ${dollars(b.low)}–${dollars(b.high)} (typical ${dollars(b.mid)}).`,
    ];
    if (age != null) lines.push(`Most recent finished ${age} day(s) ago.`);
    if (history.in_flight?.length) {
      const f = history.in_flight
        .map((r) => (r.cpa_cents != null ? `${dollars(r.cpa_cents)} so far` : "still building"))
        .join("; ");
      lines.push(`Also running now (developing, not final): ${f}.`);
    }
    blocks.push(`<your_past_campaigns>\n${lines.join("\n")}\n</your_past_campaigns>`);
  }
  if (research) {
    blocks.push(
      `<category_research>\nExternal estimate from Meta category benchmarks — knows the category, NOT this product: ${dollars(research.low)}–${dollars(research.high)} (typical ${dollars(research.mid)}). Confidence ${research.confidence}. Source: ${research.source}.\n</category_research>`,
    );
  }
  if (breakEvenCpaCents > 0) {
    blocks.push(
      `<break_even>\nThis product breaks even at ${dollars(breakEvenCpaCents)} per ${resultNoun}. Context only — you are estimating the LIKELY cost, not the ceiling.\n</break_even>`,
    );
  }

  return `You are Blot, a performance-marketing analyst. Estimate the EXPECTED cost per ${resultNoun} for the next ${objective} campaign for ${productName}.

<why_this_matters>
This number is what the user budgets against and what Blot commits to in the plan. It must reflect THIS product's own proven results when they exist — category benchmarks are a fallback for products with no track record. A product with real, recent, clean history of its own should trust that history over the category average, and say so plainly.
</why_this_matters>

${blocks.join("\n\n")}

<how_to_weigh>
- Recent, multiple, clean, same-objective history → trust it; the category estimate is weak evidence by comparison.
- Thin (one campaign), old, or different-objective history → blend toward the category, but still let real results pull the estimate.
- In-flight reads are developing, not final — weigh them below settled results.
- Judge the data honestly: is it old, strong, clean? Say what you leaned on and why.
</how_to_weigh>

Give your reasoning first, then a single central estimate in cents (not a range), your confidence, and which evidence you leaned on.`;
}

/**
 * @param {object} args
 * @param {string} args.objective — Meta objective (OUTCOME_SALES / OUTCOME_LEADS / …)
 * @param {string} args.resultNoun — "sale" | "lead" | … (for plain-language framing)
 * @param {object|null} args.priorKnowledge — buildPriorKnowledge output (product-scoped)
 * @param {object|null} args.research — normalizeFunnelToResearch output
 * @param {number} [args.breakEvenCpaCents]
 * @param {string} [args.productName]
 * @param {string} [args.nowIso]
 * @param {Function} [args.generate] — injected router call (tests)
 * @returns {Promise<{ cents:number, confidence:string, source:string, rationale:string, weighted_toward:string }|null>}
 */
export async function projectExpectedResultCost({
  objective,
  resultNoun = "result",
  priorKnowledge = null,
  research = null,
  breakEvenCpaCents = 0,
  productName = "this product",
  nowIso = new Date().toISOString(),
  generate = generateObjectWithFallback,
}) {
  const history = priorKnowledge?.economics?.cpa_cents ? priorKnowledge : null;

  // No product history → nothing to weigh. Pass the category research through
  // unchanged (the prior behavior); no LLM turn spent.
  if (!history) {
    if (!research) return null;
    return {
      cents: research.mid,
      confidence: research.confidence,
      source: research.source,
      rationale: `No past ${resultNoun} campaigns for ${productName} yet — using the category benchmark.`,
      weighted_toward: "category_research",
    };
  }

  // The plausible band the evidence spans — the guardrail bounds. A grounded
  // judgment lands inside (or just outside) it; a hallucination doesn't.
  const b = history.economics.cpa_cents;
  const lows = [b.low, research?.low].filter((v) => v > 0);
  const highs = [b.high, research?.high].filter((v) => v > 0);
  const bandLow = Math.floor(Math.min(...lows) * 0.5);
  const bandHigh = Math.ceil(Math.max(...highs) * 1.5);

  // Deterministic fallback: trust the product's own typical cost, matched-objective
  // reads more than cross-objective ones. Used if the LLM call fails or returns junk.
  const fallback = {
    cents: b.mid,
    confidence: history.objective_matched ? "moderate" : "low",
    source: `${history.campaign_count} past campaign(s) for ${productName}`,
    rationale: `Anchored to this product's own typical cost per ${resultNoun}.`,
    weighted_toward: "own_history",
  };

  let obj;
  try {
    const res = await generate("chat", {
      schema: ProjectionSchema,
      prompt: buildProjectionPrompt({ objective, resultNoun, productName, history, research, breakEvenCpaCents, nowIso }),
      temperature: 0.2,
      // Headroom for the full rationale + JSON (matches generateChoice). 900 was
      // enough for the observed ~570-token output but left no margin for a longer
      // weighing.
      maxOutputTokens: 1500,
    });
    obj = res?.object ?? null;
  } catch (err) {
    console.warn("[adaptiveStrategist:projectExpectedResultCost] LLM call failed:", err?.message);
    return fallback;
  }
  if (!obj || !(obj.expected_cost_per_result_cents > 0)) return fallback;

  const clamped = Math.min(bandHigh, Math.max(bandLow, Math.round(obj.expected_cost_per_result_cents)));
  if (clamped !== obj.expected_cost_per_result_cents) {
    console.info("[adaptiveStrategist:projectExpectedResultCost] clamped", {
      llm: obj.expected_cost_per_result_cents,
      clamped,
      band: [bandLow, bandHigh],
    });
  }

  // Source names the evidence the model actually leaned on, so the plan brief can
  // show provenance ("your 2 past LEADS campaigns" vs "category benchmarks").
  const source =
    obj.weighted_toward === "category_research"
      ? research?.source || "category benchmarks"
      : obj.weighted_toward === "blend"
        ? `${history.campaign_count} past campaign(s) + category benchmarks`
        : `${history.campaign_count} past campaign(s) for ${productName}`;

  return {
    cents: clamped,
    confidence: obj.confidence,
    source,
    rationale: obj.reasoning,
    weighted_toward: obj.weighted_toward,
  };
}
