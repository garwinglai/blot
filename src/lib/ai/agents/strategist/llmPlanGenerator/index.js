/**
 * LLM plan articulator — orchestrator.
 *
 * Takes Blot's deterministic decision_context and articulates it as a
 * structured campaign plan via Claude Opus with Zod-enforced output.
 *
 * Flow:
 *   1. Build prompt with decision_context + working_draft + brand_kit
 *   2. Call Claude Opus with PlanOutputSchema (structured-output mode)
 *   3. Validate numeric-leak in cosmetic copy (post-Zod, pre-return)
 *   4. Return { plan, raw_response, source: "llm_articulated" | "minimal_safe_fallback" }
 *
 * Phase 3 (sanityCheck) wraps this with a hard-constraint check + single
 * retry on rejection. This file is just the LLM call + numeric-leak guard.
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { PlanOutputSchema, detectNumericLeak } from "./schema";
import { buildPlanArticulatorPrompt } from "./systemPrompt";
import { buildMinimalSafePlan } from "./minimalSafeFallback";

/**
 * @param {Object} args
 * @param {Object} args.workingDraft
 * @param {Object} args.contextSnapshot
 * @param {Object} args.decisionContext - from computeDecisionContext
 * @returns {Promise<{
 *   plan: Object | null,
 *   raw_response: Object | null,
 *   source: "llm_articulated" | "minimal_safe_fallback",
 *   error: string | null,
 *   tokens_used: { input: number, output: number } | null,
 * }>}
 */
