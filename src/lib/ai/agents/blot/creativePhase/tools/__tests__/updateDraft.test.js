/**
 * The lost-update regression.
 *
 * Two ads that finished ~100ms apart both read the same all-empty draft snapshot
 * and both wrote the whole creatives array back, so the second write erased the
 * first ad's bind. No error was raised: the image had already been generated,
 * charged, and saved to `assets` — only the pointer to it was lost, and the run
 * still reported every ad built while the editor showed an empty box.
 *
 * These tests drive updateDraft against the draft store (fakeDraftDb) with a
 * DELIBERATELY slow read so the interleave is guaranteed, not incidental.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("../../phaseState", () => ({
  getPhaseState: (ls) => ls?.phase_state || {},
  setPhaseState: (ls, patch) => ({ ...(ls || {}), phase_state: { ...(ls?.phase_state || {}), ...patch } }),
}));
vi.mock("@/lib/ads/cohortDraft/cohortDraftShape", () => ({
  reconcileStatuses: (creatives) => creatives,
}));

const { updateDraft, loadDraft, writeDraft, patchPhaseState } = await import("../sharedHelpers");
const { saveCreatives } = await import("@/lib/ads/cohortDraft/draftSave");
const { fakeDraftDb } = await import("@/lib/ads/cohortDraft/__tests__/fakeDraftDb");

const PLAN = "11111111-2222-3333-4444-555555555555";
const USER = "user-1";

/**
 * One plan's draft, with a settable read latency. A read is snapshotted when it is ISSUED
 * and returned later, the way a real query sees the row as of when it hit the database —
 * a double that reads after the wait quietly serializes the callers and reports the race
 * as fixed when it isn't.
 */
const makeSupabase = ({ creatives, readDelayMs = 0, lockedState = {} }) =>
  fakeDraftDb({ drafts: [{ plan_id: PLAN, user_id: USER, creatives, locked_state: lockedState }], readDelayMs });
const adWrites = (db) => db.writes.filter((w) => w.table === "ad_creatives").length;

