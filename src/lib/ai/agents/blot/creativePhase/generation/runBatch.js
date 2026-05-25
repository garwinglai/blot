/**
 * runBatch — server-side per-angle generation loop.
 *
 * Triggered after the user approves CreativePlanApprovalCard. Loops over
 * angles in the proposed_plan, generates each ad sequentially within an
 * angle (so subsequent ads can differentiate from prior ones), writes each
 * completed ad into creative_cohort_drafts, and emits SSE events the form
 * picks up to stream-fill.
 *
 * Idempotency via batch_id stored on phase_state.generation_progress. If
 * the same batch_id is invoked twice (resume), the loop skips already-
 * completed ad_indices. A status flip away from "generating" mid-loop
 * causes a clean self-abort on the next iteration.
 */

import {
  applyRowUpdate, makeBlankCreative, reconcileStatuses,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateSingleAd } from "./generateSingleAd";
import { loadDraft, writeDraft, readPhaseStateOnly } from "../tools/sharedHelpers";
import { setPhaseState, PHASE_STATUSES } from "../phaseState";

export async function runBatch({ supabase, userId, planId, batchId, brandKit, plan, product, emitSSE }) {
  console.log("[creativePhase:runBatch] entry", { plan_id: planId, batch_id: batchId });
  const { phase } = await readPhaseStateOnly(supabase, userId, planId);
  if (phase.status !== PHASE_STATUSES.GENERATING) {
    console.warn("[creativePhase:runBatch] aborted — not in generating status", {
      plan_id: planId, actual_status: phase.status,
    });
    return { aborted: true, reason: "not_in_generating_status" };
  }
  const proposed = phase.proposed_plan;
  if (!proposed) {
    console.warn("[creativePhase:runBatch] aborted — no proposed_plan", { plan_id: planId });
    return { aborted: true, reason: "no_proposed_plan" };
  }

  // Resume support: load existing creatives and skip ads already complete.
  const { creatives: existing, locked_state } = await loadDraft(supabase, userId, planId);
  const seedCreatives = ensureSeed(existing, proposed);
  const totalAds = seedCreatives.length;
  console.log("[creativePhase:runBatch] starting loop", {
    plan_id: planId, batch_id: batchId, total_ads: totalAds,
    angle_count: proposed.angles?.length || 0,
    already_complete: existing.filter((c) => c.status === "complete").length,
  });

  // Update progress: started.
  let progress = phase.generation_progress?.batch_id === batchId
    ? phase.generation_progress
    : { batch_id: batchId, total: totalAds, completed: 0, current_angle: null, started_at: new Date().toISOString() };
  await persistProgress(supabase, userId, planId, progress);

  const ctxByAngleLabel = new Map();

  // Loop angles → ads-in-angle. Pass prior ads' hooks for differentiation.
  for (const angle of proposed.angles || []) {
    const adsForAngle = seedCreatives
      .filter((c) => c.angle?.label === angle.label)
      .sort((a, b) => a.ad_index - b.ad_index);

    if (!ctxByAngleLabel.has(angle.label)) {
      ctxByAngleLabel.set(angle.label,
        await buildCreativePhaseContext({ supabase, userId, brandKit, plan, product, proposed: null }),
      );
    }
    const ctx = ctxByAngleLabel.get(angle.label);

    const priorAdsInAngle = [];
    for (const target of adsForAngle) {
      // Mid-loop abort check.
      const { phase: curPhase } = await readPhaseStateOnly(supabase, userId, planId);
      if (curPhase.status !== PHASE_STATUSES.GENERATING) {
        return { aborted: true, reason: "status_flipped", completed: progress.completed };
      }
      // Resume skip — already complete, just remember its hook for diff.
      if (target.status === "complete" && target.hook) {
        priorAdsInAngle.push({ hook: target.hook });
        continue;
      }

      progress = { ...progress, current_angle: angle.label };
      await persistProgress(supabase, userId, planId, progress);

      const adStartedAt = Date.now();
      let generated;
      try {
        console.log("[creativePhase:runBatch] generating ad", {
          plan_id: planId, ad_index: target.ad_index, angle: angle.label,
          prior_hooks_in_angle: priorAdsInAngle.length,
        });
        generated = await generateSingleAd({
          ctx, angle, adIndex: target.ad_index, priorAdsInAngle,
        });
        console.log("[creativePhase:runBatch] ad generated", {
          plan_id: planId, ad_index: target.ad_index,
          ms: Date.now() - adStartedAt,
          hook_preview: generated.hook?.slice(0, 60),
          cta: generated.cta,
        });
      } catch (err) {
        console.warn("[creativePhase:runBatch] generation_failed", {
          plan_id: planId, ad_index: target.ad_index, ms: Date.now() - adStartedAt, err: err.message,
        });
        continue;
      }

      await applyGeneratedToDraft({
        supabase, userId, planId, adIndex: target.ad_index,
        generated, assetMapping: proposed.asset_mapping,
      });

      progress = { ...progress, completed: progress.completed + 1 };
      await persistProgress(supabase, userId, planId, progress);
      priorAdsInAngle.push({ hook: generated.hook });

      if (emitSSE) {
        emitSSE({ type: "creative_generated", ad_index: target.ad_index, progress });
      }
    }
  }

  // Flip to ready_for_edit.
  await persistPhaseStatus(supabase, userId, planId, PHASE_STATUSES.READY_FOR_EDIT, progress);
  console.log("[creativePhase:runBatch] done", {
    plan_id: planId, batch_id: batchId,
    completed: progress.completed, total: progress.total,
    phase_status: PHASE_STATUSES.READY_FOR_EDIT,
  });

  // Insert a system-authored assistant message so the user sees Blot
  // announce completion in chat — "ads are ready, click any to refine."
  // Uses the conversation_id stored on the plan row. Best-effort: a
  // missing conversation_id or insert failure logs but doesn't break
  // generation (the cohort_drafts row is the source of truth either way).
  await insertCompletionMessage({
    supabase, planId, completed: progress.completed,
    angleCount: (proposed.angles || []).length,
  });

  return { ok: true, completed: progress.completed, total: progress.total };
}

