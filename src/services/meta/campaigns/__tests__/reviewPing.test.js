/**
 * A webhook ping runs the review check for every owner of that ad account, with
 * that owner's own token, and one owner failing never stops the next.
 */

import { describe, it, expect, vi } from "vitest";

const ownersOf = vi.fn();
vi.mock("@/services/alerts/webhook/handleAdObjectChange", () => ({ ownersOf: (...a) => ownersOf(...a) }));
vi.mock("../syncAdReview", () => ({ syncAdReviewStatus: vi.fn() }));

const { handleReviewPing } = await import("../reviewPing");

describe("handleReviewPing", () => {
  it("checks every owner with their own token and counts approvals", async () => {
    ownersOf.mockResolvedValue([{ user_id: "u1", access_token: "t1" }, { user_id: "u2", access_token: "t2" }]);
    const sync = vi.fn()
      .mockResolvedValueOnce({ approved: [{ campaignId: "c" }] })
      .mockResolvedValueOnce({ approved: [] });
    const out = await handleReviewPing({}, "act_9", { sync });
    expect(sync.mock.calls.map((c) => [c[1], c[2], c[3]])).toEqual([["u1", "t1", "act_9"], ["u2", "t2", "act_9"]]);
    expect(out).toEqual({ owners: 2, approved: 1 });
  });

  it("keeps going when one owner's check throws", async () => {
    ownersOf.mockResolvedValue([{ user_id: "u1", access_token: "t1" }, { user_id: "u2", access_token: "t2" }]);
    const sync = vi.fn().mockRejectedValueOnce(new Error("token expired")).mockResolvedValueOnce({ approved: [{}] });
    expect(await handleReviewPing({}, "act_9", { sync })).toEqual({ owners: 2, approved: 1 });
  });
});
