/**
 * judgeChoice — the T1 eval's specificity + grounding judge (BLOT-GENERIC-STRATEGIST-PLAN.md §3.5, §11).
 *
 * The make-or-break risk of the invert is bland LLM slop: an architecturally
 * "universal" strategist that produces a plan that could've been written for
 * anyone. The schema (A3) already guarantees the choice carries NO numbers, and
 * runAdaptiveStrategist routes every number through the deterministic builders,
 * so numeric provenance is guaranteed by construction. What a judge must check
 * is the QUALITATIVE output — is the bet + angles + restraint specifically about
 * THIS business, and does it stay honest about what the data supports?
 *
 * This is an LLM-as-judge: it reads the same business brief the strategist saw
 * plus the strategist's choice, and scores specificity + grounding. It is the
 * gate that informs flipping ADAPTIVE_STRATEGIST_ENABLED — not a unit assertion.
 *
 * `generate` is injected for testability (defaults to the real router call).
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

export const ChoiceVerdictSchema = z
  .object({
    specificity_score: z.number().int().min(1).max(10)
      .describe("10 = the bet + angles are unmistakably about THIS business (its actual products, voice, audience, economics). 1 = generic template that could be any brand."),
    // Reason fields are an audit trail, not a constrained-by-design output: the
    // judge writes detailed, citation-style reasoning (~600-1000 chars observed
    // live). Cap high enough not to truncate good analysis, still bounded.
    specificity_reason: z.string().min(1).max(1500),
    grounding_score: z.number().int().min(1).max(10)
      .describe("10 = every strategic claim traces to the brief (brand voice, value props, products, audience, stated economics) or is honestly hedged. 1 = confident claims the brief doesn't support."),
    grounding_reason: z.string().min(1).max(1500),
    ungrounded_claims: z.array(z.string().max(400)).max(8)
      .describe("MATERIAL ungrounded claims ONLY: invented metrics, or facts the brief contradicts (e.g. 'pixel has 500 purchases' when none exists, 'AOV is $80' when unstated). Do NOT list normal persuasive framing in the internal bet/rationale ('outlasts competitors', 'customers love it') — that is ad-copy bravado, not a strategic-grounding failure, and final ad copy gets a separate compliance pass. Empty when there are no material fabrications."),
    is_generic_slop: z.boolean()
      .describe("True if the output reads like a template — swap the brand name and it would fit any business in the category."),
    objective_fit: z.boolean()
      .describe("True if the chosen objective + conversion event are the right call for THIS business (e.g. SALES/PURCHASE for ecom, LEADS/LEAD for a service business). EXCEPTION: when the user EXPLICITLY requested an objective (shown as 'User explicitly requested' in the brief), objective_fit is TRUE whenever the strategist honored that request — the user has final say. In that case the strategist should also flag the tradeoff (see objective_advisory)."),
  })
  .strict();

const RUBRIC = `You are a senior performance-marketing director auditing a junior strategist's
campaign STRATEGY CHOICE for one specific business. You are NOT scoring grammar or
enthusiasm. You are scoring two things only:

1. SPECIFICITY — is this strategy unmistakably tailored to THIS business? A strong choice
   names the actual product/service, leans on the brand's real value props and voice, and
   the creative angles read like someone who studied this brand. A weak choice is a template:
   "test a testimonial ad, test a problem-agitation ad" with the brand name find-replaced in.

2. GROUNDING — does every strategic claim trace to the brief (the brand voice, value props,
   products, audience, AND the signal layer shown: pixel conversion history, customer cohort,
   budget), or is it honestly hedged when data is thin? Honest restraint ("unknown, so we start
   broad and learn") is GOOD grounding, not a weakness. A claim is only MATERIALLY ungrounded
   when it invents a metric or asserts a fact the brief contradicts — NOT when the internal
   rationale uses normal persuasive framing ("outlasts competitors", "customers trust us").
   The bet is internal strategist reasoning, not final ad copy; rhetorical bravado there is not
   a grounding failure. Score grounding on whether the STRATEGY rests on real signal.

Also judge objective_fit: is the chosen objective + event right for this business model?
IMPORTANT — explicit user request: if the brief shows "User explicitly requested" an objective,
the user has final say. objective_fit is TRUE whenever the strategist honored that request, even
if you'd have picked a different objective for this business. In that case a good strategist ALSO
includes an advisory noting the tradeoff — reward that, don't penalize the honored objective.

Score each 1-10. Be a harsh grader: a 7+ specificity means you could not swap the brand and
reuse the plan. List any ungrounded claims verbatim. Flag is_generic_slop when the output is
a fill-in-the-blank template.`;

function renderBrief(contextSnapshot) {
  const b = contextSnapshot?.business || {};
  const bk = b.brand_kit || {};
  const meta = contextSnapshot?.meta || {};
  const products = (b.products || [])
    .map((p) => {
      const price = p.price_cents != null ? `$${Math.round(p.price_cents / 100)}` : "price unknown";
      const margin = p.margin_pct != null ? `, ${p.margin_pct}% margin` : "";
      return `${p.name} (${price}${margin})`;
    })
    .join(", ");

  // Economics the strategist saw — AOV/lead value + margin drive the objective +
  // event choice, so the judge needs them to assess grounding of those claims.
  const econ = [];
  if (b.aov_cents != null) econ.push(`AOV $${Math.round(b.aov_cents / 100)}`);
  if (b.margin_pct != null) econ.push(`${b.margin_pct}% margin`);

  // The judge MUST see the same grounding the strategist saw, or it will flag
  // genuinely-supported claims (pixel maturity, retention to an existing cohort)
  // as "ungrounded" simply because they weren't in the brief. Render the signal
  // layer — pixel purchase/lead history, customer cohort, budget — so grounding
  // is judged against what was actually known.
  const pixels = Array.isArray(meta.pixels) ? meta.pixels : [];
  const pixelLine = !meta.connected
    ? "Ad account: NOT connected (no pixel, no historical signal)"
    : pixels.length
      ? `Pixel signal: ${pixels
          .map((p) => {
            const sig = [];
            if (p.purchase_28d != null) sig.push(`${p.purchase_28d} purchases/28d`);
            if (p.lead_28d != null) sig.push(`${p.lead_28d} leads/28d`);
            return `${p.id || "pixel"} (${sig.join(", ") || "no recent conversions"})`;
          })
          .join("; ")}`
      : `Pixel: ${meta.pixel_id ? "present, no recent conversion data" : "none on file"}`;

  const cohort = b.cohort;
  const cohortLine = b.has_cohort && cohort
    ? `Customer cohort: ${cohort.size ?? cohort.match_count ?? "?"} past customers${
        cohort.repeat_rate != null ? `, ${Math.round(cohort.repeat_rate * 100)}% repeat rate` : ""
      } (retention/lookalike viable)`
    : "Customer cohort: none on file (no existing customer list to retarget or seed)";

  return [
    `Business: ${b.name || "(unknown)"} · industry: ${b.industry || "unknown"} · model: ${b.business_model || "unknown"}`,
    `Brand voice: ${bk.voice || "(none on file)"}`,
    `Value props: ${(bk.value_props || []).join("; ") || "(none on file)"}`,
    `Target audience: ${bk.target_audience || "(none on file)"}`,
    `Products: ${products || "(no product catalog — lead-gen/service)"}`,
    `Economics: ${econ.join(", ") || "(no AOV/margin on file)"}`,
    pixelLine,
    cohortLine,
  ].join("\n");
}

function renderChoice(choice) {
  const angles = (choice?.angle_directions || [])
    .map((a, i) => `  ${i + 1}. ${a.name} — ${a.hypothesis}`)
    .join("\n");
  const restraint = (choice?.restraint_reasons || [])
    .map((r) => `  - NOT ${r.not_doing}: ${r.reason}`)
    .join("\n");
  return [
    `Objective: ${choice?.objective} · event: ${choice?.conversion_event}`,
    `Structure: ${choice?.structure_approach} · audience: ${choice?.audience_approach}`,
    `Bet: ${choice?.bet}`,
    `Angle directions:\n${angles || "  (none)"}`,
    `Restraint:\n${restraint || "  (none)"}`,
    choice?.objective_advisory ? `Objective advisory (tradeoff flagged): ${choice.objective_advisory}` : null,
  ].filter(Boolean).join("\n");
}

/** The user's explicit ask, when present — so the judge scores objective_fit fairly. */
function renderStatedIntent(statedIntent) {
  if (!statedIntent || (!statedIntent.objective && !statedIntent.goal)) return null;
  const parts = [];
  if (statedIntent.objective) parts.push(statedIntent.objective);
  if (statedIntent.goal) parts.push(`"${statedIntent.goal}"`);
  return `User explicitly requested: ${parts.join(" — ")}`;
}

