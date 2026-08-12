import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateOneCreative } = vi.hoisted(() => ({ generateOneCreative: vi.fn() }));
const { saveImageToAssets } = vi.hoisted(() => ({ saveImageToAssets: vi.fn() }));
const { saveVideoToAssets } = vi.hoisted(() => ({ saveVideoToAssets: vi.fn() }));
const { generateReel } = vi.hoisted(() => ({ generateReel: vi.fn() }));
const { referenceToVideo } = vi.hoisted(() => ({ referenceToVideo: vi.fn() }));
const { burnTextPlates } = vi.hoisted(() => ({ burnTextPlates: vi.fn() }));
vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));
vi.mock("@/services/assets/saveVideoToAssets", () => ({ saveVideoToAssets }));
vi.mock("@/services/fal", () => ({ generateReel, referenceToVideo }));
vi.mock("@/lib/ads/creative/burnTextPlates", () => ({ burnTextPlates }));

import { generateProductMotionVideo, PRODUCT_MOTION_PROMPT } from "../generateProductMotionVideo";

// ⚠️ The plan side now BUILDS the scene around the real product instead of animating the
// still, so the product photo and the approved scene are load-bearing inputs.
const baseArgs = {
  adIndex: 1,
  angle: { label: "durability" },
  productImageUrls: ["https://cdn/product.jpg"],
  approvedScene: { scene: "A dog walks over and settles onto the pad in a sunlit room. Strong contrast and one clear focal point so it reads as a small square in a busy feed." },
};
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
    referenceToVideo.mockReset().mockResolvedValue({ ok: true, url: "https://cdn/clip.mp4", model: "kling-o1-ref" });
    burnTextPlates.mockReset().mockResolvedValue({ ok: true, buffer: Buffer.from("mp4"), plates: [], tight: false });
  });

  it("generates image -> animates -> saves the clip, returning the video asset id", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    const out = await generateProductMotionVideo(COMMON);
    expect(out.videoAssetId).toBe("vid-asset-1");
    expect(out.fallbackImageAssetId).toBe("img-asset-1");
    expect(out.generatedCopy.headline).toBe("H");
  });

  /**
   * ⚠️ THE SWITCH, dogfooded 2026-08-12. This used to ANIMATE the still, which is why
   * campaign videos were moving posters: five seconds where the camera drifted and a dog
   * turned its head, at 716x1284 because image-to-video inherits its seed frame's shape.
   * Reference-to-video builds the scene around the product as a tracked reference, so the
   * clip can show an action and comes out at the 9:16 the placement wants.
   */
  it("builds the scene around the real product rather than animating the still", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo(COMMON);
    expect(generateReel).not.toHaveBeenCalled();
    expect(referenceToVideo).toHaveBeenCalledTimes(1);
    const args = referenceToVideo.mock.calls[0][0];
    // The real product first, so it is @Image1; the approved still second, so the clip
    // inherits the look the owner agreed to.
    expect(args.imageUrls).toEqual(["https://cdn/product.jpg", "https://cdn/frame.png"]);
    expect(args.aspectRatio).toBe("9:16");
  });

  it("still generates a CLEAN, VERTICAL still — it carries the copy and is the fallback", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo(COMMON);
    const frameArgs = generateOneCreative.mock.calls[0][0];
    expect(frameArgs.suppressOverlayText).toBe(true);
    expect(frameArgs.aspectRatio).toBe("9:16");
  });

  it("renders the shot the OWNER approved, naming the product reference", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo(COMMON);
    const prompt = referenceToVideo.mock.calls[0][0].prompt;
    expect(prompt).toMatch(/@Image1 is the real product/);
    expect(prompt).toMatch(/A dog walks over and settles onto the pad/);
    // ⚠️ The render tail is machinery, not the approved scene, and it eats the model's
    // 2500-character budget.
    expect(prompt).not.toMatch(/small square in a busy feed/);
  });

  it("burns the ad's own words on, so the clip argues what the ad argues", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo(COMMON);
    expect(referenceToVideo.mock.calls[0][0]).toBeTruthy();
    expect(burnTextPlates).toHaveBeenCalledTimes(1);
    expect(burnTextPlates.mock.calls[0][0].lines).toContain("H");
  });

  it("errors out (no bind) when the image itself can't be generated", async () => {
    generateOneCreative.mockResolvedValue({ error: "no_product_image" });
    const out = await generateProductMotionVideo(COMMON);
    expect(out.error).toBe("no_product_image");
    expect(out.videoAssetId).toBeUndefined();
    expect(referenceToVideo).not.toHaveBeenCalled();
  });

  it("degrades to the still image when the VIDEO step fails (image already landed)", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    referenceToVideo.mockResolvedValue({ ok: false, error: "reel_timeout" });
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

/**
 * ⚠️ THE BURNED BYTES MUST REACH THE LIBRARY.
 *
 * The composed clip exists only in memory, and `reel.url` still points at the WITHOUT-text
 * original — so saving by url would store a clip with no words on it and NOTHING would look
 * broken. The video would play, the asset would bind, the ad would ship wordless.
 */
describe("saving the clip that actually has the words on it", () => {
  // ⚠️ Its OWN setup: this describe sits outside the one above, so that beforeEach does not
  // run here — and without this, saveVideoToAssets.mock.calls[0] is a call from an earlier
  // test and the assertions read a stale argument.
  beforeEach(() => {
    generateOneCreative.mockReset();
    saveImageToAssets.mockReset().mockResolvedValue({ success: true, data: { id: "img-asset-1" } });
    saveVideoToAssets.mockReset().mockResolvedValue({ success: true, data: { id: "vid-asset-1" } });
    referenceToVideo.mockReset().mockResolvedValue({ ok: true, url: "https://cdn/clip.mp4", model: "kling-o1-ref" });
    burnTextPlates.mockReset();
  });

  it("hands the burned bytes to the save, not the original url", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    burnTextPlates.mockResolvedValue({ ok: true, buffer: Buffer.from("burned"), plates: [], tight: false });
    await generateProductMotionVideo(COMMON);
    const args = saveVideoToAssets.mock.calls[0][0];
    expect(args.videoBuffer).toBeInstanceOf(Buffer);
    expect(args.videoBuffer.toString()).toBe("burned");
    expect(args.videoUrl).toBeUndefined();
  });

  // Degrading is fine; saving the wrong file is not.
  it("falls back to the url when the burn was skipped", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    burnTextPlates.mockResolvedValue({ ok: false, error: "no ffmpeg", reason: "tooling_unavailable" });
    await generateProductMotionVideo(COMMON);
    const args = saveVideoToAssets.mock.calls[0][0];
    expect(args.videoUrl).toBe("https://cdn/clip.mp4");
    expect(args.videoBuffer).toBeUndefined();
  });
});

