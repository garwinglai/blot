/**
 * runBatch — server-side whole-cohort generation.
 *
 * Triggered after the user verbally approves the angle proposal in chat
 * (confirm_creative_plan → startGeneration → here, in the background).
 *
 * ## One call for the whole set (2026-05-27)
 *
 * Previously this looped angle-by-angle, ad-by-ad, with one LLM call per ad.
 * That was slow (N sequential calls) AND produced duplicate headlines/hooks,
 * because each per-ad call was blind to the other ads — it only saw the
 * opening line of prior ads in the same angle. Now a single generateCohort
 * call writes the entire set in one pass under a hard distinctiveness
 * constraint, then we write all ads to creative_cohort_drafts in one upsert.
 * Both problems are solved at the source: one brain sees every headline as
 * it's written, and there's one call instead of N.
 *
 * Idempotency: if every seeded row is already complete (a re-invoke of the
 * same approved plan), we skip generation and just flip to ready_for_edit.
 * A status flip away from "generating" before the call causes a clean abort.
 */

import {
  applyRowUpdate, makeBlankCreative, reconcileStatuses,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateCohort } from "./generateCohort";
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

  // Seed blank rows (one per ad) and persist them before generating, so the
  // post-generation merge has rows to patch.
  const { creatives: existing, locked_state } = await loadDraft(supabase, userId, planId);
  const planLandingUrl = getPlanLandingUrl(plan?.plan_data) || null;
  const seedCreatives = ensureSeed(existing, proposed, planLandingUrl);
  const totalAds = seedCreatives.length;
  const alreadyComplete = seedCreatives.filter((c) => c.status === "complete").length;
  console.log("[creativePhase:runBatch] starting", {
    plan_id: planId, batch_id: batchId, total_ads: totalAds,
    angle_count: proposed.angles?.length || 0, already_complete: alreadyComplete,
  });

  if (existing.length < seedCreatives.length) {
    await writeDraft(supabase, userId, planId, seedCreatives, locked_state);
  }

  let progress = phase.generation_progress?.batch_id === batchId
    ? phase.generation_progress
    : { batch_id: batchId, total: totalAds, completed: 0, current_angle: null, started_at: new Date().toISOString() };
  await persistProgress(supabase, userId, planId, progress);

  // Idempotent re-invoke: nothing left to generate.
  if (alreadyComplete >= totalAds && totalAds > 0) {
    console.log("[creativePhase:runBatch] all ads already complete — flipping to ready_for_edit", { plan_id: planId });
    await persistPhaseStatus(supabase, userId, planId, PHASE_STATUSES.READY_FOR_EDIT, progress);
    await insertCompletionMessage({ supabase, planId, completed: totalAds, angleCount: (proposed.angles || []).length });
    return { ok: true, completed: totalAds, total: totalAds };
  }

  // Build context once for the whole cohort.
  const ctx = await buildCreativePhaseContext({ supabase, userId, brandKit, plan, product, proposed: null });

  // One target per seeded ad, in cohort order.
  const targets = seedCreatives.map((c) => ({ ad_index: c.ad_index, angle_label: c.angle?.label }));

  // Single retry on whole-batch failure (transient provider hiccup or a
  // schema near-miss the repair pass can't fix). The second attempt at the
  // same prompt resolves most of them.
  const MAX_ATTEMPTS = 2;
  let result = null;
  let lastError = null;
  let attempt = 0;
  const startedAt = Date.now();
  while (attempt < MAX_ATTEMPTS && !result) {
    attempt++;
    // Abort if the user/state moved on between attempts.
    const { phase: curPhase } = await readPhaseStateOnly(supabase, userId, planId);
    if (curPhase.status !== PHASE_STATUSES.GENERATING) {
      return { aborted: true, reason: "status_flipped", completed: progress.completed };
    }
    try {
      console.log("[creativePhase:runBatch] generating cohort", {
        plan_id: planId, target_count: targets.length, attempt,
      });
      const out = await generateCohort({ ctx, angles: proposed.angles || [], targets });
      if (!out.ads?.length) throw new Error("cohort_empty");
      result = out;
      console.log("[creativePhase:runBatch] cohort generated", {
        plan_id: planId, ads_returned: out.ads.length, target_count: targets.length,
        ms: Date.now() - startedAt, attempt,
      });
    } catch (err) {
      lastError = err;
      console.warn("[creativePhase:runBatch] cohort_attempt_failed", {
        plan_id: planId, attempt, max_attempts: MAX_ATTEMPTS,
        ms: Date.now() - startedAt, err: err.message,
      });
    }
  }

  if (!result) {
    console.error("[creativePhase:runBatch] cohort_failed_after_retries", {
      plan_id: planId, attempts: MAX_ATTEMPTS, total_ms: Date.now() - startedAt,
      err: lastError?.message,
    });
    // Leave phase in "generating" so a manual re-invoke can retry. Don't
    // flip to ready_for_edit with empty rows.
    return { ok: false, error: lastError?.message || "cohort_failed" };
  }

  const completed = await applyCohortToDraft({
    supabase, userId, planId, generatedAds: result.ads, assetMapping: proposed.asset_mapping,
  });

  progress = { ...progress, completed, current_angle: null };
  if (emitSSE) emitSSE({ type: "cohort_generated", progress });

  await persistPhaseStatus(supabase, userId, planId, PHASE_STATUSES.READY_FOR_EDIT, progress);
  console.log("[creativePhase:runBatch] done", {
    plan_id: planId, batch_id: batchId, completed, total: totalAds,
    phase_status: PHASE_STATUSES.READY_FOR_EDIT,
  });

  await insertCompletionMessage({
    supabase, planId, completed, angleCount: (proposed.angles || []).length,
  });

  return { ok: true, completed, total: totalAds };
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