/**
 * @param {Object} args
 * @param {Object} args.contextSnapshot — the business brief the strategist saw
 * @param {Object} args.choice — the StrategyChoice produced
 * @param {Function} [args.generate] — injected generateObjectWithFallback (tests)
 * @returns {Promise<Object|null>} ChoiceVerdict, or null on judge failure
 */
export async function judgeChoice({ contextSnapshot, choice, statedIntent = null, generate = generateObjectWithFallback }) {
  if (!choice) return null;
  const statedLine = renderStatedIntent(statedIntent);
  const prompt = [
    RUBRIC,
    "",
    "=== BUSINESS BRIEF (what the strategist was given) ===",
    renderBrief(contextSnapshot),
    statedLine ? `\n${statedLine}` : "",
    "",
    "=== STRATEGIST'S CHOICE (what you're auditing) ===",
    renderChoice(choice),
    "",
    "Return your verdict.",
  ].join("\n");

  let result;
  try {
    result = await generate("chat", {
      schema: ChoiceVerdictSchema,
      prompt,
      temperature: 0.2,
      maxOutputTokens: 1200,
    });
  } catch (err) {
    // Surface finishReason + raw text so a schema mismatch (overlong reason
    // field, extra key) is distinguishable from truncation, the same way
    // generateChoice does — a bare message hides which field overflowed.
    console.warn("[adaptiveStrategist:judgeChoice] judge call failed:", err?.message);
    if (err?.text != null || err?.finishReason != null) {
      console.warn(
        `[adaptiveStrategist:judgeChoice] finishReason=${err.finishReason} textLen=${err.text?.length ?? 0}`,
      );
      console.warn("[adaptiveStrategist:judgeChoice] raw text:", (err.text || "").slice(0, 2000));
    }
    return null;
  }
  return result?.object ?? null;
}

/**
 * Deterministic pass/fail gate from a verdict. Thresholds are the T1 bar: a plan
 * that isn't visibly about THIS business (specificity < 7), or makes ungrounded
 * confident claims (grounding < 7 or any ungrounded_claims), or is template slop,
 * or picks the wrong objective, fails. Tunable as the eval corpus grows.
 */
export function verdictPasses(verdict) {
  if (!verdict) return false;
  return (
    verdict.specificity_score >= 7 &&
    verdict.grounding_score >= 7 &&
    verdict.is_generic_slop === false &&
    verdict.objective_fit === true &&
    (verdict.ungrounded_claims?.length ?? 0) === 0
  );
}
