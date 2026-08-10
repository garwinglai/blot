import { describe, it, expect } from "vitest";
import { PHASE_STATE_KEY, getPhaseState } from "../../phaseState";
import {
  isLeaseStale, acquireLease, heartbeat, holdsLease, releaseLease, recordRunOutcome,
  LEASE_TTL_MS, MAX_BARREN_ATTEMPTS,
} from "../generationLease";

/**
 * In-memory stand-in for the one draft row the lease lives on. loadDraft and
 * writeDraft are real, so these tests exercise the actual read-modify-write
 * (including the phase_state round trip that silently drops unknown keys).
 */
function makeDb(lockedState = {}, creatives = []) {
  const row = { creatives, locked_state: lockedState };
  const supabase = {
    from(table) {
      if (table !== "creative_cohort_drafts") throw new Error(`unexpected table ${table}`);
      return {
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) }),
        upsert: async (next) => {
          row.creatives = next.creatives;
          row.locked_state = next.locked_state;
          return { error: null };
        },
      };
    },
  };
  return { supabase, row, phase: () => getPhaseState(row.locked_state) };
}

const args = (supabase, ownerId) => ({ supabase, userId: "u1", planId: "p1", ownerId });
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const withLease = (lease, extra = {}) => ({ [PHASE_STATE_KEY]: { generation_lease: lease, ...extra } });

describe("isLeaseStale", () => {
  it("treats a missing or malformed lease as free", () => {
    expect(isLeaseStale(null)).toBe(true);
    expect(isLeaseStale({})).toBe(true);
    expect(isLeaseStale({ heartbeat_at: "not-a-date" })).toBe(true);
  });

  it("treats a recent heartbeat as alive and an old one as dead", () => {
    expect(isLeaseStale({ heartbeat_at: ago(1000) })).toBe(false);
    expect(isLeaseStale({ heartbeat_at: ago(LEASE_TTL_MS + 1000) })).toBe(true);
  });

  // The whole point of a generous TTL: an ad takes 60-120s to render, and
  // preempting a healthy build means paying for the same image twice.
  it("does not expire across a single slow image generation", () => {
    expect(isLeaseStale({ heartbeat_at: ago(2 * 60 * 1000) })).toBe(false);
  });
});

describe("acquireLease", () => {
  it("takes a free lease and records the owner", async () => {
    const db = makeDb();
    const res = await acquireLease(args(db.supabase, "owner-a"));
    expect(res.ok).toBe(true);
    expect(db.phase().generation_lease.owner_id).toBe("owner-a");
  });

  it("refuses while another run is alive, so two triggers never both build", async () => {
    const db = makeDb(withLease({ owner_id: "owner-a", heartbeat_at: ago(5_000) }));
    const res = await acquireLease(args(db.supabase, "owner-b"));
    expect(res).toMatchObject({ ok: false, reason: "held", ownerId: "owner-a" });
    expect(db.phase().generation_lease.owner_id).toBe("owner-a");
  });

  // The recovery path: the previous owner's instance died, so its heartbeat
  // stopped. This is what unsticks a build instead of leaving it forever.
  it("takes over a stale lease and remembers who it displaced", async () => {
    const db = makeDb(withLease({ owner_id: "dead", heartbeat_at: ago(LEASE_TTL_MS + 60_000) }));
    const res = await acquireLease(args(db.supabase, "owner-b"));
    expect(res).toMatchObject({ ok: true, took_over_from: "dead" });
    expect(db.phase().generation_lease.owner_id).toBe("owner-b");
  });

  it("refuses once the build has repeatedly produced nothing", async () => {
    const db = makeDb({ [PHASE_STATE_KEY]: { barren_attempts: MAX_BARREN_ATTEMPTS } });
    expect(await acquireLease(args(db.supabase, "owner-a"))).toMatchObject({
      ok: false, reason: "exhausted",
    });
  });

  it("preserves the rest of phase_state when claiming", async () => {
    const db = makeDb({
      [PHASE_STATE_KEY]: { status: "generating", proposed_plan: { ad_count: 3 } },
      0: { angle: true },
    });
    await acquireLease(args(db.supabase, "owner-a"));
    expect(db.phase().status).toBe("generating");
    expect(db.phase().proposed_plan).toEqual({ ad_count: 3 });
    expect(db.row.locked_state[0]).toEqual({ angle: true });
  });
});

describe("heartbeat", () => {
  it("refreshes the timestamp while this run still owns the build", async () => {
    const db = makeDb(withLease({ owner_id: "owner-a", heartbeat_at: ago(60_000) }));
    const before = db.phase().generation_lease.heartbeat_at;
    expect(await heartbeat(args(db.supabase, "owner-a"))).toEqual({ ok: true });
    expect(db.phase().generation_lease.heartbeat_at).not.toBe(before);
  });

  // One round trip does liveness AND the Stop check, which is why the build
  // needs no separate cancel poll.
  it("reports canceled when the owner pressed Stop", async () => {
    const db = makeDb(withLease({ owner_id: "owner-a", heartbeat_at: ago(1_000) }, {
      canceled_at: new Date().toISOString(),
    }));
    expect(await heartbeat(args(db.supabase, "owner-a"))).toMatchObject({ ok: false, reason: "canceled" });
  });

  it("reports lost_lease after a takeover, so the old run stops building", async () => {
    const db = makeDb(withLease({ owner_id: "owner-b", heartbeat_at: ago(1_000) }));
    expect(await heartbeat(args(db.supabase, "owner-a"))).toMatchObject({ ok: false, reason: "lost_lease" });
  });
});

describe("holdsLease / releaseLease", () => {
  it("only confirms ownership for the current owner", async () => {
    const db = makeDb(withLease({ owner_id: "owner-a", heartbeat_at: ago(1_000) }));
    expect(await holdsLease(args(db.supabase, "owner-a"))).toBe(true);
    expect(await holdsLease(args(db.supabase, "owner-b"))).toBe(false);
  });

  it("clears the lease it owns", async () => {
    const db = makeDb(withLease({ owner_id: "owner-a", heartbeat_at: ago(1_000) }));
    expect(await releaseLease(args(db.supabase, "owner-a"))).toBe(true);
    expect(db.phase().generation_lease).toBeNull();
  });

  // A preempted run finishing late must not hand a live owner's build away.
  it("refuses to release a lease it no longer owns", async () => {
    const db = makeDb(withLease({ owner_id: "owner-b", heartbeat_at: ago(1_000) }));
    expect(await releaseLease(args(db.supabase, "owner-a"))).toBe(false);
    expect(db.phase().generation_lease.owner_id).toBe("owner-b");
  });
});

describe("recordRunOutcome", () => {
  // A big cohort legitimately needs several runs. Counting those as failures
  // would abandon a build that is working exactly as designed.
  it("resets the counter whenever a run built something", async () => {
    const db = makeDb({ [PHASE_STATE_KEY]: { barren_attempts: 2 } });
    expect(await recordRunOutcome({ supabase: db.supabase, userId: "u1", planId: "p1", filled: 1 })).toBe(0);
  });

  it("counts up only when a run built nothing", async () => {
    const db = makeDb({ [PHASE_STATE_KEY]: { barren_attempts: 1 } });
    expect(await recordRunOutcome({ supabase: db.supabase, userId: "u1", planId: "p1", filled: 0 })).toBe(2);
  });
});
