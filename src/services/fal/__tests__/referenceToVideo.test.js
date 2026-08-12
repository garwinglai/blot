import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../run", () => ({
  runFalOpQueued: vi.fn(),
  extractVideoUrl: (d) => d?.video?.url || null,
}));

import { runFalOpQueued } from "../run";
import { referenceToVideo } from "../referenceToVideo";
import { REFERENCE_VIDEO_MODEL } from "../models";

const OK = { ok: true, data: { video: { url: "https://fal.media/clip.mp4" } } };
const PROMPT = "@Image1 sits on a warm oak floor as afternoon light moves across it";

beforeEach(() => {
  runFalOpQueued.mockReset();
  runFalOpQueued.mockResolvedValue(OK);
});

const input = () => runFalOpQueued.mock.calls[0][0].input;

describe("referenceToVideo", () => {
  it("passes simple references as image_urls, addressable as @Image1", async () => {
    const out = await referenceToVideo({ imageUrls: ["https://x/pad.jpg"], prompt: PROMPT });
    expect(out).toEqual({ ok: true, url: "https://fal.media/clip.mp4", model: REFERENCE_VIDEO_MODEL.id });
    expect(input().image_urls).toEqual(["https://x/pad.jpg"]);
    expect(input().prompt).toBe(PROMPT);
  });

  // Duration is a STRING on this endpoint, unlike the Seedance i2v entry where it
  // is an integer. Sending a number is silently wrong.
  it("sends duration as a string", async () => {
    await referenceToVideo({ imageUrls: ["https://x/a.jpg"], prompt: PROMPT, durationSec: 10 });
    expect(input().duration).toBe("10");
    expect(typeof input().duration).toBe("string");
  });

  // Fal defaults this endpoint to 16:9; an ad in the feed is vertical or square, so
  // ours has to default the other way or every clip ships letterboxed.
  it("defaults to 9:16 rather than the endpoint's 16:9", async () => {
    await referenceToVideo({ imageUrls: ["https://x/a.jpg"], prompt: PROMPT });
    expect(input().aspect_ratio).toBe("9:16");
  });

  it("honors an explicit ratio", async () => {
    await referenceToVideo({ imageUrls: ["https://x/a.jpg"], prompt: PROMPT, aspectRatio: "1:1" });
    expect(input().aspect_ratio).toBe("1:1");
  });

  it("passes identity-locked elements through untouched", async () => {
    const elements = [{ frontal_image_url: "https://x/face.jpg", reference_image_urls: ["https://x/side.jpg"] }];
    await referenceToVideo({ elements, prompt: "@Element1 holds the pad" });
    expect(input().elements).toEqual(elements);
    expect(input().image_urls).toBeUndefined();
  });

  it("omits both keys when the other is empty, rather than sending null", async () => {
    await referenceToVideo({ imageUrls: ["https://x/a.jpg"], prompt: PROMPT });
    expect("elements" in input()).toBe(false);
  });

  describe("refusing to pay for a call Fal would reject", () => {
    // ⚠️ elements + reference images + start frame share ONE ceiling of 7. Over it,
    // Fal rejects the whole request — so this must fail here, unbilled.
    it("stops above the combined input ceiling, counting elements' own angles", async () => {
      const elements = [
        { frontal_image_url: "f1", reference_image_urls: ["a", "b", "c"] }, // 4
        { frontal_image_url: "f2", reference_image_urls: ["d", "e", "f"] }, // 4 → 8
      ];
      const out = await referenceToVideo({ elements, prompt: PROMPT });
      expect(out.ok).toBe(false);
      expect(out.error).toMatch(/Too many references/);
      expect(out.suggestion).toMatch(/at most 7/);
      expect(runFalOpQueued).not.toHaveBeenCalled();
    });

    it("allows exactly the ceiling", async () => {
      const out = await referenceToVideo({ imageUrls: ["a", "b", "c", "d", "e", "f", "g"], prompt: PROMPT });
      expect(out.ok).toBe(true);
    });

    it("stops on a prompt past the model's character limit", async () => {
      const out = await referenceToVideo({ imageUrls: ["a"], prompt: "x".repeat(2501) });
      expect(out.ok).toBe(false);
      expect(out.suggestion).toMatch(/2500/);
      expect(runFalOpQueued).not.toHaveBeenCalled();
    });
  });

  describe("bad input", () => {
    // With no reference the model invents a lookalike product, which is the exact
    // failure this whole function exists to avoid. Refuse rather than render it.
    it("refuses with no reference at all", async () => {
      const out = await referenceToVideo({ prompt: PROMPT });
      expect(out.ok).toBe(false);
      expect(out.suggestion).toMatch(/real product/);
      expect(runFalOpQueued).not.toHaveBeenCalled();
    });

    it("refuses an element with no frontal image", async () => {
      const out = await referenceToVideo({ elements: [{ reference_image_urls: ["a"] }], prompt: PROMPT });
      expect(out.ok).toBe(false);
      expect(runFalOpQueued).not.toHaveBeenCalled();
    });

    it("refuses an empty prompt", async () => {
      const out = await referenceToVideo({ imageUrls: ["a"], prompt: "   " });
      expect(out.ok).toBe(false);
      expect(out.error).toMatch(/No shot direction/);
      expect(runFalOpQueued).not.toHaveBeenCalled();
    });
  });

  describe("cost safety", () => {
    // Billed per second. A retry on timeout bills the whole clip a second time for
    // work the user may already have been charged for.
    /**
     * ⚠️ THIS USED TO ASSERT maxRetries: 0 — "never silently re-bill a timeout". The render is
     * queued now, so there is no retry loop to disable and a slow queue no longer wastes the
     * clip: it is handed back to be collected. The money rule is the same, the mechanism moved.
     */
    it("hands a slow render back instead of abandoning or re-billing it", async () => {
      runFalOpQueued.mockResolvedValue({
        ok: false, handedOff: true, requestId: "req_1", slug: "fal-ai/kling", op: "reference_reel",
        reservedSplit: { reservationId: "r1" },
      });
      const out = await referenceToVideo({ imageUrls: ["a"], prompt: PROMPT });
      // Passed through intact — the handle is the only way the clip is ever collected.
      expect(out.handedOff).toBe(true);
      expect(out.requestId).toBe("req_1");
      // And submitted exactly once.
      expect(runFalOpQueued).toHaveBeenCalledTimes(1);
    });

    it("waits in-turn only as long as the request can afford", async () => {
      await referenceToVideo({ imageUrls: ["a"], prompt: PROMPT });
      const { budgetMs } = runFalOpQueued.mock.calls[0][0];
      // Under the 300s route ceiling, with room left for the burn, the upload and the reply.
      expect(budgetMs).toBeLessThan(300_000 - 60_000);
    });

    it("passes the meter through so the clip is billed to the user", async () => {
      const meter = { tier: "video" };
      await referenceToVideo({ imageUrls: ["a"], prompt: PROMPT, meter });
      expect(runFalOpQueued.mock.calls[0][0].meter).toBe(meter);
    });
  });

  it("surfaces a Fal failure unchanged", async () => {
    runFalOpQueued.mockResolvedValue({ ok: false, error: "content policy", suggestion: "reword it" });
    const out = await referenceToVideo({ imageUrls: ["a"], prompt: PROMPT });
    expect(out).toEqual({ ok: false, error: "content policy", suggestion: "reword it" });
  });

  it("reports a missing clip rather than returning ok with no url", async () => {
    runFalOpQueued.mockResolvedValue({ ok: true, data: {} });
    const out = await referenceToVideo({ imageUrls: ["a"], prompt: PROMPT });
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/no clip/);
  });
});
