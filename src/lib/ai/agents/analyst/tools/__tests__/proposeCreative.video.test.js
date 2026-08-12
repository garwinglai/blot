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
    expect(out.error).toMatch(/couldn't find that video/i);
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

/**
 * ⚠️ THE ANALYSIS PATH COULD NOT SHIP A CLIP IT HAD JUST MADE.
 *
 * An analysis recommends refresh_creative, the owner okays a video direction, generate_reel
 * renders one — and then propose_creative said "I couldn't find that video in your library"
 * about a clip that had just played in front of them.
 *
 * Cause: a generated reel is deliberately NOT written to `assets` (see emitGeneratedImage —
 * a generation is a proposal until the owner promotes it, and saving on creation filled the
 * library with rejects). Images already had an envelope resolver for exactly this. Video did
 * not, so the two halves of the same feature disagreed about where a generation lives.
 */
describe("propose_creative — video generated in this conversation", () => {
  const storageFor = (files) => ({
    storage: {
      from: () => ({
        list: async () => ({ data: files }),
        createSignedUrl: async (path) => ({ data: { signedUrl: `https://signed/${path}` } }),
      }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }),
    }),
  });

  it("ships a freshly generated clip that was never saved to the library", async () => {
    resolveAssetMedia.mockResolvedValue({}); // not in assets, which is the whole point
    const supabase = storageFor([{ name: "vid-abc.mp4" }]);
    const out = JSON.parse(await createProposeCreativeTool({ ...ctx, supabase }).execute({
      ad_set_id: "as_1", ad_set_name: "Cold — US", message: "Body copy", reason: "creative is fatiguing badly",
      video_asset_id: "vid-abc", headline: "Watch it wash",
    }));
    expect(out.error).toBeUndefined();
    expect(out.pending_action.payload).toMatchObject({ media_type: "video" });
    expect(out.pending_action.payload.video_url).toMatch(/vid-abc\.mp4/);
  });

  it("prefers a library asset when the id is one", async () => {
    resolveAssetMedia.mockResolvedValue({ vid1: { url: "https://cdn/library.mp4", isVideo: true } });
    const supabase = storageFor([{ name: "vid1.mp4" }]);
    const out = JSON.parse(await createProposeCreativeTool({ ...ctx, supabase }).execute({
      ad_set_id: "as_1", ad_set_name: "x", message: "m", reason: "reason long enough", video_asset_id: "vid1",
    }));
    expect(out.pending_action.payload.video_url).toBe("https://cdn/library.mp4");
  });

  it("still errors when the clip is in neither place", async () => {
    resolveAssetMedia.mockResolvedValue({});
    const supabase = storageFor([]);
    const out = JSON.parse(await createProposeCreativeTool({ ...ctx, supabase }).execute({
      ad_set_id: "as_1", ad_set_name: "x", message: "m", reason: "reason long enough", video_asset_id: "nope",
    }));
    expect(out.error).toMatch(/not generated in this chat|couldn't find/i);
  });

  // ⚠️ A lookup that cannot run must read as "not found", never take the turn down: the owner
  // is mid-approval on a real ad.
  it("does not throw when storage is unavailable", async () => {
    resolveAssetMedia.mockResolvedValue({});
    const out = JSON.parse(await run({ video_asset_id: "vid1" }));
    expect(out.error).toMatch(/couldn't find/i);
  });
});
