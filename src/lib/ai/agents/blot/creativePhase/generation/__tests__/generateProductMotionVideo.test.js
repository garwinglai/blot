import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateOneCreative } = vi.hoisted(() => ({ generateOneCreative: vi.fn() }));
const { saveImageToAssets } = vi.hoisted(() => ({ saveImageToAssets: vi.fn() }));
const { saveVideoToAssets } = vi.hoisted(() => ({ saveVideoToAssets: vi.fn() }));
const { generateReel } = vi.hoisted(() => ({ generateReel: vi.fn() }));
vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));
vi.mock("@/services/assets/saveVideoToAssets", () => ({ saveVideoToAssets }));
vi.mock("@/services/fal", () => ({ generateReel }));

import { generateProductMotionVideo, PRODUCT_MOTION_PROMPT } from "../generateProductMotionVideo";

const baseArgs = { adIndex: 1, angle: { label: "durability" } };
const COMMON = { baseArgs, planId: "11111111-2222-3333-4444-555555555555", userId: "u1", supabase: {} };

const goodImage = { imageResult: { ok: true, url: "https://cdn/frame.png" }, generatedCopy: { headline: "H", primary_text: "B", cta: "SHOP_NOW" } };

describe("generateProductMotionVideo", () => {
  beforeEach(() => {
    generateOneCreative.mockReset();
    saveImageToAssets.mockReset();
    saveVideoToAssets.mockReset();
    generateReel.mockReset();
    saveImageToAssets.mockResolvedValue({ success: true, data: { id: "img-asset-1" } });
    saveVideoToAssets.mockResolvedValue({ success: true, data: { id: "vid-asset-1" } });
    generateReel.mockResolvedValue({ ok: true, url: "https://cdn/clip.mp4", model: "seedance" });
  });

  it("generates image -> animates -> saves the clip, returning the video asset id", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    const out = await generateProductMotionVideo(COMMON);
    expect(out.videoAssetId).toBe("vid-asset-1");
    expect(out.fallbackImageAssetId).toBe("img-asset-1");
    expect(out.generatedCopy.headline).toBe("H");
  });

  it("generates a CLEAN, VERTICAL frame (no on-image text) then animates it silently", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo(COMMON);
    const frameArgs = generateOneCreative.mock.calls[0][0];
    // No model-rendered text (it warps when animated), and 9:16 so the reel's
    // vertical output doesn't crop a square frame.
    expect(frameArgs.suppressOverlayText).toBe(true);
    expect(frameArgs.aspectRatio).toBe("9:16");
    expect(generateReel).toHaveBeenCalledWith(
      // generateAudio:false avoids the Fal generated-audio content-policy check.
      expect.objectContaining({ imageUrl: "https://cdn/frame.png", prompt: PRODUCT_MOTION_PROMPT, generateAudio: false }),
    );
  });

  it("errors out (no bind) when the image itself can't be generated", async () => {
    generateOneCreative.mockResolvedValue({ error: "no_product_image" });
    const out = await generateProductMotionVideo(COMMON);
    expect(out.error).toBe("no_product_image");
    expect(out.videoAssetId).toBeUndefined();
    expect(generateReel).not.toHaveBeenCalled();
  });

  it("degrades to the still image when the VIDEO step fails (image already landed)", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    generateReel.mockResolvedValue({ ok: false, error: "reel_timeout" });
    const out = await generateProductMotionVideo(COMMON);
    expect(out.videoAssetId).toBeUndefined();
    expect(out.fallbackImageAssetId).toBe("img-asset-1"); // caller binds this as a single image
    expect(out.error).toBe("reel_timeout");
    expect(out.generatedCopy.headline).toBe("H");
  });

  it("degrades to the still when the clip can't be saved", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    saveVideoToAssets.mockResolvedValue({ success: false, error: "clip too large (>100MB)" });
    const out = await generateProductMotionVideo(COMMON);
    expect(out.videoAssetId).toBeUndefined();
    expect(out.fallbackImageAssetId).toBe("img-asset-1");
  });
});
