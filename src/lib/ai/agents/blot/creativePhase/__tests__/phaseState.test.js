import { describe, it, expect } from "vitest";
import {
  getPhaseState, setPhaseState, defaultPhaseState, hashPlanData,
  PHASE_STATUSES, PHASE_STATE_KEY, hasStartedCreativePhase,
  HARD_GAP_IDS, closeHardGap, isHardGapOpen, openHardGaps, defaultHardGaps,
} from "../phaseState";

describe("hasStartedCreativePhase (wizard-collapse gate signal)", () => {
  it("is false when the phase has never been initialized", () => {
    expect(hasStartedCreativePhase(null)).toBe(false);
    expect(hasStartedCreativePhase(undefined)).toBe(false);
    expect(hasStartedCreativePhase({})).toBe(false);
    // per-ad lock keys present, but no phase_state → not started
    expect(hasStartedCreativePhase({ 0: { locked: true } })).toBe(false);
  });

  it("is true once a phase_state object is written (creativePhaseStart ran)", () => {
    const locked = setPhaseState({}, { status: PHASE_STATUSES.DISCUSSING });
    expect(hasStartedCreativePhase(locked)).toBe(true);
    expect(hasStartedCreativePhase({ [PHASE_STATE_KEY]: { status: "discussing" } })).toBe(true);
  });
});

