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
const burnTextPlates = vi.fn();
vi.mock("../burnTextPlates", () => ({ burnTextPlates: (...a) => burnTextPlates(...a) }));
vi.mock("../measureImageRatio", () => ({ measureImageRatio: vi.fn() }));

import { generateReel, referenceToVideo } from "@/services/fal";
import { measureImageRatio } from "../measureImageRatio";
import {
  renderVideo,
  assertApprovedShot,
  MissingApprovedShotError,
  PresenterTestimonyError,
} from "../renderVideo";

const OK = { ok: true, url: "https://fal.media/c.mp4", model: "m" };
const SHOT = "the pad on an oak floor, dog settles onto it";

beforeEach(() => {
  measureImageRatio.mockReset().mockResolvedValue("1:1");
  generateReel.mockReset().mockResolvedValue(OK);
  referenceToVideo.mockReset().mockResolvedValue(OK);
  burnTextPlates.mockReset().mockResolvedValue({
    ok: true, buffer: Buffer.from("mp4"), plates: [{ text: "Hook", anchor: "upper" }], tight: false,
  });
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

  // The script is spokesperson voice, not a testimonial: the original fixture here
  // said "I got this for my dog", which the presenter guard now correctly refuses.
  it("allows a speaking clip once the script is approved", () => {
    expect(assertApprovedShot({ approvedPrompt: SHOT, approvedScript: "It goes straight in the wash", intent: "ugc" }))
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
  it("hands the url back raw by default, saying no words were asked for", async () => {
    const out = await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg" });
    expect(out).toMatchObject({ ...OK, textBurned: false, textSkipped: "no_lines" });
    expect(burnTextPlates).not.toHaveBeenCalled();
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

/**
 * ⚠️ aspect_ratio is the OUTPUT CANVAS, not a crop. Asking for 9:16 around a square
 * product photo PADS it — the first live Ellie Pad clip came back with black bars top
 * and bottom, which no feed placement can use. The frame decides the shape.
 */
describe("the frame decides the shape", () => {
  it("sends the frame's measured ratio, not a hardcoded vertical", async () => {
    measureImageRatio.mockResolvedValue("1:1");
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/square.jpg" });
    expect(generateReel.mock.calls[0][0].aspectRatio).toBe("1:1");
  });

  it("measures a vertical frame as vertical", async () => {
    measureImageRatio.mockResolvedValue("9:16");
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/tall.jpg" });
    expect(generateReel.mock.calls[0][0].aspectRatio).toBe("9:16");
  });

  it("lets an explicit ratio win without paying for a measurement", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", aspectRatio: "4:5" });
    expect(generateReel.mock.calls[0][0].aspectRatio).toBe("4:5");
    expect(measureImageRatio).not.toHaveBeenCalled();
  });

  // Honest about not knowing: an unmeasurable frame falls through to the model's
  // own default rather than guessing a shape and letterboxing on a hunch.
  it("passes undefined when the frame cannot be measured", async () => {
    measureImageRatio.mockResolvedValue(null);
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/weird.tiff" });
    expect(generateReel.mock.calls[0][0].aspectRatio).toBeUndefined();
  });

  // The reference endpoint takes its own ratio and has no frame to measure.
  it("does not measure on the reference path", async () => {
    await renderVideo({ intent: "scene", approvedPrompt: SHOT, referenceImageUrls: ["https://x/p.jpg"] });
    expect(measureImageRatio).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ The one place owner approval is NOT the whole gate. A generated presenter has
 * never used the product, so a first-person claim of using it is the fake testimonial
 * 16 CFR 465 prohibits — and the owner saying yes to the line does not make it lawful.
 */
describe("a presenter may present, but may not testify", () => {
  const TESTIMONY = "I bought mine last spring and my dog loves it.";
  const SPOKESPERSON = "The pad is machine washable. No more tossing disposables.";

  it("refuses a UGC script that speaks as a customer", () => {
    expect(() => assertApprovedShot({ approvedPrompt: SHOT, approvedScript: TESTIMONY, intent: "ugc" }))
      .toThrow(PresenterTestimonyError);
  });

  it("allows the same point in spokesperson voice", () => {
    expect(assertApprovedShot({ approvedPrompt: SHOT, approvedScript: SPOKESPERSON, intent: "ugc" }))
      .toBe(SHOT);
  });

  it("spends nothing when it refuses", async () => {
    await expect(renderVideo({
      intent: "ugc", approvedPrompt: SHOT, approvedScript: TESTIMONY, imageUrl: "https://x/a.jpg",
    })).rejects.toThrow(PresenterTestimonyError);
    expect(generateReel).not.toHaveBeenCalled();
    expect(referenceToVideo).not.toHaveBeenCalled();
  });

  // Not a dead end: the caller has to be able to rewrite and show the new line.
  it("carries guidance explaining the rewrite", async () => {
    let caught = null;
    try { assertApprovedShot({ approvedPrompt: SHOT, approvedScript: TESTIMONY, intent: "ugc" }); }
    catch (e) { caught = e; }
    expect(caught.code).toBe("presenter_testimony");
    expect(caught.guidance).toMatch(/spokesperson voice/);
    expect(caught.matched.length).toBeGreaterThan(0);
  });

  // A silent product clip has no speaker, so there is nobody to testify.
  it("does not police a silent intent's shot text", () => {
    expect(assertApprovedShot({ approvedPrompt: "I bought mine, push in on it", intent: "motion" }))
      .toBeTruthy();
  });

  // A missing script is a different failure with a different fix, so the errors
  // must stay distinguishable rather than collapsing into one.
  it("keeps 'nobody read it' separate from 'the words must change'", () => {
    let missing = null;
    try { assertApprovedShot({ approvedPrompt: SHOT, intent: "ugc" }); } catch (e) { missing = e; }
    expect(missing).toBeInstanceOf(MissingApprovedShotError);
    expect(missing).not.toBeInstanceOf(PresenterTestimonyError);
  });
});

/**
 * ⚠️ The words are burned on AFTER the model, for every path, so none of them can forget.
 * No video model holds type — see burnTextPlates — and a generated frame could only ever
 * carry ONE line for a whole clip anyway.
 */
describe("the ad's words", () => {
  const withLines = (over = {}) => renderVideo({
    intent: "scene", approvedPrompt: SHOT, referenceImageUrls: ["https://x/p.jpg"],
    lines: ["Still tossing pads?", "Machine washable"], ...over,
  });

  it("burns them onto the rendered clip", async () => {
    const out = await withLines();
    expect(burnTextPlates).toHaveBeenCalledTimes(1);
    expect(burnTextPlates.mock.calls[0][0].lines).toEqual(["Still tossing pads?", "Machine washable"]);
    expect(out.textBurned).toBe(true);
    expect(out.buffer).toBeInstanceOf(Buffer);
  });

  it("burns for the animate path too, not just the reference path", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", lines: ["Hook"] });
    expect(burnTextPlates).toHaveBeenCalledTimes(1);
  });

  it("passes a brand colour through when given one", async () => {
    await withLines({ textColor: "#C4552F" });
    expect(burnTextPlates.mock.calls[0][0].color).toBe("#C4552F");
  });

  it("ignores blank lines rather than burning an empty plate", async () => {
    await renderVideo({ intent: "motion", approvedPrompt: SHOT, imageUrl: "https://x/a.jpg", lines: ["  ", ""] });
    expect(burnTextPlates).not.toHaveBeenCalled();
  });

  // ⚠️ THE CLIP IS ALREADY PAID FOR. A caption failure must cost the words, not the ad.
  it("ships the clip without words when the burn fails", async () => {
    burnTextPlates.mockResolvedValue({ ok: false, error: "no ffmpeg", reason: "tooling_unavailable" });
    const out = await withLines();
    expect(out.ok).toBe(true);
    expect(out.url).toBe(OK.url);
    expect(out.textBurned).toBe(false);
    expect(out.textSkipped).toBe("tooling_unavailable");
  });

  it("does not burn when the render itself failed", async () => {
    referenceToVideo.mockResolvedValue({ ok: false, error: "content policy" });
    const out = await withLines();
    expect(out.ok).toBe(false);
    expect(burnTextPlates).not.toHaveBeenCalled();
  });

  it("reports a tight timeline so the caller can say the words are a lot for the seconds", async () => {
    burnTextPlates.mockResolvedValue({ ok: true, buffer: Buffer.from("x"), plates: [], tight: true });
    expect((await withLines()).textTight).toBe(true);
  });

  it("still flags a chat destination for persisting, with the burned bytes", async () => {
    const out = await withLines({ destination: { kind: "chat" } });
    expect(out.needsPersist).toBe(true);
    expect(out.textBurned).toBe(true);
  });
});
