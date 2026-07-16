/**
 * runCreativeBridge — the shared "cohort → Meta rows" gate + bridge.
 *
 * The chat editor's source of truth is creative_cohort_drafts. Before a plan
 * can go to Meta, those drafts must be (a) complete and (b) synthesized into the
 * creative_experiments + generated_ads rows the Meta push pipeline reads. That
 * gate-then-bridge step used to live only in /approve-creatives.
 *
 * The wizard collapse (BLOT-GENERIC-STRATEGIST-PLAN.md §4.5) removed the separate
 * "approve creatives" wizard step (and its route): the plan is a single live
 * panel that goes draft → pushed, and /push itself ensures the bridge has run
 * from the CURRENT cohort by calling this function right before the Meta push.
 * Kept as its own module so the gate logic is unit-testable in isolation from
 * the streaming push route.
 *
 * This function is deterministic DB work only: NO LLM call, NO status write.
 * The v5 angle-attribution backfill (which may call an LLM) and the status
 * transition stay in the callers, so this stays cheap to run inline on push.
 *
 * persistBridge is idempotent — it wipes prior experiments/generated_ads for the
 * plan and rebuilds from the cohort — so re-running on push (after a finalize, or
 * after the user edited a hook) always pushes the current creatives. The assets
 * (Fal images) are already generated in chat and referenced by the cohort; the
 * bridge only rebuilds the row scaffolding, so re-running is cheap and spends no
 * Fal credits.
 *
 * @returns {Promise<{ok: boolean, httpStatus: number, error?: string,
 *   incomplete_ad_indices?: number[], bridged?: {experiment_count: number, ad_count: number},
 *   creatives?: object[]}>} On success, `creatives` is the completed cohort
 *   (callers use it for v5 angle-attribution backfill).
 */

import { deriveStatus } from "./cohortDraftShape";
import { persistBridge } from "./bridgeToExperiments";

export async function runCreativeBridge({ supabase, userId, planId }) {
  const { data: draft } = await supabase
    .from("creative_cohort_drafts")
    .select("creatives")
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .maybeSingle();

  const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];
  if (creatives.length === 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: "No creatives drafted yet. Chat with Blot to build at least one ad before launching.",
    };
  }

  const incomplete = creatives.filter((c) => deriveStatus(c) !== "complete");
  if (incomplete.length > 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: `${incomplete.length} ad(s) still need work. Finish them with Blot in chat before launching.`,
      incomplete_ad_indices: incomplete.map((c) => c.ad_index),
    };
  }

  // The bridge needs the plan's ad sets to key each ad to its Meta ad set
  // (getCreativeAdSetIndex). Fetch plan_data alongside the cohort — a null here
  // degrades safely to the single consolidated ad set (index 0).
  const { data: planRow } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  const planData = planRow?.plan_data || null;

  let bridged;
  try {
    bridged = await persistBridge({ supabase, userId, planId, creatives, planData });
  } catch (bridgeErr) {
    console.error("[runCreativeBridge:bridge]", bridgeErr);
    return {
      ok: false,
      httpStatus: 500,
      error: `Failed to build Meta rows from cohort: ${bridgeErr.message}`,
    };
  }

  if (bridged.ad_count === 0) {
    return {
      ok: false,
      httpStatus: 422,
      error: "Bridge produced no ads — every cohort row must have an asset assigned.",
    };
  }

  return { ok: true, httpStatus: 200, bridged, creatives };
}
