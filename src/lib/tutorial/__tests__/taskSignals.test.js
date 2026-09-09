import { describe, it, expect, vi } from "vitest";
import { TASK_KEYS, markTutorialTask } from "../taskSignals";

/**
 * A stub of the two calls markTutorialTask makes. `existing` is whatever
 * `getting_started` already holds.
 */
function fakeSupabase(existing, { updateError = null } = {}) {
  const update = vi.fn(() => ({ eq: () => ({ error: updateError }) }));
  return {
    update,
    client: {
      from: () => ({
        select: () => ({
          eq: () => ({ single: async () => ({ data: { getting_started: existing } }) }),
        }),
        update,
      }),
    },
  };
}

describe("markTutorialTask", () => {
  it("records the signal", async () => {
    const s = fakeSupabase({});
    await expect(markTutorialTask(s.client, "u1", "campaign_analyzed")).resolves.toBe(true);
    expect(s.update).toHaveBeenCalledWith({ getting_started: { campaign_analyzed: true } });
  });

  /**
   * ⚠️ THE BLAST RADIUS TEST. `getting_started` also holds the welcome tutorial's
   * entire progress object — a write that replaced the column instead of merging
   * into it would reset somebody's walkthrough as a side effect of analyzing a
   * campaign.
   */
  it("merges into getting_started rather than replacing it", async () => {
    const tutorial = { started_at: "2026-09-07T00:00:00Z", done: { brand: true } };
    const s = fakeSupabase({ tutorial, ad_copied: true });
    await markTutorialTask(s.client, "u1", "campaign_analyzed");
    expect(s.update).toHaveBeenCalledWith({
      getting_started: { tutorial, ad_copied: true, campaign_analyzed: true },
    });
  });

  it("skips the write when the signal is already recorded", async () => {
    const s = fakeSupabase({ campaign_analyzed: true });
    await expect(markTutorialTask(s.client, "u1", "campaign_analyzed")).resolves.toBe(true);
    expect(s.update).not.toHaveBeenCalled();
  });

  it("refuses a key that is not an activation signal", async () => {
    const s = fakeSupabase({});
    await expect(markTutorialTask(s.client, "u1", "tutorial")).resolves.toBe(false);
    await expect(markTutorialTask(s.client, "u1", "onboarding_completed")).resolves.toBe(false);
    expect(s.update).not.toHaveBeenCalled();
  });

  it("does nothing without a client or a user", async () => {
    await expect(markTutorialTask(null, "u1", "ad_copied")).resolves.toBe(false);
    await expect(markTutorialTask({}, undefined, "ad_copied")).resolves.toBe(false);
  });

  /**
   * ⚠️ IT NEVER THROWS. Its caller is mid-analysis, doing the thing the owner
   * actually asked for. A checkbox that fails to tick must not fail that.
   */
  it("swallows a failed write instead of throwing", async () => {
    const s = fakeSupabase({}, { updateError: { message: "rls" } });
    await expect(markTutorialTask(s.client, "u1", "ad_copied")).resolves.toBe(false);
  });

  it("swallows a thrown read", async () => {
    const client = { from: () => { throw new Error("boom"); } };
    await expect(markTutorialTask(client, "u1", "ad_copied")).resolves.toBe(false);
  });

  it("covers exactly the three activation signals", () => {
    expect([...TASK_KEYS].sort()).toEqual(
      ["ad_copied", "campaign_analyzed", "first_campaign_created"],
    );
  });
});
