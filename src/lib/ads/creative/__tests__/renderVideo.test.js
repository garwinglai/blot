import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/fal", () => ({
  generateReel: vi.fn(),
  referenceToVideo: vi.fn(),
}));
vi.mock("@/lib/ai/agents/blot/imageTools/imageProgress", () => ({
  startImageProgress: vi.fn(() => ({ advance: vi.fn(), finish: vi.fn(), clear: vi.fn() })),
  clearImageProgress: vi.fn(),
}));
vi.mock("@/lib/billing/credits", () => ({ meterFor: vi.fn(() => ({ from: "ctx" })) }));

import { generateReel, referenceToVideo } from "@/services/fal";
import { renderVideo, assertApprovedShot, MissingApprovedShotError } from "../renderVideo";

const OK = { ok: true, url: "https://fal.media/c.mp4", model: "m" };
const SHOT = "the pad on an oak floor, dog settles onto it";

beforeEach(() => {
  generateReel.mockReset().mockResolvedValue(OK);
  referenceToVideo.mockReset().mockResolvedValue(OK);
});

/**
 * ⚠️ THE GATE. A clip is $0.56-$2.00 against ~$0.04 for a still and takes minutes,
 * so an unreviewed video wastes 10-50x what an unreviewed picture does.
 */
describe("the gate", () => {
  it("throws without an approved shot, before anything is called", async () => {
    await expect(renderVideo({ intent: "motion", imageUrl: "https://x/a.jpg" }))
      .rejects.toThrow(MissingApprovedShotError);
    expect(generateReel).not.toHaveBeenCalled();
    expect(referenceToVideo).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only shot as absent", () => {
    expect(() => assertApprovedShot({ approvedPrompt: "   ", intent: "motion" }))
      .toThrow(MissingApprovedShotError);
  });

  // A voice making a claim is invisible in a thumbnail, so it cannot be caught by
  // looking at the output. The script has to be approved text.
  it("refuses a SPEAKING clip with a shot but no script", () => {
    expect(() => assertApprovedShot({ approvedPrompt: SHOT, intent: "ugc" }))
      .toThrow(/without an approved script/);
  });

  it("allows a speaking clip once the script is approved", () => {
    expect(assertApprovedShot({ approvedPrompt: SHOT, approvedScript: "I got this for my dog", intent: "ugc" }))
      .toBe(SHOT);
  });

  it("does not demand a script from a silent intent", () => {
    expect(assertApprovedShot({ approvedPrompt: SHOT, intent: "motion" })).toBe(SHOT);
    expect(assertApprovedShot({ approvedPrompt: SHOT, intent: "scene" })).toBe(SHOT);
  });

  // A gate error is a programming bug, not a service outage. Swallowing it into
  // {ok:false} would read as "the video service is down" and hide the attempt.
  it("lets the gate error escape rather than returning a friendly failure", async () => {
    let caught = null;
    try { await renderVideo({ intent: "ugc", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg" }); }
    catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(MissingApprovedShotError);
    expect(caught.code).toBe("missing_approved_shot");
  });
});

describe("routing", () => {
  it("animates the frame when there are no references", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg" });
    expect(generateReel).toHaveBeenCalledTimes(1);
    expect(referenceToVideo).not.toHaveBeenCalled();
    expect(generateReel.mock.calls[0][0].prompt).toBe(SHOT);
  });

  it("builds a scene when references are supplied", async () => {
    await renderVideo({ intent: "scene", approvedPrompt: SHOT, referenceImageUrls: ["https://x/p.jpg"] });
    expect(referenceToVideo).toHaveBeenCalledTimes(1);
    expect(generateReel).not.toHaveBeenCalled();
  });

  it("prefers references over a frame when both are given", async () => {
    await renderVideo({ intent: "scene", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", referenceImageUrls: ["https://x/p.jpg"] });
    expect(referenceToVideo).toHaveBeenCalledTimes(1);
    expect(generateReel).not.toHaveBeenCalled();
  });

  it("routes identity-locked elements to the reference path", async () => {
    await renderVideo({
      intent: "scene", approvedPrompt: SHOT,
      elements: [{ frontal_image_url: "https://x/f.jpg", reference_image_urls: ["https://x/s.jpg"] }],
    });
    expect(referenceToVideo).toHaveBeenCalledTimes(1);
  });

  it("fails cleanly with nothing to build from, without calling a model", async () => {
    const out = await renderVideo({ intent: "motion", approvedPrompt: SHOT });
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/Nothing to build the clip from/);
    expect(generateReel).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ An undefined meter does not throw — Fal bills US and the user is never
 * charged. generateProductMotionVideo is handed a meter and has NO ctx, so the
 * explicit one has to win.
 */
describe("metering", () => {
  it("uses an explicit meter when there is no ctx", async () => {
    const meter = { explicit: true };
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", meter });
    expect(generateReel.mock.calls[0][0].meter).toBe(meter);
  });

  it("falls back to the ctx-derived meter when none is passed", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", ctx: {} });
    expect(generateReel.mock.calls[0][0].meter).toEqual({ from: "ctx" });
  });

  it("meters the reference path too", async () => {
    const meter = { explicit: true };
    await renderVideo({ intent: "scene", approvedPrompt: SHOT, referenceImageUrls: ["https://x/p.jpg"], meter });
    expect(referenceToVideo.mock.calls[0][0].meter).toBe(meter);
  });
});

/**
 * ⚠️ Fal runs a content check on GENERATED AUDIO that false-flags benign product
 * scenes, so a silent product clip must be able to ask for silence. Dropping this
 * in the migration would have broken clips that already worked.
 */
describe("audio", () => {
  it("threads generateAudio:false to the animate path", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", generateAudio: false });
    expect(generateReel.mock.calls[0][0].generateAudio).toBe(false);
  });

  it("omits the flag entirely when unset, so the model default stands", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg" });
    expect("generateAudio" in generateReel.mock.calls[0][0]).toBe(false);
  });
});

describe("failures", () => {
  it("prefers the model's own error over the generic copy", async () => {
    generateReel.mockResolvedValue({ ok: false, error: "content policy", suggestion: "reword" });
    const out = await renderVideo({
      intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg",
      errorCopy: { error: "Couldn't animate that.", suggestion: "generic" },
    });
    expect(out.error).toBe("content policy");
    expect(out.suggestion).toBe("reword");
  });

  it("falls back to errorCopy when the model gives no reason", async () => {
    generateReel.mockResolvedValue({ ok: false });
    const out = await renderVideo({
      intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg",
      errorCopy: { error: "Couldn't animate that.", suggestion: "try later" },
    });
    expect(out.error).toBe("Couldn't animate that.");
  });
});

describe("destination", () => {
  it("hands the url back raw by default", async () => {
    const out = await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg" });
    expect(out).toEqual(OK);
  });

  // Video persists through the videos bucket + finalize flow, NOT
  // emitGeneratedImage — writing an image row for a clip would be wrong.
  it("flags a chat destination for the caller to persist", async () => {
    const out = await renderVideo({
      intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg",
      destination: { kind: "chat" },
    });
    expect(out.needsPersist).toBe(true);
  });
});
