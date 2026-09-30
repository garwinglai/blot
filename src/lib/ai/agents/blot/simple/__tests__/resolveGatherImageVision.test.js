import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/assets/resolveAssetUrls", () => ({
  resolveAssetUrls: vi.fn(async (_s, _u, ids) =>
    Object.fromEntries((ids || []).map((id) => [id, `https://cdn/${id}.png`])),
  ),
  resolveAssetMedia: vi.fn(async (_s, _u, ids) =>
    Object.fromEntries(
      (ids || []).map((id) => [
        id,
        { url: `https://cdn/${id}.png`, mimeType: "image/png", fileType: "image", isVideo: false },
      ]),
    ),
  ),
}));
vi.mock("../../creativePhase/vision/describeProvidedImages", () => ({
  VISION_READ_VERSION: 2,
  describeProvidedImages: vi.fn(async (imgs) =>
    imgs.map((i) => ({ asset_id: i.asset_id, ad_ready: true, image_kind: "finished_ad", depicts: "an ad", leads_with: "cost vs disposables" })),
  ),
}));

import { resolveGatherImageVision } from "../resolveGatherImageVision";
import { describeProvidedImages } from "../../creativePhase/vision/describeProvidedImages";

function makeSupabase(existingMeta = {}) {
  const updates = [];
  const supabase = {
    from() {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: existingMeta } }) }) }),
        update: (row) => ({ eq: async () => { updates.push(row); return { error: null }; } }),
      };
    },
  };
  return { supabase, updates };
}

describe("resolveGatherImageVision", () => {
  beforeEach(() => vi.clearAllMocks());

  it("describes new images and returns the catalog with fresh urls", async () => {
    const { supabase } = makeSupabase();
    const out = await resolveGatherImageVision({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: {} }, assetIds: ["a1"],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ asset_id: "a1", ad_ready: true, leads_with: "cost vs disposables" });
    expect(out[0].url).toBe("https://cdn/a1.png");
  });

  it("does NOT re-describe an image already cached on the conversation", async () => {
    const cached = { shared_image_vision: { a1: { asset_id: "a1", ad_ready: true, depicts: "cached", leads_with: "x", vision_v: 2 } } };
    const { supabase } = makeSupabase(cached);
    const out = await resolveGatherImageVision({
      supabase, userId: "u1", conversationId: "c1", conversation: { metadata: cached }, assetIds: ["a1"],
    });
    expect(describeProvidedImages).not.toHaveBeenCalled();
    expect(out[0].depicts).toBe("cached");
  });

  // A read from before the current version lacks what the campaign steps rely on, so it is read once more.
  it("reads an image again when its cached read is from an older version", async () => {
    const cached = { shared_image_vision: { a1: { asset_id: "a1", ad_ready: true, depicts: "old", leads_with: "x" } } };
    const { supabase } = makeSupabase(cached);
    await resolveGatherImageVision({ supabase, userId: "u1", conversationId: "c1", conversation: { metadata: cached }, assetIds: ["a1"] });
    expect(describeProvidedImages).toHaveBeenCalled();
  });

  it("returns [] for no asset ids without touching the model", async () => {
    const { supabase } = makeSupabase();
    const out = await resolveGatherImageVision({ supabase, userId: "u1", conversationId: "c1", conversation: {}, assetIds: [] });
    expect(out).toEqual([]);
    expect(describeProvidedImages).not.toHaveBeenCalled();
  });
});
