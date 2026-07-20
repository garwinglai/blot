import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateTextWithFallback } = vi.hoisted(() => ({
  generateTextWithFallback: vi.fn(),
}));
vi.mock("@/lib/ai/core/router", () => ({ generateTextWithFallback }));

import { analyzeVideoCreative, MAX_INLINE_VIDEO_BYTES, reasonForReadFailure } from "../analyzeVideoCreative";
import { CHAINS, MODELS } from "@/lib/ai/core/modelRegistry";

beforeEach(() => generateTextWithFallback.mockReset());

describe("analyzeVideoCreative", () => {
  it("sends the bytes as a file part on the video-only chain", async () => {
    generateTextWithFallback.mockResolvedValue({ text: "Hook lands at 0:02." });
    const out = await analyzeVideoCreative({ bytes: Buffer.from("MP4"), mimeType: "video/mp4" });

    expect(out).toEqual({ ok: true, analysis: "Hook lands at 0:02." });
    const [tier, options] = generateTextWithFallback.mock.calls[0];
    expect(tier).toBe("video");
    const filePart = options.messages[0].content.find((p) => p.type === "file");
    expect(filePart.mediaType).toBe("video/mp4");
    expect(Buffer.from(filePart.data, "base64").toString()).toBe("MP4");
  });

  it("refuses oversized video with a plain reason instead of guessing", async () => {
    const bytes = Buffer.alloc(MAX_INLINE_VIDEO_BYTES + 1);
    const out = await analyzeVideoCreative({ bytes, mimeType: "video/mp4" });
    expect(out.ok).toBe(false);
    expect(out.reason).toMatch(/18MB/);
    expect(generateTextWithFallback).not.toHaveBeenCalled();
  });

  it("degrades to a reason when the read blows up", async () => {
    // Resolving to null makes the `const { text } = ...` destructure throw
    // inside the try, which exercises the same catch as a provider failure.
    // (A mock whose implementation throws is reported as a test failure by
    // vitest 2.1.9 even when the code under test catches it — reproduced with
    // a bare vi.fn and no app code involved.)
    generateTextWithFallback.mockResolvedValue(null);
    const out = await analyzeVideoCreative({ bytes: Buffer.from("MP4"), mimeType: "video/mp4" });
    expect(out.ok).toBe(false);
    // Nothing in a destructure TypeError points at the provider, so this lands
    // on the file-side wording. Provider-side blame is covered separately.
    expect(out.reason).toMatch(/couldn't read that video/i);
  });

  it("treats an empty analysis as a failure, not a review", async () => {
    generateTextWithFallback.mockResolvedValue({ text: "   " });
    expect((await analyzeVideoCreative({ bytes: Buffer.from("MP4") })).ok).toBe(false);
  });
});

describe("reasonForReadFailure — blame the right thing", () => {
  // Caught in live testing: Gemini billing was depleted and Blot told the user
  // to re-export a perfectly good H.264 MP4, sending them after a fix that
  // could never work.
  const providerErrors = [
    "Your prepayment credits are depleted.",
    "You exceeded your current quota, please check your plan and billing details",
    "Quota exceeded for metric: generate_content_free_tier_requests",
    "429 Too Many Requests",
    "503 Service Unavailable",
    "API key not valid",
  ];
  for (const msg of providerErrors) {
    it(`does not blame the file for: ${msg.slice(0, 40)}`, () => {
      const reason = reasonForReadFailure(new Error(msg));
      expect(reason).toMatch(/on my side/i);
      expect(reason).not.toMatch(/re-export/i);
    });
  }

  it("suggests a re-export only when nothing points at the provider", () => {
    const reason = reasonForReadFailure(new Error("unexpected token in moov atom"));
    expect(reason).toMatch(/re-export/i);
  });

  it("never claims the video was seen", () => {
    for (const msg of [...providerErrors, "corrupt file"]) {
      expect(reasonForReadFailure(new Error(msg))).not.toMatch(/I watched|I saw/i);
    }
  });
});

describe("the video chain never falls back onto a model that can't take video", () => {
  it("contains only Google models", () => {
    // Anthropic and OpenAI accept images and PDFs, not video. A fallback onto
    // one of them would either error or silently drop the video part and let
    // the model hallucinate a description of an ad it never saw.
    expect(CHAINS.video.length).toBeGreaterThan(0);
    for (const key of CHAINS.video) {
      expect(MODELS[key], `unknown model key in video chain: ${key}`).toBeDefined();
      expect(MODELS[key].provider).toBe("Google");
    }
  });
});
