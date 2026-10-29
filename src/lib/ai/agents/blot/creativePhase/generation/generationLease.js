/**
 * The generation lease — who currently owns building a plan's creatives.
 *
 * WHY THIS EXISTS. The creative build used to run as a detached promise
 * (`Promise.resolve().then(...)`) kicked from inside a chat turn. Nothing
 * awaited it and nothing kept it alive, so the instant the chat response ended
 * or the browser disconnected, Vercel reclaimed the instance and the build died
 * mid-await — no error, no log, no status change. The draft sat on `generating`
 * forever with editing locked and nothing left to finish it. Detached work on
 * serverless has no owner, and unowned work is work that silently stops.
 *
 * The fix is to give every build an owner that is provably alive. A run holds a
 * lease and heartbeats while it works. If it dies, the heartbeat stops, the
 * lease goes stale, and the next trigger (the browser polling, or the cron when
 * nobody is watching) takes over. Because buildCohortCreatives writes each ad
 * independently and only ever builds boxes that are still open, taking over is
 * just calling it again — the work is resumable by contract.
 *
 * This also removes the 300s ceiling as a correctness problem. A cohort too big
 * to finish in one function invocation now spans several: each run fills what it
 * can, the next one picks up the rest. Chaining is normal operation, not failure
 * (see `attempt` below).
 *
 * RACE HANDLING. Acquire is a read-modify-write, not a database compare-and-swap,
 * so two triggers landing in the same instant can both see a free lease. Three
 * things keep that from double-charging anyone:
 *   1. The TTL is far longer than the heartbeat interval, so a live owner is
 *      never mistaken for a dead one. Only a genuinely dead run gets preempted.
 *   2. Every run re-reads the open boxes at start, so a box the previous owner
 *      already bound is never rebuilt.
 *   3. A worker re-checks it still holds the lease before binding, so a frozen
 *      instance that thaws late discards its result instead of overwriting the
 *      owner's. See `holdsLease`.
 * A true CAS would need an RPC (a schema change), which this deliberately avoids.
 */

import { getPhaseState } from "../phaseState";
import { patchPhaseState } from "../tools/sharedHelpers";
import { loadLockedState } from "@/lib/ads/cohortDraft/draftStore";
import { isLeaseStale, LEASE_TTL_MS } from "./leaseFreshness";

// Re-exported so callers reach for one module. The predicate itself lives in a
// dependency-free file because the browser needs it too — see leaseFreshness.js.
export { isLeaseStale, LEASE_TTL_MS };

/**
 * Consecutive runs that finished having built NOTHING before we stop retrying
 * and tell the user. Runs that made progress don't count toward this (see
 * `recordRunOutcome`) — a big cohort legitimately needs several runs, and
 * counting those would abandon a build that is working perfectly.
 */
export const MAX_BARREN_ATTEMPTS = 3;

/**
 * Try to become the owner of this plan's build.
 *
 * Returns { ok: true } when the caller may proceed, or { ok: false, reason }
 * when someone else is alive and building ("held"), or the build has already
 * failed too many times without producing anything ("exhausted").
 */
export async function acquireLease({ supabase, userId, planId, ownerId }) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  const phase = getPhaseState(locked_state);
  const current = phase.generation_lease;

  if (current && !isLeaseStale(current)) {
    return { ok: false, reason: "held", ownerId: current.owner_id };
  }
  if ((phase.barren_attempts || 0) >= MAX_BARREN_ATTEMPTS) {
    return { ok: false, reason: "exhausted" };
  }

  const now = new Date().toISOString();
  await patchPhaseState(supabase, userId, planId, {
    generation_lease: {
      owner_id: ownerId,
      heartbeat_at: now,
      // Kept for diagnosis: how long this particular run has been going, as
      // distinct from when the whole build started.
      acquired_at: now,
      // A takeover means the previous owner died. Surfaced in logs so a plan
      // that keeps losing its owner is visible rather than merely slow.
      took_over_from: current?.owner_id || null,
    },
  });
  return { ok: true, took_over_from: current?.owner_id || null };
}

/**
 * Prove this run is still alive, and find out whether it should keep going.
 *
 * One database round trip does both jobs deliberately: the build calls this
 * between ads, exactly where it would otherwise need a separate poll for the
 * Stop flag. Returns `{ ok: false, reason }` when the run must abandon the
 * remaining boxes — either the owner pressed Stop, or this run lost its lease
 * to a takeover and is no longer the one responsible for finishing.
 */
export async function heartbeat({ supabase, userId, planId, ownerId }) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  const phase = getPhaseState(locked_state);

  if (phase.canceled_at) return { ok: false, reason: "canceled" };
  if (phase.generation_lease?.owner_id !== ownerId) {
    return { ok: false, reason: "lost_lease" };
  }

  await patchPhaseState(supabase, userId, planId, {
    generation_lease: { ...phase.generation_lease, heartbeat_at: new Date().toISOString() },
  });
  return { ok: true };
}

/**
 * Cheap ownership check with no write. Used immediately before binding an ad,
 * so a run that lost its lease while an image was rendering throws its result
 * away instead of clobbering the current owner's.
 */
export async function holdsLease({ supabase, userId, planId, ownerId }) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  return getPhaseState(locked_state).generation_lease?.owner_id === ownerId;
}

export async function releaseLease({ supabase, userId, planId, ownerId }) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  const phase = getPhaseState(locked_state);
  // Don't release someone else's lease — a slow run that already lost the lease
  // would otherwise hand a live owner's build to the next trigger.
  if (phase.generation_lease?.owner_id !== ownerId) return false;
  await patchPhaseState(supabase, userId, planId, { generation_lease: null });
  return true;
}

/**
 * Record what a finished run achieved.
 *
 * `barren_attempts` counts only runs that built NOTHING. Any progress at all
 * resets it, which is what separates "this cohort needs another invocation" from
 * "this build cannot make progress and should stop asking".
 */
export async function recordRunOutcome({ supabase, userId, planId, filled }) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  const phase = getPhaseState(locked_state);
  const next = filled > 0 ? 0 : (phase.barren_attempts || 0) + 1;
  await patchPhaseState(supabase, userId, planId, { barren_attempts: next });
  return next;
}