export async function proposePlanWithLLM({ workingDraft, contextSnapshot, decisionContext }) {
  // === PLAN-GEN INPUT SCHEMA ===
  // Structured dump of what the LLM actually receives. Must mirror what
  // buildPlanArticulatorPrompt cherry-picks — if you add a field there,
  // mirror it here so this log stays an honest representation of the input.
  //
  // brand_kit: only voice/value_props/words_to_avoid/target_audience reach
  // the LLM (per systemPrompt.js:134-138). scraped_pages + all other brand
  // fields are loaded into context_snapshot but never sent to the model.
  console.log("[strategist:llm-plan:INPUT_SCHEMA]");
  console.dir({
    working_draft: {
      user_inputs: workingDraft?.user_inputs || null,
      blot_decisions: workingDraft?.blot_decisions || null,
    },
    decision_context: decisionContext || null,
    context_snapshot: {
      business: {
        industry: contextSnapshot?.business?.industry || null,
        brand_kit: {
          voice: contextSnapshot?.business?.brand_kit?.voice || null,
          value_props: contextSnapshot?.business?.brand_kit?.value_props || [],
          words_to_avoid: contextSnapshot?.business?.brand_kit?.words_to_avoid || [],
          target_audience: contextSnapshot?.business?.brand_kit?.target_audience || null,
        },
        products: (contextSnapshot?.business?.products || []).map((p) => ({
          id: p.id,
          name: p.name || p.title,
          product_type: p.product_type,
          aov_cents: p.aov_cents,
          margin_pct: p.margin_pct,
          landing_url: p.landing_page_url || p.product_url,
        })),
      },
      meta: {
        connected: contextSnapshot?.meta?.connected,
        pixels: contextSnapshot?.meta?.pixels || [],
        audiences: (contextSnapshot?.meta?.audiences || []).map((a) => ({
          id: a.id,
          name: a.name,
          meta_match_count: a.meta_match_count,
          past_customers_audience_id: a.past_customers_audience_id,
          lookalike_audience_id: a.lookalike_audience_id,
        })),
      },
      historicals: contextSnapshot?.historicals || null,
    },
  }, { depth: null, colors: true, maxArrayLength: null });

  // Guard: if decision_context says no viable path, skip the LLM call entirely.
  // The recommendation layer already determined we can't propose a plan with
  // current inputs. Fallback returns null, runStrategist surfaces an attention
  // blocker.
  const recommendation = decisionContext?.recommendation?.primary_path;
  if (!recommendation || recommendation.campaign_structure === "no_viable_path") {
    console.log("[strategist:llm-plan] no viable path in decision_context — skipping LLM call");
    return {
      plan: null,
      raw_response: null,
      source: "no_viable_path",
      error: null,
      tokens_used: null,
    };
  }

  const prompt = buildPlanArticulatorPrompt({ decisionContext, contextSnapshot, workingDraft });

  let llmResult;
  try {
    llmResult = await generateObjectWithFallback("chat", {
      schema: PlanOutputSchema,
      prompt,
      temperature: 0.2,             // low — articulation should be stable, not creative
      maxOutputTokens: 4000,
    });
  } catch (err) {
    // Dump full diagnostic info — the AI SDK error usually carries the model's
    // raw output text and the Zod issue list under non-message properties.
    // Without these, "did not match schema" tells us nothing about which field
    // failed.
    console.warn("[strategist:llm-plan] LLM call failed:", err.message);
    console.warn("[strategist:llm-plan] error diagnostic:");
    console.dir({
      name: err?.name,
      cause: err?.cause?.message || err?.cause,
      zod_issues: err?.cause?.issues || err?.issues || null,
      text_excerpt: typeof err?.text === "string" ? err.text.slice(0, 1500) : null,
      value_excerpt: err?.value
        ? JSON.stringify(err.value).slice(0, 1500)
        : null,
      raw_response_excerpt: err?.rawResponse
        ? (typeof err.rawResponse === "string" ? err.rawResponse.slice(0, 1500) : JSON.stringify(err.rawResponse).slice(0, 1500))
        : null,
    }, { depth: 4, colors: true });
    return tryMinimalSafe({ decisionContext, workingDraft, contextSnapshot, error: err.message });
  }

  const plan = llmResult?.object;
  if (!plan) {
    console.warn("[strategist:llm-plan] LLM returned no parseable object");
    return tryMinimalSafe({ decisionContext, workingDraft, contextSnapshot, error: "no_object" });
  }

  // Numeric-leak guard on cosmetic copy. Zod can't catch semantic content
  // violations; this regex catches concrete numbers ($, %, CPA, etc.) that
  // should live in structured fields, not free text.
  const leakInRestraints = (plan.restraint_reasons || []).some((r) => detectNumericLeak(r.reason));
  if (leakInRestraints) {
    console.warn("[strategist:llm-plan] numeric leak in cosmetic copy", {
      leakInRestraints,
    });
    // Don't auto-retry here — let sanityCheck (Phase 3) handle the retry loop.
    // We surface the leak as part of the result; orchestrator decides next.
    return {
      plan,
      raw_response: llmResult,
      source: "llm_articulated",
      error: "numeric_leak_in_cosmetic_copy",
      tokens_used: extractTokens(llmResult),
    };
  }

  console.log("[strategist:llm-plan] articulated successfully", {
    delivery_type: plan.campaigns?.[0]?.delivery_type,
    optimization_event: plan.campaigns?.[0]?.ad_sets?.[0]?.optimization_event,
    ad_set_count: plan.campaigns?.[0]?.ad_sets?.length,
    tokens: extractTokens(llmResult),
  });

  // === PLAN-GEN OUTPUT SCHEMA ===
  // Full structured dump of the LLM-generated plan. This is the raw articulator
  // output before plan_data translation (llmPlanToPlanData) and before the
  // computed block (target_cpa/break_even/projected) is stitched in.
  console.log("[strategist:llm-plan:OUTPUT_SCHEMA]");
  console.dir(plan, { depth: null, colors: true, maxArrayLength: null });

  return {
    plan,
    raw_response: llmResult,
    source: "llm_articulated",
    error: null,
    tokens_used: extractTokens(llmResult),
  };
}

function tryMinimalSafe({ decisionContext, workingDraft, contextSnapshot, error }) {
  const fallback = buildMinimalSafePlan({ decisionContext, workingDraft, contextSnapshot });
  if (!fallback) {
    return {
      plan: null,
      raw_response: null,
      source: "no_viable_path",
      error: error || "fallback_returned_null",
      tokens_used: null,
    };
  }
  console.log("[strategist:llm-plan] using minimal-safe-fallback");
  return {
    plan: fallback,
    raw_response: null,
    source: "minimal_safe_fallback",
    error,
    tokens_used: null,
  };
}

function extractTokens(llmResult) {
  if (!llmResult?.usage) return null;
  return {
    input: llmResult.usage.promptTokens || llmResult.usage.inputTokens || 0,
    output: llmResult.usage.completionTokens || llmResult.usage.outputTokens || 0,
  };
}

export { buildMinimalSafePlan } from "./minimalSafeFallback";
export { PlanOutputSchema, NUMERIC_LEAK_PATTERN, detectNumericLeak } from "./schema";