describe("updateDraft", () => {
  it("does not lose a bind when two boxes finish at the same time", async () => {
    const supabase = makeSupabase({
      creatives: [{ ad_index: 0 }, { ad_index: 1 }],
      readDelayMs: 20,
    });

    const bind = (adIndex, assetId) =>
      updateDraft(supabase, USER, PLAN, (cur) => {
        const idx = cur.findIndex((c) => c.ad_index === adIndex);
        cur[idx] = { ...cur[idx], asset_id: assetId };
        return { creatives: cur };
      });

    // Fired together — the exact shape of the bug.
    await Promise.all([bind(0, "asset-0"), bind(1, "asset-1")]);

    const { creatives } = await loadDraft(supabase, USER, PLAN);
    expect(creatives.find((c) => c.ad_index === 0).asset_id).toBe("asset-0");
    expect(creatives.find((c) => c.ad_index === 1).asset_id).toBe("asset-1");
  });

  it("keeps every bind across a full concurrent fan-out", async () => {
    const supabase = makeSupabase({
      creatives: Array.from({ length: 6 }, (_, i) => ({ ad_index: i })),
      readDelayMs: 5,
    });

    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        updateDraft(supabase, USER, PLAN, (cur) => {
          const idx = cur.findIndex((c) => c.ad_index === i);
          cur[idx] = { ...cur[idx], asset_id: `asset-${i}` };
          return { creatives: cur };
        }),
      ),
    );

    const { creatives } = await loadDraft(supabase, USER, PLAN);
    for (let i = 0; i < 6; i++) {
      expect(creatives.find((c) => c.ad_index === i).asset_id).toBe(`asset-${i}`);
    }
  });

  // The chain only orders ONE process's writes. Two requests (the owner editing a field
  // while a build binds a picture) each hold their own stale copy of every ad. Writing only
  // what each one changed is what keeps both.
  it("keeps both changes when two separate requests edit different ads from the same copy", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }, { ad_index: 1 }] });
    const { creatives: copyA } = await loadDraft(supabase, USER, PLAN);
    const { creatives: copyB } = await loadDraft(supabase, USER, PLAN);
    await saveCreatives(supabase, USER, PLAN, copyA.map((c) => (c.ad_index === 0 ? { ...c, cta: "SHOP_NOW" } : c)), { base: copyA });
    await saveCreatives(supabase, USER, PLAN, copyB.map((c) => (c.ad_index === 1 ? { ...c, asset_id: "pic" } : c)), { base: copyB });
    expect(supabase.ads(PLAN)).toEqual([{ ad_index: 0, cta: "SHOP_NOW" }, { ad_index: 1, asset_id: "pic" }]);
  });

  it("writes only the ad that changed", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }, { ad_index: 1 }, { ad_index: 2 }] });
    await updateDraft(supabase, USER, PLAN, (cur) => ({ creatives: cur.map((c) => (c.ad_index === 2 ? { ...c, cta: "GO" } : c)) }));
    expect(adWrites(supabase)).toBe(1);
  });

  // Live 2026-10: every progress tick rewrote every ad, so a picture that landed between the
  // tick's read and its write was erased.
  it("saving build progress never touches an ad", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }], readDelayMs: 10 });
    const tick = patchPhaseState(supabase, USER, PLAN, { generation_progress: { completed: 1 } });
    await updateDraft(supabase, USER, PLAN, (cur) => ({ creatives: [{ ...cur[0], asset_id: "landed" }] }));
    await tick;
    expect(supabase.ads(PLAN)[0].asset_id).toBe("landed");
    expect(supabase.session(PLAN).locked_state.phase_state.generation_progress).toEqual({ completed: 1 });
  });

  // A mutate that does not hand back a session must not write its stale copy of one: that
  // rolled back a Stop pressed while the box was building.
  it("leaves the build session alone unless the mutate returns one", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }], readDelayMs: 10 });
    const bind = updateDraft(supabase, USER, PLAN, (cur) => ({ creatives: [{ ...cur[0], asset_id: "a" }] }));
    await patchPhaseState(supabase, USER, PLAN, { canceled_at: "stop" });
    await bind;
    expect(supabase.session(PLAN).locked_state.phase_state.canceled_at).toBe("stop");
  });

  it("clears a removed ad's locks, so the next ad given its number does not inherit them", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }, { ad_index: 1 }], lockedState: { 1: { copy: true }, 0: { cta: true } } });
    await updateDraft(supabase, USER, PLAN, (cur) => ({ creatives: cur.filter((c) => c.ad_index !== 1) }));
    expect(supabase.session(PLAN).locked_state).toEqual({ 0: { cta: true } });
  });

  // The column the ads used to live in is dropped (20261030). A save that still wrote it would
  // fail the moment it is gone.
  it("never writes the old creatives column on the build session", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }] });
    const before = supabase.session(PLAN).creatives;
    await updateDraft(supabase, USER, PLAN, (cur) => ({ creatives: [{ ...cur[0], cta: "GO" }] }));
    await patchPhaseState(supabase, USER, PLAN, { status: "ready" });
    expect(supabase.session(PLAN).creatives).toEqual(before);
    expect(supabase.ads(PLAN)[0].cta).toBe("GO");
  });

  it("skips the write when the mutator returns null, and reports it to the caller", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }] });
    const result = await updateDraft(supabase, USER, PLAN, () => null);
    expect(result).toBeNull();
    expect(supabase.writes).toHaveLength(0);
  });

  it("returns the written creatives so the caller can count from the truth", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }] });
    const written = await updateDraft(supabase, USER, PLAN, (cur) => {
      cur[0] = { ...cur[0], asset_id: "a" };
      return { creatives: cur };
    });
    expect(written).toEqual([{ ad_index: 0, asset_id: "a" }]);
  });

  it("a failed update does not wedge the queue behind it", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }, { ad_index: 1 }] });

    const boom = updateDraft(supabase, USER, PLAN, () => {
      throw new Error("mutator blew up");
    });
    const after = updateDraft(supabase, USER, PLAN, (cur) => {
      cur[1] = { ...cur[1], asset_id: "asset-1" };
      return { creatives: cur };
    });

    await expect(boom).rejects.toThrow("mutator blew up");
    await expect(after).resolves.toBeTruthy();
    const { creatives } = await loadDraft(supabase, USER, PLAN);
    expect(creatives.find((c) => c.ad_index === 1).asset_id).toBe("asset-1");
  });

  it("serializes per plan, so two different plans are not held up by each other", async () => {
    const other = "99999999-2222-3333-4444-555555555555";
    const a = makeSupabase({ creatives: [{ ad_index: 0 }], readDelayMs: 30 });
    const b = fakeDraftDb({ drafts: [{ plan_id: other, user_id: USER, creatives: [{ ad_index: 0 }] }] });

    let bDone = false;
    const slow = updateDraft(a, USER, PLAN, (cur) => ({ creatives: cur }));
    const fast = updateDraft(b, USER, other, (cur) => {
      bDone = true;
      return { creatives: cur };
    });

    await fast;
    expect(bDone).toBe(true);
    await slow;
  });

  it("writeDraft still surfaces a database error rather than swallowing it", async () => {
    const supabase = fakeDraftDb({
      other: () => { throw new Error("unexpected"); },
    });
    supabase.from = (table) => (table === "ad_creatives"
      ? { select: () => ({ in: () => ({ is: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "row level security" } }) }) }) }) }) }
      : fakeDraftDb().from(table));
    await expect(writeDraft(supabase, USER, PLAN, [], {})).rejects.toThrow("row level security");
  });
});
