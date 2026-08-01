import { describe, it, expect, vi, beforeEach } from "vitest";

const { resolveAssetMedia } = vi.hoisted(() => ({ resolveAssetMedia: vi.fn() }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetMedia }));

import { createProposeCreativeTool } from "../proposeCreative";

const ctx = { hasCampaignContext: true, supabase: {}, userId: "u1", conversationId: "c1" };

function run(args) {
  return createProposeCreativeTool(ctx).execute({
    ad_set_id: "as_1", ad_set_name: "Cold — US", message: "Body copy here", reason: "current creative is fatiguing after 3 weeks", ...args,
  });
}

describe("propose_creative — video ad from a library clip", () => {
  beforeEach(() => resolveAssetMedia.mockReset());

  it("resolves a library clip into a media_type=video payload", async () => {
    resolveAssetMedia.mockResolvedValue({ vid1: { url: "https://cdn/clip.mp4", isVideo: true, mimeType: "video/mp4" } });
    const out = JSON.parse(await run({ video_asset_id: "vid1", headline: "See it move" }));
    expect(out.pending_action.payload).toMatchObject({
      action_type: "add_creative",
      media_type: "video",
      video_url: "https://cdn/clip.mp4",
      headline: "See it move",
    });
  });

  it("rejects an asset that isn't a video", async () => {
    resolveAssetMedia.mockResolvedValue({ vid1: { url: "https://cdn/pic.jpg", isVideo: false } });
    const out = JSON.parse(await run({ video_asset_id: "vid1" }));
    expect(out.error).toMatch(/isn't a video|couldn't find/i);
  });

  it("errors when the clip can't be found", async () => {
    resolveAssetMedia.mockResolvedValue({});
    const out = JSON.parse(await run({ video_asset_id: "missing" }));
    expect(out.error).toMatch(/couldn't find/i);
  });

  it("still needs a campaign in scope", async () => {
    const out = JSON.parse(
      await createProposeCreativeTool({ ...ctx, hasCampaignContext: false }).execute({
        ad_set_id: "as_1", ad_set_name: "x", message: "m", reason: "reasonlong", video_asset_id: "vid1",
      }),
    );
    expect(out.error).toMatch(/Open one of your campaigns/i);
  });
});
