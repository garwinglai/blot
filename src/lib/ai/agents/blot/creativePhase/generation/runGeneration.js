/**
 * runGeneration — the one owner of a creative build.
 *
 * Every path that builds a cohort goes through here: the browser kicking a build
 * it can see is pending, and the cron sweeping builds nobody is watching. Both
 * call this; it decides whether there is work, whether it may take it, does it,
 * and settles the draft. Having exactly one implementation is the point — the
 * bug this replaces existed because "kick off a build" was open-coded as a
 * detached promise in two places, with no owner and no way to notice it died.
 *
 * Contract, in order:
 *   1. Only acts on a draft in `generating`. Anything else is already settled.
 *   2. Takes the lease, or defers to whoever holds a live one.
 *   3. Builds, heartbeating between ads so its liveness is provable.
 *   4. Settles — or deliberately does not, when more runs are needed.
 *
 * ON PARTIAL RUNS. A cohort larger than one function invocation can hold is
 * normal, not broken. When boxes remain and the run made progress, this leaves
 * the draft in `generating` and returns `incomplete: true`. The caller kicks
 * again and the next run picks up the open boxes. That is what removes Vercel's
 * 300s ceiling as a correctness problem rather than merely making it less likely
 * to bite. Progress is what distinguishes chaining from thrashing: runs that
 * build nothing are counted, and after MAX_BARREN_ATTEMPTS the build settles
 * with an honest message instead of looping forever.
 */

import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPhaseState, PHASE_STATUSES } from "../phaseState";
import { loadDraft, patchPhaseState } from "../tools/sharedHelpers";
import { buildCohortCreatives } from "./buildCohortCreatives";
import { insertCompletionMessage } from "../tools/generateRemainingCreatives";
import {
  acquireLease, releaseLease, heartbeat, holdsLease, recordRunOutcome, MAX_BARREN_ATTEMPTS,
} from "./generationLease";
import { logEvent } from "@/lib/utils/eventLog";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";

/**
 * ⚠️ NO AD STARTS THAT CANNOT FINISH IN THIS INVOCATION (pre-launch audit 2026-10-11). Vercel stops a
 * function at 300s; an ad still drawing then is lost after its credits were reserved, and its lease
 * hangs until stale. An ad gets up to RENDER_BUDGET_MS (190s) to draw, so none starts past
 * LAST_START_MS into the invocation: the run hands over as `incomplete` and the next one carries on.
 */
const LAST_START_MS = 90000;

/**
 * @param {{ startedAt?: number }} args startedAt: when the function invocation began (a cron runs
 *   more than one build per invocation), so the clock is the function's, not this build's.
 * @returns {Promise<{status: string, filled?: number, incomplete?: boolean, reason?: string}>}
 *   status is one of: idle | held | exhausted | canceled | preempted | done | incomplete
 */
