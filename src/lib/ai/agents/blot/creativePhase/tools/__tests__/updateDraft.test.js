/**
 * The lost-update regression.
 *
 * Two ads that finished ~100ms apart both read the same all-empty draft snapshot
 * and both wrote the whole creatives array back, so the second write erased the
 * first ad's bind. No error was raised: the image had already been generated,
 * charged, and saved to `assets` — only the pointer to it was lost, and the run
 * still reported every ad built while the editor showed an empty box.
 *
 * These tests drive updateDraft against a store with a DELIBERATELY slow read so
 * the interleave is guaranteed, not incidental.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("../../phaseState", () => ({ getPhaseState: vi.fn(), setPhaseState: vi.fn() }));
vi.mock("@/lib/ads/cohortDraft/cohortDraftShape", () => ({
  reconcileStatuses: (creatives) => creatives,
}));

const { updateDraft, loadDraft, writeDraft } = await import("../sharedHelpers");

/**
 * Minimal supabase double: one draft row, with a settable read latency.
 *
 * The snapshot is taken when the read is ISSUED and returned `readDelayMs`
 * later — not read fresh after the delay. That ordering is the whole point: a
 * real query sees the row as of when it hit the database, so two concurrent
 * readers get the same stale copy. A double that reads after the wait quietly
 * serializes the callers and reports the race as fixed when it isn't.
 */
function makeSupabase({ creatives, readDelayMs = 0 }) {
  const row = { creatives, locked_state: {} };
  let writes = 0;
  return {
    writeCount: () => writes,
    row: () => row,
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      const snapshot = JSON.parse(JSON.stringify(row));
                      if (readDelayMs) await new Promise((r) => setTimeout(r, readDelayMs));
                      return { data: snapshot };
                    },
                  };
                },
              };
            },
          };
        },
        async upsert(next) {
          writes++;
          row.creatives = next.creatives;
          row.locked_state = next.locked_state;
          return { error: null };
        },
      };
    },
  };
}

const PLAN = "11111111-2222-3333-4444-555555555555";
const USER = "user-1";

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

  it("skips the write when the mutator returns null, and reports it to the caller", async () => {
    const supabase = makeSupabase({ creatives: [{ ad_index: 0 }] });
    const result = await updateDraft(supabase, USER, PLAN, () => null);
    expect(result).toBeNull();
    expect(supabase.writeCount()).toBe(0);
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
    const a = makeSupabase({ creatives: [{ ad_index: 0 }], readDelayMs: 30 });
    const b = makeSupabase({ creatives: [{ ad_index: 0 }] });
    const other = "99999999-2222-3333-4444-555555555555";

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
    const supabase = {
      from: () => ({ upsert: async () => ({ error: { message: "row level security" } }) }),
    };
    await expect(writeDraft(supabase, USER, PLAN, [], {})).rejects.toThrow("row level security");
  });
});
