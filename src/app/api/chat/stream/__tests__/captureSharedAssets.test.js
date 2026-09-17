import { describe, it, expect, vi, beforeEach } from "vitest";

const mentionsCall = vi.fn(async () => ({ persisted: true }));
const sharedCall = vi.fn(async () => ({ persisted: true }));
vi.mock("@/lib/ai/agents/blot/stateHelpers/persistAssetMentions", () => ({ persistAssetMentions: (a) => mentionsCall(a) }));
vi.mock("@/lib/ai/agents/blot/stateHelpers/persistSharedAssetIds", () => ({ persistSharedAssetIds: (a) => sharedCall(a) }));

import { captureSharedAssets, uploadedAssetIds } from "../captureSharedAssets";

const args = (over = {}) => ({ supabase: {}, userId: "u1", conversationId: "c1", conversation: { metadata: {} }, ...over });

describe("captureSharedAssets", () => {
  beforeEach(() => { mentionsCall.mockClear(); sharedCall.mockClear(); });

  /** Live 2026-09-17: three ads shared on the first message were lost, so research saw no creatives. */
  it("keeps #-mentioned assets and uploads on the conversation's durable list", async () => {
    const out = await captureSharedAssets(args({ mentions: { assets: ["a1", "a2"] }, productImages: [{ assetId: "u1" }, { url: "no-id" }] }));
    expect(out).toEqual({ shared: 3 });
    expect(sharedCall.mock.calls[0][0].assetIds).toEqual(["a1", "a2", "u1"]);
    expect(mentionsCall.mock.calls[0][0].extraAssetIds).toEqual(["u1"]);
  });

  it("does nothing when the turn shared nothing", async () => {
    expect(await captureSharedAssets(args({ mentions: { assets: [] }, productImages: [] }))).toEqual({ shared: 0 });
    expect(await captureSharedAssets(args())).toEqual({ shared: 0 });
    expect(sharedCall).not.toHaveBeenCalled();
  });

  it("answers the turn even when both writes fail", async () => {
    mentionsCall.mockRejectedValueOnce(new Error("no draft"));
    sharedCall.mockRejectedValueOnce(new Error("write failed"));
    await expect(captureSharedAssets(args({ mentions: { assets: ["a1"] } }))).resolves.toEqual({ shared: 1 });
  });

  it("reads asset ids off uploads only", () => {
    expect(uploadedAssetIds([{ assetId: "a" }, { assetId: "" }, {}, null, "x"])).toEqual(["a"]);
    expect(uploadedAssetIds(null)).toEqual([]);
  });
});