export async function runGeneration({ supabase, userId, planId, ownerId = null, startedAt = Date.now() }) {
  const owner = ownerId || `run_${crypto.randomUUID()}`;

  const { locked_state } = await loadDraft(supabase, userId, planId);
  const phase = getPhaseState(locked_state);
  if (phase.status !== PHASE_STATUSES.GENERATING) return { status: "idle" };

  const lease = await acquireLease({ supabase, userId, planId, ownerId: owner });
  if (!lease.ok) {
    // "exhausted" means this build already failed to produce anything several
    // times over. Settle it so the draft stops advertising work in progress that
    // is never going to arrive — the exact stuck state this system exists to
    // prevent, just reached by repeated failure instead of by a dead instance.
    if (lease.reason === "exhausted") {
      await settleFailed({ supabase, userId, planId });
      return { status: "exhausted" };
    }
    return { status: "held" };
  }

  if (lease.took_over_from) {
    await logEvent({
      level: "warn",
      source: "creative-build",
      eventType: "cohort.lease_taken_over",
      message: `Build for plan ${planId} was taken over from a dead run`,
      context: { plan_id: planId, previous_owner: lease.took_over_from, new_owner: owner },
      userId,
    }).catch(() => {});
  }

  try {
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", planId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!plan) return { status: "idle", reason: "plan_not_found" };

    const res = await buildCohortCreatives({
      ctx: { imageModel: null, userId, supabase },
      supabase,
      userId,
      planId,
      plan,
      product: getPlanProductForCreative(plan?.plan_data),
      onlyAdIndexes: phase.generation_only_ad_indexes,
      shouldContinue: async () => (Date.now() - startedAt > LAST_START_MS
        ? { ok: false, reason: "out_of_time" }
        : heartbeat({ supabase, userId, planId, ownerId: owner })),
      canBind: () => holdsLease({ supabase, userId, planId, ownerId: owner }),
    });

    // Someone else owns this build now. Say nothing and touch nothing — the
    // current owner is mid-flight and will settle it.
    if (res?.abortReason === "lost_lease") return { status: "preempted" };

    // The owner pressed Stop. The cancel route already chose and wrote the
    // settled status; announcing is all that's left.
    // Out of this invocation's time (LAST_START_MS): what it built is saved, the lease is released
    // below, and the next run builds the rest. Not a Stop, so no message; counted for progress
    // like any pass, so a run that keeps building nothing still settles.
    const outOfTime = res?.abortReason === "out_of_time";
    if (res?.canceled && !outOfTime) {
      // Same whole-campaign count as the settled path below: an owner who stops a
      // build on its third pass has more ads than that pass filled, and telling them
      // otherwise makes a Stop look like a loss.
      const { creatives: onStop } = await loadDraft(supabase, userId, planId);
      await insertCompletionMessage({
        supabase,
        planId,
        filled: (onStop || []).filter((c) => deriveStatus(c) === "complete").length,
        requested: (onStop || []).length,
        canceled: true,
      });
      return { status: "canceled", filled: res.filled || 0 };
    }

    const barren = await recordRunOutcome({ supabase, userId, planId, filled: res?.filled || 0 });

    const { creatives } = await loadDraft(supabase, userId, planId);
    const stillOpen = (creatives || []).filter((c) => deriveStatus(c) !== "complete").length;
    // ⚠️ THE COMPLETION MESSAGE COUNTS THE WHOLE CAMPAIGN, NOT THIS PASS.
    // `res.filled` is what THIS run filled, and a build runs in several passes (see
    // the `incomplete` return just below). Reporting the pass count told an owner
    // "Done — I built the 1 ad" on 2026-09-09 after a clean three-ad build, because
    // the last pass happened to fill one. It undercounts the campaign at the exact
    // moment the owner is deciding whether the build worked, and the sentence even
    // reads broken ("the 1 ad ... they're"), which makes it look like a crash.
    const builtTotal = (creatives || []).filter((c) => deriveStatus(c) === "complete").length;
    const requestedTotal = (creatives || []).length;

    // More to build, credits permitting, and this run is still making headway.
    // Leave the draft generating and let the caller come back for another pass.
    if (stillOpen > 0 && !res?.outOfCredits && barren < MAX_BARREN_ATTEMPTS) {
      return { status: "incomplete", incomplete: true, filled: res?.filled || 0, remaining: stillOpen, ...(outOfTime && { reason: "out_of_time" }) };
    }

    await patchPhaseState(supabase, userId, planId, {
      status: PHASE_STATUSES.READY_FOR_EDIT,
      barren_attempts: 0,
    });
    await insertCompletionMessage({
      supabase,
      planId,
      filled: builtTotal,
      requested: requestedTotal,
      outOfCredits: !!res?.outOfCredits,
    });
    return { status: "done", filled: res?.filled || 0 };
  } finally {
    await releaseLease({ supabase, userId, planId, ownerId: owner }).catch(() => {});
  }
}

/**
 * A build that cannot make progress. Unlock the draft and say so plainly, rather
 * than leaving the owner watching a spinner for work that will never land.
 */
async function settleFailed({ supabase, userId, planId }) {
  const { creatives } = await loadDraft(supabase, userId, planId);
  const built = (creatives || []).filter((c) => deriveStatus(c) === "complete").length;
  await patchPhaseState(supabase, userId, planId, {
    status: built > 0 ? PHASE_STATUSES.READY_FOR_EDIT : PHASE_STATUSES.DISCUSSING,
    generation_lease: null,
    barren_attempts: 0,
  });
  await insertCompletionMessage({
    supabase, planId, filled: built, requested: (creatives || []).length,
  });
  await logEvent({
    level: "error",
    source: "creative-build",
    eventType: "cohort.build_abandoned",
    message: `Build for plan ${planId} gave up after ${MAX_BARREN_ATTEMPTS} runs with no progress`,
    context: { plan_id: planId, built, total: (creatives || []).length },
    userId,
  }).catch(() => {});
}