/**
 * ⚠️ THE REFRESH PATH HAS NO FRESH COPY, AND THE CLIP CAME BACK WORDLESS BECAUSE OF IT.
 *
 * regenerateAdMedia passes skipCopy:true on purpose — a media-only regenerate keeps the
 * words the owner already has — so gen.generatedCopy is null there. Live 2026-08-12 that
 * meant adLines({}) returned nothing and the video rendered with no text at all, silently,
 * because a burn with no lines is a legitimate no-op. The copy was never missing; it was on
 * the creative rather than in the generation result.
 */
describe("copy on the refresh path", () => {
  beforeEach(() => {
    generateOneCreative.mockReset();
    saveImageToAssets.mockReset().mockResolvedValue({ success: true, data: { id: "img-asset-1" } });
    saveVideoToAssets.mockReset().mockResolvedValue({ success: true, data: { id: "vid-asset-1" } });
    referenceToVideo.mockReset().mockResolvedValue({ ok: true, url: "https://cdn/clip.mp4", model: "kling-o1-ref" });
    burnTextPlates.mockReset().mockResolvedValue({ ok: true, buffer: Buffer.from("mp4"), plates: [], tight: false });
  });

  it("uses the ad's existing copy when the generation skipped it", async () => {
    // What the refresh path really returns: an image and NO copy.
    generateOneCreative.mockResolvedValue({ imageResult: { ok: true, url: "https://cdn/frame.png" }, generatedCopy: null });
    await generateProductMotionVideo({
      ...COMMON,
      existingCopy: { headline: "Clean pad, one wash.", primary_text: "Toss it in the wash. No scrubbing." },
    });
    expect(burnTextPlates).toHaveBeenCalledTimes(1);
    expect(burnTextPlates.mock.calls[0][0].lines).toContain("Clean pad, one wash.");
  });

  it("prefers freshly generated copy when there is some", async () => {
    generateOneCreative.mockResolvedValue(goodImage);
    await generateProductMotionVideo({ ...COMMON, existingCopy: { headline: "stale headline" } });
    expect(burnTextPlates.mock.calls[0][0].lines).not.toContain("stale headline");
  });

  it("renders the clip anyway when there is no copy at all", async () => {
    generateOneCreative.mockResolvedValue({ imageResult: { ok: true, url: "https://cdn/frame.png" }, generatedCopy: null });
    const out = await generateProductMotionVideo(COMMON);
    expect(out.videoAssetId).toBe("vid-asset-1");
    expect(burnTextPlates).not.toHaveBeenCalled();
  });
});
