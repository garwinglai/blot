/**
 * runBatch — server-side per-angle generation loop.
 *
 * Triggered after the user verbally approves the angle proposal in chat
 * (no card surface — confirm_creative_plan tool calls startGeneration
 * directly). Loops over angles in the proposed_plan, generates each ad
 * sequentially within an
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

  // Persist the seeded blanks to the DB BEFORE the loop starts. Without
  // this, `applyGeneratedToDraft` calls `creatives.find(c => c.ad_index
  // === adIndex)` on the loaded-from-DB array, gets undefined, and bails
  // silently — every ad generation succeeds in-memory but never lands in
  // the DB. progress.completed still increments (it doesn't check the DB
  // write), so logs say "completed: 7" while creative_cohort_drafts.creatives
  // stays empty. The UI then flips to ready_for_edit with zero rows and
  // shows the empty hero state. Persisting the seed up-front makes the
  // per-ad write a real merge instead of a no-op.
  if (existing.length < seedCreatives.length) {
    await writeDraft(supabase, userId, planId, seedCreatives, locked_state);
    console.log("[creativePhase:runBatch] persisted seed rows", {
      plan_id: planId, seeded_count: seedCreatives.length,
    });
  }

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
      // Resume skip — already complete, just remember its opening line for diff.
      if (target.status === "complete") {
        const opening = extractOpening(target.copy?.primary_texts?.[0]?.text || "");
        if (opening) priorAdsInAngle.push({ opening });
        continue;
      }

      progress = { ...progress, current_angle: angle.label };
      await persistProgress(supabase, userId, planId, progress);

      // Single retry on failure. Per-ad generation can hit transient
      // schema-near-misses or provider hiccups; the second attempt at the
      // same prompt resolves most of them. Without retry, one bad roll
      // permanently leaves the row blank with no recovery — the symptom
      // the user reported as "ad 4 didn't land".
      const MAX_ATTEMPTS = 2;
      let generated = null;
      let attempt = 0;
      let lastError = null;
      const adStartedAt = Date.now();
      while (attempt < MAX_ATTEMPTS && !generated) {
        attempt++;
        try {
          console.log("[creativePhase:runBatch] generating ad", {
            plan_id: planId, ad_index: target.ad_index, angle: angle.label,
            prior_hooks_in_angle: priorAdsInAngle.length,
            attempt,
          });
          generated = await generateSingleAd({
            ctx, angle, adIndex: target.ad_index, priorAdsInAngle,
          });
          console.log("[creativePhase:runBatch] ad generated", {
            plan_id: planId, ad_index: target.ad_index,
            ms: Date.now() - adStartedAt,
            opening_preview: extractOpening(generated.primary_text).slice(0, 60),
            cta: generated.cta || null,
            attempt,
          });
        } catch (err) {
          lastError = err;
          console.warn("[creativePhase:runBatch] generation_attempt_failed", {
            plan_id: planId, ad_index: target.ad_index,
            attempt, max_attempts: MAX_ATTEMPTS,
            ms: Date.now() - adStartedAt, err: err.message,
          });
        }
      }
      if (!generated) {
        console.error("[creativePhase:runBatch] generation_failed_after_retries", {
          plan_id: planId, ad_index: target.ad_index,
          attempts: MAX_ATTEMPTS, total_ms: Date.now() - adStartedAt,
          err: lastError?.message,
        });
        continue;
      }

      await applyGeneratedToDraft({
        supabase, userId, planId, adIndex: target.ad_index,
        generated, assetMapping: proposed.asset_mapping,
      });

      progress = { ...progress, completed: progress.completed + 1 };
      await persistProgress(supabase, userId, planId, progress);
      // Subsequent ads in this angle differentiate against the OPENING of
      // each prior ad's primary_text — first sentence-ish. Hook used to
      // play this role; with hook gone, the opening line is the closest
      // proxy for "what the user reads first when this ad appears."
      priorAdsInAngle.push({ opening: extractOpening(generated.primary_text) });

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

  // Slot-architecture v1: the body comes as a structured breakdown
  // (primary_text_breakdown) and a derived joined string (primary_text).
  // We persist BOTH onto the cohort row:
  //   - primary_text → copy.primary_texts[0].text (what bridge + Meta push read)
  //   - primary_text_breakdown → creative.primary_text_breakdown (preserved for
  //     future per-slot regen + optional visible slot editor)
  //   - framework_id → creative.framework_id (so per-slot regen knows which
  //     slot list applies)
  // primary_text_short (when present) goes to primary_texts[1] — Meta DCO
  // treats it as a second body candidate to A/B against the long body.
  const headline = generated.headline || "";
  const primaryText = generated.primary_text || "";
  const primaryTextShort = generated.primary_text_short || "";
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
    if (primaryTextShort) primaryTexts.push({ text: primaryTextShort, length: primaryTextShort.length });
    const newCopy = {
      primary_texts: primaryTexts,
      headlines: headline ? [{ text: headline, length: headline.length }] : [],
      descriptions: description ? [{ text: description, length: description.length }] : [],
    };
    next = applyRowUpdate(next, "copy", newCopy);
    // Persist the slot structure alongside the flat copy. Hidden in the
    // editor today (per design decision 2026-05-26) but available for
    // per-slot regen, visible slot editor in v2, and traceability when
    // analyzing why an ad won/lost.
    next.primary_text_breakdown = breakdown;
    next.framework_id = frameworkId;
  }
  if (!locks.asset) {
    const mapped = (assetMapping || []).find((m) => m.ad_index === adIndex);
    if (mapped?.asset_id) next = applyRowUpdate(next, "asset", mapped.asset_id);
  }

  // Clear any stale variants pool and legacy hook field from prior
  // generations on the same row (resume scenarios where the row was
  // written by the old variant-based + hook pipeline).
  next.variants = null;
  next.hook = null;

  const merged = creatives.map((c) => (c.ad_index === adIndex ? next : c));
  await writeDraft(supabase, userId, planId, reconcileStatuses(merged), locked_state);
}

// Pull the opening of a primary_text — first sentence or first 80 chars,
// whichever is shorter. Used as the "what the user reads first when this
// ad appears" signal that the differentiation prompt anchors on.
function extractOpening(primaryText) {
  if (typeof primaryText !== "string") return "";
  const trimmed = primaryText.trim();
  if (!trimmed) return "";
  const firstSentenceMatch = trimmed.match(/^([^.!?]{1,200}[.!?])/);
  const candidate = firstSentenceMatch ? firstSentenceMatch[1].trim() : trimmed;
  return candidate.length > 80 ? `${candidate.slice(0, 77).trimEnd()}…` : candidate;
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
