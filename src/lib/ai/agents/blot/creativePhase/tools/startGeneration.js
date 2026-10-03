/**
 * Hand a draft's ads to the background build: flip the phase to generating, and runGeneration
 * (driven by the page while it is open, and the cron after) does the work. The page shows the
 * generating panel and pauses editing for as long as it runs.
 *
 * `only`: the ad indexes this build is for, when it is not every open ad (an idea picked for one
 * added ad builds that ad, not the cohort's other open boxes).
 */
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { PHASE_STATUSES } from "../phaseState";
import { patchPhaseState } from "./sharedHelpers";

/** @returns {Promise<number>} how many ads the build will work */
export async function startGeneration(supabase, userId, planId, { creatives = [], only = null, styleNote = null } = {}) {
  const inBuild = (c) => !Array.isArray(only) || only.includes(c?.ad_index);
  const open = creatives.filter((c) => deriveStatus(c) !== "complete" && inBuild(c));
  await patchPhaseState(supabase, userId, planId, {
    status: PHASE_STATUSES.GENERATING,
    // Clear a Stop from a previous run, else this build cancels itself.
    canceled_at: null,
    // Fresh build: forget an earlier build's failed attempts, and hand the
    // user's look note to whichever run ends up doing the work.
    barren_attempts: 0,
    generation_lease: null,
    generation_style_note: styleNote || null,
    generation_only_ad_indexes: Array.isArray(only) ? only : null,
    generation_progress: {
      total: Array.isArray(only) ? open.length : creatives.length,
      completed: Array.isArray(only) ? 0 : creatives.length - open.length,
      current_angle: null,
      started_at: new Date().toISOString(),
    },
  });
  return open.length;
}
