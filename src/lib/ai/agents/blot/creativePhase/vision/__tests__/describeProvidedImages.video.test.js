import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted, so the spy must be created via vi.hoisted to exist first.
const { generateObjectWithFallback } = vi.hoisted(() => ({
  generateObjectWithFallback: vi.fn(),
}));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback }));

import { describeProvidedImages } from "../describeProvidedImages";

const IMG = { asset_id: "img-1", url: "https://cdn/one.jpg", isVideo: false };
const VID = { asset_id: "vid-1", url: "https://cdn/reel.mp4", isVideo: true };

function visionReturns(rows) {
  generateObjectWithFallback.mockResolvedValue({ object: { images: rows } });
}

describe("describeProvidedImages — video never reaches the image vision call", () => {
  beforeEach(() => {
    generateObjectWithFallback.mockReset();
    visionReturns([]);
  });

  it("does not call the vision tier at all when every asset is a video", async () => {
    // The regression: a video url was passed as `type: "image"`, which the
    // vision tier can't open — it errored or returned garbage that then got
    // cached as a real read.
    const out = await describeProvidedImages([VID]);
    expect(generateObjectWithFallback).not.toHaveBeenCalled();
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ asset_id: "vid-1", image_kind: "video", is_video: true });
  });

  it("keeps the video in the catalog but claims nothing about it", async () => {
    // Dropping it would make Blot blind to an asset the user actually shared,
    // which is the same silent-lie failure in a different shape.
    const [row] = await describeProvidedImages([VID]);
    expect(row.ad_ready).toBe(false);
    expect(row.depicts).toBeNull();
    expect(row.leads_with).toBeNull();
  });

  it("describes the images and passes ONLY those to the vision tier", async () => {
    visionReturns([
      { index: 0, ad_ready: true, image_kind: "finished_ad", has_text_overlay: true, background: "clean", depicts: "a bottle", leads_with: "cost" },
    ]);
    const out = await describeProvidedImages([VID, IMG]);

    expect(generateObjectWithFallback).toHaveBeenCalledTimes(1);
    const parts = generateObjectWithFallback.mock.calls[0][1].messages[0].content;
    const imageParts = parts.filter((p) => p.type === "image");
    expect(imageParts).toEqual([{ type: "image", image: IMG.url }]);
    expect(JSON.stringify(parts)).not.toContain(".mp4");

    // Both assets come back — the image described, the video declared.
    expect(out.map((r) => r.asset_id).sort()).toEqual(["img-1", "vid-1"]);
    expect(out.find((r) => r.asset_id === "img-1").ad_ready).toBe(true);
  });

  it("still returns the video row when the vision pass throws", async () => {
    // Resolving to null makes the `object?.images` read path fail inside the
    // try, exercising the same catch as a provider failure. (A mock whose
    // implementation throws is reported as a test failure by vitest 2.1.9 even
    // when the code under test catches it.)
    generateObjectWithFallback.mockResolvedValue(null);
    const out = await describeProvidedImages([VID, IMG]);
    expect(out.find((r) => r.asset_id === "vid-1")).toMatchObject({ is_video: true });
    expect(out.find((r) => r.asset_id === "img-1")).toMatchObject({ describe_failed: true });
  });

  it("detects video from mime_type when no isVideo flag is set", async () => {
    const out = await describeProvidedImages([
      { asset_id: "v2", url: "https://cdn/x", mime_type: "video/mp4" },
    ]);
    expect(generateObjectWithFallback).not.toHaveBeenCalled();
    expect(out[0].image_kind).toBe("video");
  });
});