describe("phaseState helpers", () => {
  it("returns default when locked_state is null/empty", () => {
    expect(getPhaseState(null)).toEqual(defaultPhaseState());
    expect(getPhaseState({})).toEqual(defaultPhaseState());
  });

  it("preserves per-ad lock booleans when patching phase_state", () => {
    const lockedWithAdEntries = {
      "0": { hook: true, cta: false },
      "1": { angle: true },
    };
    const next = setPhaseState(lockedWithAdEntries, { status: PHASE_STATUSES.GENERATING });
    expect(next["0"]).toEqual({ hook: true, cta: false });
    expect(next["1"]).toEqual({ angle: true });
    expect(next[PHASE_STATE_KEY].status).toBe(PHASE_STATUSES.GENERATING);
  });

  it("merges patch onto existing phase state", () => {
    const initial = setPhaseState({}, { status: PHASE_STATUSES.DISCUSSING, proposed_plan: { ad_count: 3 } });
    const next = setPhaseState(initial, { status: PHASE_STATUSES.AWAITING_APPROVAL });
    expect(next[PHASE_STATE_KEY].status).toBe(PHASE_STATUSES.AWAITING_APPROVAL);
    expect(next[PHASE_STATE_KEY].proposed_plan).toEqual({ ad_count: 3 });
  });

  it("falls back to DISCUSSING when stored status is invalid", () => {
    const phase = getPhaseState({ [PHASE_STATE_KEY]: { status: "bogus" } });
    expect(phase.status).toBe(PHASE_STATUSES.DISCUSSING);
  });

  it("hashPlanData is deterministic for the same content", () => {
    const data = { foo: 1, bar: [1, 2], nested: { x: "y" } };
    expect(hashPlanData(data)).toBe(hashPlanData(data));
  });

  it("hashPlanData changes when content changes", () => {
    expect(hashPlanData({ ad_count: 5 })).not.toBe(hashPlanData({ ad_count: 6 }));
  });

  it("seeds hard_gaps with all three confirmation gates open by default", () => {
    // SCENES_CONFIRMED joined counts + angles in issue #8: agreeing the angle used
    // to be the last gate before Blot wrote a ~200-word image prompt by itself.
    const phase = getPhaseState(null);
    expect(phase.hard_gaps).toHaveLength(3);
    const byId = Object.fromEntries(phase.hard_gaps.map((g) => [g.id, g]));
    expect(byId[HARD_GAP_IDS.COUNTS_CONFIRMED].status).toBe("open");
    expect(byId[HARD_GAP_IDS.ANGLES_CONFIRMED].status).toBe("open");
    expect(byId[HARD_GAP_IDS.SCENES_CONFIRMED].status).toBe("open");
  });

  it("closeHardGap flips a single gap to closed and stamps closed_at", () => {
    const gaps = defaultHardGaps();
    const next = closeHardGap(gaps, HARD_GAP_IDS.COUNTS_CONFIRMED);
    const closed = next.find((g) => g.id === HARD_GAP_IDS.COUNTS_CONFIRMED);
    const stillOpen = next.find((g) => g.id === HARD_GAP_IDS.ANGLES_CONFIRMED);
    expect(closed.status).toBe("closed");
    expect(closed.closed_at).toBeTruthy();
    expect(stillOpen.status).toBe("open");
  });

  it("closeHardGap is idempotent — already-closed gaps stay closed without restamping", () => {
    const once = closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED);
    const firstStamp = once.find((g) => g.id === HARD_GAP_IDS.COUNTS_CONFIRMED).closed_at;
    const twice = closeHardGap(once, HARD_GAP_IDS.COUNTS_CONFIRMED);
    expect(twice.find((g) => g.id === HARD_GAP_IDS.COUNTS_CONFIRMED).closed_at).toBe(firstStamp);
  });

  it("isHardGapOpen returns true for unknown/missing gaps (defensive default)", () => {
    expect(isHardGapOpen(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED)).toBe(true);
    expect(isHardGapOpen([], HARD_GAP_IDS.COUNTS_CONFIRMED)).toBe(true);
    const closed = closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED);
    expect(isHardGapOpen(closed, HARD_GAP_IDS.COUNTS_CONFIRMED)).toBe(false);
  });

  it("openHardGaps returns only gaps still open", () => {
    const partial = closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED);
    const open = openHardGaps(partial);
    expect(open.map((g) => g.id)).toEqual([
      HARD_GAP_IDS.ANGLES_CONFIRMED,
      HARD_GAP_IDS.SCENES_CONFIRMED,
    ]);
  });

  // The Stop flag is read by the detached build between ads. setPhaseState
  // rebuilds the slot from getPhaseState, so a key getPhaseState doesn't return
  // is erased by the next patch — and the build's own progress write happens
  // constantly. If this breaks, Stop silently stops stopping.
  it("keeps canceled_at through an unrelated phase_state patch", () => {
    const canceledAt = "2026-08-10T04:00:00.000Z";
    const locks = setPhaseState({}, { status: PHASE_STATUSES.GENERATING, canceled_at: canceledAt });
    expect(getPhaseState(locks).canceled_at).toBe(canceledAt);

    const afterProgress = setPhaseState(locks, {
      generation_progress: { total: 3, completed: 1, current_angle: "Pain", started_at: canceledAt },
    });
    expect(getPhaseState(afterProgress).canceled_at).toBe(canceledAt);
  });

  // The lease is written and re-read constantly during a build. If a patch
  // erased it, every run would look unowned and several would build the same
  // ads at once — the exact double-spend the lease exists to prevent.
  it("keeps the lease and the attempt count through an unrelated patch", () => {
    const lease = { owner_id: "run_1", heartbeat_at: "2026-08-10T04:00:00.000Z" };
    const locks = setPhaseState({}, { generation_lease: lease, barren_attempts: 2 });
    const after = setPhaseState(locks, { status: PHASE_STATUSES.GENERATING });
    expect(getPhaseState(after).generation_lease).toEqual(lease);
    expect(getPhaseState(after).barren_attempts).toBe(2);
  });

  it("defaults the lease to null and the attempt count to 0", () => {
    expect(getPhaseState({}).generation_lease).toBeNull();
    expect(getPhaseState({}).barren_attempts).toBe(0);
    // A non-integer count must not poison the >= comparison that stops retries.
    expect(getPhaseState({ phase_state: { barren_attempts: "3" } }).barren_attempts).toBe(0);
  });

  it("defaults canceled_at to null and ignores a non-string value", () => {
    expect(getPhaseState({}).canceled_at).toBeNull();
    expect(getPhaseState({ phase_state: { canceled_at: true } }).canceled_at).toBeNull();
  });

  it("persists reconciliation on phase_state and round-trips through getPhaseState", () => {
    const rec = { intended_ad_count: 6, intended_angle_count: 3, plan_asset_count: 2, total_asset_count: 5, has_assets: true };
    const locks = setPhaseState({}, { reconciliation: rec });
    expect(getPhaseState(locks).reconciliation).toEqual(rec);
  });

  it("getPhaseState rejects malformed hard_gap entries but keeps valid ones", () => {
    const locks = {
      [PHASE_STATE_KEY]: {
        hard_gaps: [
          { id: HARD_GAP_IDS.COUNTS_CONFIRMED, status: "closed", closed_at: "2026-05-24T00:00:00Z" },
          { id: "unknown_gap", status: "open" },
          null,
        ],
      },
    };
    const phase = getPhaseState(locks);
    expect(phase.hard_gaps).toHaveLength(3);
    const byId = Object.fromEntries(phase.hard_gaps.map((g) => [g.id, g]));
    expect(byId[HARD_GAP_IDS.COUNTS_CONFIRMED].status).toBe("closed");
    expect(byId[HARD_GAP_IDS.ANGLES_CONFIRMED].status).toBe("open");
    expect(byId[HARD_GAP_IDS.SCENES_CONFIRMED].status).toBe("open");
  });
});
