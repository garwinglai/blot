import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { generateTextWithFallback } = vi.hoisted(() => ({ generateTextWithFallback: vi.fn() }));
// analyzeVideoCreative (for MAX_INLINE_VIDEO_BYTES) also imports from the router,
// so mocking the module covers both imports.
vi.mock("@/lib/ai/core/router", () => ({ generateTextWithFallback }));

import { describeProvidedVideo } from "../describeProvidedVideo";
import { MAX_INLINE_VIDEO_BYTES } from "@/lib/ai/agents/blot/simple/analyzeVideoCreative";

function fetchReturns(byteLength) {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(byteLength),
  });
}

describe("describeProvidedVideo", () => {
  beforeEach(() => {
    generateTextWithFallback.mockReset();
    fetchReturns(1000);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses DEPICTS / LEADS_WITH / TEXT_OVERLAY into structured fields", async () => {
    generateTextWithFallback.mockResolvedValue({
      text: [
        "DEPICTS: a barista pours latte art in a bright cafe",
        "LEADS_WITH: craft quality",
        "TEXT_OVERLAY: yes",
      ].join("\n"),
    });
    const out = await describeProvidedVideo({ url: "https://cdn/reel.mp4", mimeType: "video/mp4" });
    expect(out).toEqual({
      depicts: "a barista pours latte art in a bright cafe",
      leads_with: "craft quality",
      has_text_overlay: true,
    });
  });

  it("treats LEADS_WITH: NONE as no angle", async () => {
    generateTextWithFallback.mockResolvedValue({
      text: "DEPICTS: product spinning on white\nLEADS_WITH: NONE\nTEXT_OVERLAY: no",
    });
    const out = await describeProvidedVideo({ url: "https://cdn/x.mp4" });
    expect(out.leads_with).toBeNull();
    expect(out.has_text_overlay).toBe(false);
    expect(out.depicts).toBe("product spinning on white");
  });

  it("sends the video as a base64 file part on the video chain", async () => {
    generateTextWithFallback.mockResolvedValue({ text: "DEPICTS: x\nLEADS_WITH: NONE\nTEXT_OVERLAY: no" });
    await describeProvidedVideo({ url: "https://cdn/x.mp4", mimeType: "video/quicktime" });
    const [tier, opts] = generateTextWithFallback.mock.calls[0];
    expect(tier).toBe("video");
    const filePart = opts.messages[0].content.find((p) => p.type === "file");
    expect(filePart).toBeTruthy();
    expect(filePart.mediaType).toBe("video/quicktime");
  });

  it("returns neutral without fetching when no url is given", async () => {
    const out = await describeProvidedVideo({});
    expect(global.fetch).not.toHaveBeenCalled();
    expect(generateTextWithFallback).not.toHaveBeenCalled();
    expect(out).toEqual({ depicts: null, leads_with: null, has_text_overlay: false });
  });

  it("stays neutral (no model call) when the clip exceeds the inline cap", async () => {
    fetchReturns(MAX_INLINE_VIDEO_BYTES + 1);
    const out = await describeProvidedVideo({ url: "https://cdn/big.mp4" });
    expect(generateTextWithFallback).not.toHaveBeenCalled();
    expect(out).toEqual({ depicts: null, leads_with: null, has_text_overlay: false });
  });

  it("degrades to describe_failed when the fetch fails", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const out = await describeProvidedVideo({ url: "https://cdn/missing.mp4" });
    expect(out.describe_failed).toBe(true);
    expect(out.depicts).toBeNull();
  });

  it("degrades to describe_failed when the model read throws", async () => {
    generateTextWithFallback.mockRejectedValue(new Error("provider down"));
    const out = await describeProvidedVideo({ url: "https://cdn/x.mp4" });
    expect(out.describe_failed).toBe(true);
    expect(out.leads_with).toBeNull();
  });
});