async function insertCompletionMessage({ supabase, planId, completed, angleCount }) {
  try {
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("conversation_id")
      .eq("id", planId)
      .maybeSingle();
    const conversationId = plan?.conversation_id || null;
    if (!conversationId) {
      console.warn("[creativePhase:runBatch] no conversation_id on plan — skipping completion message", { plan_id: planId });
      return;
    }
    const adWord = completed === 1 ? "ad" : "ads";
    const angleWord = angleCount === 1 ? "angle" : "angles";
    const content = `Done — your ${completed} ${adWord} across ${angleCount} ${angleWord} are loaded in the editor on the left. Click any ad to review or refine it with me. When you're ready, approve them and push to Meta.`;
    const { error } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        content,
        metadata: { mode: "build", system_inserted: "creative_generation_complete" },
      });
    if (error) {
      console.warn("[creativePhase:runBatch] completion message insert failed", { plan_id: planId, error: error.message });
      return;
    }
    console.log("[creativePhase:runBatch] inserted completion message", { plan_id: planId, conversation_id: conversationId });
  } catch (err) {
    console.warn("[creativePhase:runBatch] completion message threw", { plan_id: planId, error: err?.message });
  }
}

function ensureSeed(existing, proposed) {
  if (existing.length >= (proposed.ad_count || 0)) return existing;
  // Build blanks per angle in proposed order.
  const seeded = [];
  let idx = 0;
  for (const angle of proposed.angles || []) {
    for (let i = 0; i < (angle.ad_count_in_angle || 0); i++) {
      const blank = makeBlankCreative({ ad_index: idx, ad_set_role: "cold" });
      blank.angle = { label: angle.label, framework: angle.framework, awareness_level: angle.awareness_level };
      seeded.push(blank);
      idx++;
    }
  }
  return seeded;
}

async function applyGeneratedToDraft({ supabase, userId, planId, adIndex, generated, assetMapping }) {
  const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
  const target = creatives.find((c) => c.ad_index === adIndex);
  if (!target) return;

  const locks = locked_state?.[String(adIndex)] || {};
  let next = { ...target };
  if (!locks.hook) next = applyRowUpdate(next, "hook", generated.hook);
  if (!locks.cta) next = applyRowUpdate(next, "cta", generated.cta);
  if (!locks.copy) {
    const newCopy = {
      primary_texts: (generated.primary_texts || []).map((text) => ({ text, length: text.length })),
      headlines: [{ text: generated.headline, length: generated.headline.length }],
      descriptions: generated.description ? [{ text: generated.description, length: generated.description.length }] : [],
    };
    next = applyRowUpdate(next, "copy", newCopy);
  }
  if (!locks.asset) {
    const mapped = (assetMapping || []).find((m) => m.ad_index === adIndex);
    if (mapped?.asset_id) next = applyRowUpdate(next, "asset", mapped.asset_id);
  }

  const merged = creatives.map((c) => (c.ad_index === adIndex ? next : c));
  await writeDraft(supabase, userId, planId, reconcileStatuses(merged), locked_state);
}

async function persistProgress(supabase, userId, planId, progress) {
  const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
  const nextLocks = setPhaseState(locked_state, { generation_progress: progress });
  await writeDraft(supabase, userId, planId, creatives, nextLocks);
}

async function persistPhaseStatus(supabase, userId, planId, status, progress) {
  const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
  const nextLocks = setPhaseState(locked_state, { status, generation_progress: progress });
  await writeDraft(supabase, userId, planId, creatives, nextLocks);
}
