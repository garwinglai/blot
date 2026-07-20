import { describe, it, expect, vi, beforeEach } from "vitest";

const { resolveAssetMedia, analyzeVideoCreative } = vi.hoisted(() => ({
  resolveAssetMedia: vi.fn(),
  analyzeVideoCreative: vi.fn(),
}));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetMedia }));
vi.mock("../analyzeVideoCreative", () => ({ analyzeVideoCreative }));
vi.mock("@/lib/billing/credits", () => ({ meterForLLM: () => undefined }));

import { createCritiqueCreativeTool } from "../critiqueCreative";

const CTX = { supabase: {}, userId: "u1" };
const IMG_ID = "img-1";
const VID_ID = "vid-1";

function mockFetchBytes(bytes = Buffer.from("PIXELS")) {
  global.fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => bytes }));
}

beforeEach(() => {
  resolveAssetMedia.mockReset();
  analyzeVideoCreative.mockReset();
  mockFetchBytes();
});

describe("critique_creative — image path sends real pixels to the chat model", () => {
  beforeEach(() => {
    resolveAssetMedia.mockResolvedValue({
      [IMG_ID]: { url: "https://cdn/one.jpg", mimeType: "image/jpeg", isVideo: false },
    });
  });

  it("attaches the image as a media part so Blot sees it natively", async () => {
    // The whole point: no description middleman. The classification pass gives
    // ~15 words of `depicts`, which can't support design feedback.
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: IMG_ID });
    expect(out).toMatchObject({ ok: true, media_type: "image", reviewed: true });

    const model = t.toModelOutput({ output: out });
    const media = model.value.filter((p) => p.type === "media");
    expect(media).toHaveLength(1);
    expect(media[0].mediaType).toBe("image/jpeg");
    expect(Buffer.from(media[0].data, "base64").toString()).toBe("PIXELS");
  });

  it("keeps the heavy bytes OUT of the execute return (the UI/SSE payload)", async () => {
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: IMG_ID });
    expect(JSON.stringify(out)).not.toContain("PIXELS");
  });

  it("threads the owner's specific ask into the model prompt", async () => {
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: IMG_ID, goal: "does the headline read on mobile" });
    const text = t.toModelOutput({ output: out }).value[0].text;
    expect(text).toContain("does the headline read on mobile");
  });

  it("never calls the video reader for an image", async () => {
    const t = createCritiqueCreativeTool(CTX);
    await t.execute({ asset_id: IMG_ID });
    expect(analyzeVideoCreative).not.toHaveBeenCalled();
  });
});

describe("critique_creative — video path is read by Gemini, not claimed as seen", () => {
  beforeEach(() => {
    resolveAssetMedia.mockResolvedValue({
      [VID_ID]: { url: "https://cdn/reel.mp4", mimeType: "video/mp4", isVideo: true },
    });
  });

  it("routes a video to analyzeVideoCreative and returns its read as text", async () => {
    analyzeVideoCreative.mockResolvedValue({ ok: true, analysis: "Hook is weak at 0:01." });
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: VID_ID });
    expect(out).toMatchObject({ ok: true, media_type: "video" });

    const model = t.toModelOutput({ output: out });
    expect(model.value.every((p) => p.type === "text")).toBe(true);
    expect(model.value[0].text).toContain("Hook is weak at 0:01.");
  });

  it("tells Blot it did NOT watch the video itself", async () => {
    // Otherwise Blot narrates "I watched your ad and..." off a secondhand read.
    analyzeVideoCreative.mockResolvedValue({ ok: true, analysis: "..." });
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: VID_ID });
    const text = t.toModelOutput({ output: out }).value[0].text;
    expect(text).toMatch(/cannot watch video yourself/i);
    expect(text).toMatch(/do not say you watched it/i);
  });

  it("surfaces the reason when the video read fails, and claims nothing", async () => {
    analyzeVideoCreative.mockResolvedValue({ ok: false, reason: "That video is 40MB..." });
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: VID_ID });
    expect(out.ok).toBe(false);
    expect(t.toModelOutput({ output: out }).value[0].text).toContain("40MB");
  });
});

describe("critique_creative — failure modes stay honest", () => {
  it("reports a missing asset instead of inventing a critique", async () => {
    resolveAssetMedia.mockResolvedValue({});
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: "nope" });
    expect(out.ok).toBe(false);
    expect(t.toModelOutput({ output: out }).value[0].text).toMatch(/couldn't find/i);
  });

  it("reports a failed download instead of throwing", async () => {
    resolveAssetMedia.mockResolvedValue({
      [IMG_ID]: { url: "https://cdn/one.jpg", mimeType: "image/jpeg", isVideo: false },
    });
    global.fetch = vi.fn(async () => ({ ok: false, status: 403 }));
    const t = createCritiqueCreativeTool(CTX);
    const out = await t.execute({ asset_id: IMG_ID });
    expect(out.ok).toBe(false);
    expect(t.toModelOutput({ output: out }).value[0].text).toMatch(/couldn't open/i);
  });

  it("requires auth", async () => {
    const t = createCritiqueCreativeTool({});
    expect(await t.execute({ asset_id: IMG_ID })).toMatchObject({ ok: false });
  });
});