function ensureSeed(existing, proposed, planLandingUrl = null) {
  if (existing.length >= (proposed.ad_count || 0)) return existing;
  const seeded = [];
  let idx = 0;
  for (const angle of proposed.angles || []) {
    for (let i = 0; i < (angle.ad_count_in_angle || 0); i++) {
      const blank = makeBlankCreative({
        ad_index: idx,
        ad_set_role: "cold",
        landing_url: planLandingUrl,
      });
      // Carry the full strategy steering onto the row. Whole-cohort generation
      // reads angles from proposed_plan, but single-ad regeneration reads the
      // angle off THIS row — dropping these fields silently strips a regen of
      // its buyer_reason / angle_strategy / framework guidance.
      blank.angle = {
        label: angle.label,
        framework: angle.framework,
        awareness_level: angle.awareness_level,
        angle_strategy: angle.angle_strategy,
        headline_strategy: angle.headline_strategy,
        body_framework: angle.body_framework,
        buyer_reason: angle.buyer_reason,
      };
      seeded.push(blank);
      idx++;
    }
  }
  return seeded;
}

/**
 * Merge the whole generated cohort onto the seeded rows in ONE load+write.
 * Each generated ad maps to its row by ad_index. Respects per-ad locks
 * (none exist at generation time, but the merge stays lock-safe so a
 * manual re-run after edits won't clobber locked fields). Returns the
 * count of rows that received a generated ad.
 */
async function applyCohortToDraft({ supabase, userId, planId, generatedAds, assetMapping }) {
  const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
  const byIndex = new Map((generatedAds || []).map((g) => [g.ad_index, g]));

  const merged = creatives.map((c) => {
    const generated = byIndex.get(c.ad_index);
    if (!generated) return c;
    const locks = locked_state?.[String(c.ad_index)] || {};
    return mergeGeneratedIntoRow(c, generated, locks, assetMapping);
  });

  await writeDraft(supabase, userId, planId, reconcileStatuses(merged), locked_state);

  const applied = creatives.filter((c) => byIndex.has(c.ad_index)).length;
  if (applied < creatives.length) {
    console.warn("[creativePhase:runBatch] cohort returned fewer ads than targets", {
      plan_id: planId, applied, total: creatives.length,
    });
  }
  return applied;
}

/**
 * Pure: patch one generated ad's unlocked fields onto a cohort row.
 * Slot-architecture v1 — primary_text → copy.primary_texts[0], breakdown +
 * framework_id preserved for per-slot regen.
 */
function mergeGeneratedIntoRow(target, generated, locks, assetMapping) {
  const headline = generated.headline || "";
  const primaryText = generated.primary_text || "";
  const description = generated.description || "";
  const cta = generated.cta || null;
  const breakdown = Array.isArray(generated.primary_text_breakdown)
    ? generated.primary_text_breakdown
    : null;
  const frameworkId = generated.framework_id || null;

  let next = { ...target };
  if (!locks.cta && cta) next = applyRowUpdate(next, "cta", cta);
  if (!locks.copy) {
    const primaryTexts = [];
    if (primaryText) primaryTexts.push({ text: primaryText, length: primaryText.length });
    const newCopy = {
      primary_texts: primaryTexts,
      headlines: headline ? [{ text: headline, length: headline.length }] : [],
      descriptions: description ? [{ text: description, length: description.length }] : [],
    };
    next = applyRowUpdate(next, "copy", newCopy);
    next.primary_text_breakdown = breakdown;
    next.framework_id = frameworkId;
  }
  if (!locks.asset) {
    const mapped = (assetMapping || []).find((m) => m.ad_index === target.ad_index);
    if (mapped?.asset_id) next = applyRowUpdate(next, "asset", mapped.asset_id);
  }

  // Clear stale fields from prior (variant-based + hook) generations.
  next.variants = null;
  next.hook = null;
  return next;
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
