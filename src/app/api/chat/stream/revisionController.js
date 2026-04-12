/**
 * Revision Controller — fast path for plan revisions.
 * Diffs old vs new intake answers, patches deterministic fields,
 * runs a lighter AI call to update only affected creative fields.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core";
import { diffIntakeAnswers } from "@/lib/ads/business/diffIntakeAnswers";
import { patchPlanFromIntake } from "@/lib/ads/business/patchPlanFromIntake";
import { rollupMetricsFromCampaigns, buildCalibratedMetricsPayload } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { incrementUsage } from "@/lib/utils/rateLimit";

const CREATIVE_SCHEMA = z.object({
  campaign_name: z.string(),
  hypothesis: z.string(),
  rationale: z.string(),
  creative_direction: z.object({
    angles: z.array(z.string()),
    tone: z.string(),
    key_messages: z.array(z.string()),
  }),
  ad_copy: z.object({
    hooks: z.array(z.string()),
    headlines: z.array(z.string()),
    primary_text: z.array(z.string()),
  }),
  trust_builders: z.object({
    post_launch_commitment: z.string(),
    projected_outcome_range: z.string(),
    business_specific_insight: z.string(),
    continuation_plan: z.string(),
  }),
  learning_phase: z.object({
    explanation: z.string(),
    duration_days: z.number(),
    what_to_expect: z.string(),
    why_no_changes: z.string(),
  }),
  decision_whys: z.object({
    objective: z.string(),
    targeting: z.string(),
    budget_split: z.string(),
    creative_mix: z.string(),
    refresh_cadence: z.string(),
  }),
  kpis: z.array(z.string()),
  scaling_notes: z.string(),
  decision_framework: z.array(z.object({
    signal: z.string(),
    threshold: z.string(),
    action: z.string(),
  })),
  audience_description: z.string(),
});

// Fields extracted from existing plan to feed as context to the AI
function extractCreativeContext(plan) {
  return {
    campaign_name: plan.campaign_name,
    hypothesis: plan.hypothesis,
    rationale: plan.rationale,
    creative_direction: plan.creative_direction,
    ad_copy: { hooks: plan.ad_copy?.hooks, headlines: plan.ad_copy?.headlines, primary_text: plan.ad_copy?.primary_text },
    trust_builders: plan.trust_builders,
    learning_phase: plan.learning_phase,
    decision_whys: plan.decision_whys,
    kpis: plan.success_metrics?.kpis,
    scaling_notes: plan.scaling_notes,
    decision_framework: plan.decision_framework,
    audience_description: plan.audience?.description,
  };
}

export async function runRevisionController({
  controller, encoder, userMessage, intakeBulkAnswers, brandKit, businessProfile,
  supabase, userId, conversationId, conversation, userEmail, history,
  existingPlanId, existingPlanData, oldAnswers,
}) {
  const emitSSE = (event) => {
    try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch (_) {}
  };
  const safeEnqueue = (data) => {
    try { controller.enqueue(typeof data === "string" ? encoder.encode(data) : data); return true; } catch (_) { return false; }
  };

  emitSSE({ type: "user_message", message: userMessage });
  emitSSE({ type: "thinking", step: "Updating your plan..." });

  // 1. Diff
  const { additional_notes, ...coreAnswers } = intakeBulkAnswers;
  const diff = diffIntakeAnswers(oldAnswers, intakeBulkAnswers);

  // 1b. Recompute calibrated metrics from past campaigns (Phase 3, pass-through).
  // Computed for THIS revision only — never stored. Same logic as the first-time path.
  let calibratedMetrics = null;
  const pastCampaigns = coreAnswers.historical_data?.selectedCampaigns || [];
  if (pastCampaigns.length > 0 && Array.isArray(pastCampaigns) && pastCampaigns[0]?.insights) {
    try {
      const objectiveKey = coreAnswers.objective || "OUTCOME_LEADS";
      const rollup = rollupMetricsFromCampaigns({ campaigns: pastCampaigns, currentObjective: objectiveKey });
      calibratedMetrics = buildCalibratedMetricsPayload(rollup, "past_campaigns");
    } catch (err) {
      console.error("[Revision] calibration failed:", err.message);
    }
  }

  // 2. Patch deterministic fields
  const patchedPlan = patchPlanFromIntake(existingPlanData, coreAnswers, brandKit, businessProfile, { calibratedMetrics });

  // 3. Determine if AI call is needed
  const needsAI = diff.changed.length > 0 &&
    !(diff.categories.size === 1 && diff.categories.has("landing_page"));

  let finalPlan = patchedPlan;
  let tokens = { prompt: 0, completion: 0, total: 0 };

  if (needsAI) {
    try {
      const existingCreative = extractCreativeContext(existingPlanData);
      const answersContext = Object.entries(coreAnswers)
        .map(([q, a]) => `${q}: ${JSON.stringify(a)}`)
        .join("\n");
      const notesBlock = additional_notes ? `\nADDITIONAL NOTES: "${additional_notes}"` : "";

      // Conversation context (last 30 messages)
      let conversationContext = "";
      const relevant = (history || []).filter(m => m.content?.trim()).slice(-31, -1);
      if (relevant.length > 0) {
        conversationContext = `\n\nPRIOR CONVERSATION:\n${relevant.map(m => `${m.role === "user" ? "User" : "Blot"}: ${m.content}`).join("\n\n")}`;
      }

      const system = `You are Planner Blot revising an existing campaign plan. The user changed their intake answers.

WHAT CHANGED:
${diff.summary}

CURRENT PLAN CREATIVE FIELDS:
${JSON.stringify(existingCreative, null, 2)}

INTAKE ANSWERS:
${answersContext}${notesBlock}

Brand: ${brandKit?.business_name || "Unknown"}
Website: ${brandKit?.website_url || "Not provided"}${conversationContext}

UPDATED DETERMINISTIC CONTEXT (already computed, reference these exactly):
- Objective: ${patchedPlan.objective}, Budget: ${patchedPlan.budget_display}
- Target ROAS: ${patchedPlan.success_metrics?.target_roas || "N/A"}x
- Target CPA: ${patchedPlan.success_metrics?.target_cpa_cents ? "$" + (patchedPlan.success_metrics.target_cpa_cents / 100).toFixed(2) : "N/A"}
- Margin: ${patchedPlan.margin_percent || "N/A"}%
- Ad sets: ${patchedPlan.ad_sets?.length || 1}, Creative mix: ${patchedPlan.creative_mix?.hooks || 3} hooks / ${patchedPlan.creative_mix?.headlines || 3} headlines

Update the creative/strategic fields affected by the changes. Keep fields that aren't affected unchanged — don't regenerate for the sake of it. All copy must accurately reference the new values. No stale references.`;

      const result = await generateObjectWithFallback("fast", {
        schema: CREATIVE_SCHEMA,
        system,
        prompt: "Update the plan creative fields based on the changes described above.",
        maxTokens: 4000,
      });

      // Merge AI output onto patched plan
      const ai = result.object;
      finalPlan = {
        ...patchedPlan,
        campaign_name: ai.campaign_name,
        hypothesis: ai.hypothesis,
        rationale: ai.rationale,
        creative_direction: ai.creative_direction,
        ad_copy: { ...ai.ad_copy, ctas: patchedPlan.ad_copy?.ctas },
        trust_builders: ai.trust_builders,
        learning_phase: ai.learning_phase,
        decision_whys: ai.decision_whys,
        scaling_notes: ai.scaling_notes,
        decision_framework: ai.decision_framework,
        audience: { type: patchedPlan.audience?.type || "cold", description: ai.audience_description },
        success_metrics: { ...patchedPlan.success_metrics, kpis: ai.kpis },
      };

      const usage = result.usage;
      tokens = { prompt: usage?.promptTokens || 0, completion: usage?.completionTokens || 0, total: usage?.totalTokens || 0 };
    } catch (err) {
      console.error("[Revision] AI call failed, using patched plan:", err.message);
      // Fallback: patched plan with existing creative fields is still accurate deterministically
    }
  }

  // 4. Persist updated plan
  await supabase
    .from("campaign_plans")
    .update({ plan_data: finalPlan, viability: finalPlan.viability, updated_at: new Date().toISOString() })
    .eq("id", existingPlanId)
    .eq("user_id", userId);

  // 5. Emit SSE
  const planDocument = { plan_id: existingPlanId, plan_data: finalPlan };
  emitSSE({ type: "plan_document", data: planDocument });
  emitSSE({ type: "thinking_done" });

  const fullContent = diff.changed.length === 0
    ? "Your plan looks the same — no changes detected. Let me know if you'd like to adjust anything."
    : "Here's your updated plan — I've adjusted it based on your changes. Take a look and let me know if anything else needs tweaking.";
  emitSSE({ type: "chunk", content: fullContent });

  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

  const messageMetadata = { mode: "plan", plan_id: existingPlanId, plan_data: finalPlan };
  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: fullContent,
    tokens_prompt: tokens.prompt,
    tokens_completion: tokens.completion,
    tokens_total: tokens.total,
    created_at: new Date().toISOString(),
    metadata: messageMetadata,
  };

  try {
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`));
    controller.close();
  } catch (_) {}

  // Persist message in background
  supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: fullContent,
      tokens_prompt: tokens.prompt,
      tokens_completion: tokens.completion,
      tokens_total: tokens.total,
      metadata: messageMetadata,
    })
    .select().single()
    .then(({ error }) => { if (error) console.error("Failed to save revision message:", error); });

  // Update conversation metadata
  supabase
    .from("conversations")
    .update({
      total_tokens: (conversation.total_tokens || 0) + tokens.total,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .then(() => {});
}
