import { describe, it, expect } from "vitest";
import {
  IMAGE_GEN_MODELS, REEL_MODELS, DEFAULT_REEL_MODEL,
  resolveImageModel, resolveReelModel,
} from "../models";

const AUTO = ["auto", undefined, null, ""];

describe("image model Auto", () => {
  // Hard requirement, not a preference: Flux Kontext's multi endpoint is built
  // for ~2 images, so a 3-product composition on it comes back warped.
  it("never picks a model that cannot hold the reference count", () => {
    for (const refCount of [1, 2, 3, 6, 8]) {
      const { entry } = resolveImageModel({ refCount, model: "auto" });
      expect(entry.maxRefs, `${refCount} refs → ${entry.label}`).toBeGreaterThanOrEqual(refCount);
    }
  });

  it("never picks a text-garbling model when the concept renders text", () => {
    const { entry } = resolveImageModel({ refCount: 1, needsText: true, model: "auto" });
    expect(entry.inImageText).toBe(true);
  });

  // The quality bias: the value tier exists for a user who deliberately wants
  // cheap, and Auto should never choose it on their behalf.
  it("does not answer with the value tier", () => {
    const cheapest = Object.values(IMAGE_GEN_MODELS)
      .sort((a, b) => a.quality - b.quality)[0];
    for (const model of AUTO) {
      expect(resolveImageModel({ refCount: 1, model }).entry.id).not.toBe(cheapest.id);
    }
  });

  it("treats every empty model value as Auto", () => {
    const ids = AUTO.map((model) => resolveImageModel({ refCount: 1, model }).entry.id);
    expect(new Set(ids).size).toBe(1);
  });
});

describe("image model manual picks", () => {
  it("honors a manual pick that can serve the call", () => {
    expect(resolveImageModel({ refCount: 2, model: "fluxkontext" }).entry.id).toBe("fluxkontext");
    expect(resolveImageModel({ refCount: 1, model: "seedream4" }).entry.id).toBe("seedream4");
  });

  // Degrade gracefully rather than shipping a warped image — and say why, so the
  // caller can surface it instead of the swap being invisible.
  it("substitutes a capable model and explains the swap", () => {
    const { entry, note } = resolveImageModel({ refCount: 4, model: "fluxkontext" });
    expect(entry.maxRefs).toBeGreaterThanOrEqual(4);
    expect(note).toMatch(/reference image/i);
    expect(note).toContain(entry.label);
  });

  it("substitutes when a manual pick cannot render in-image text", () => {
    const { entry, note } = resolveImageModel({ refCount: 1, needsText: true, model: "seedream4" });
    expect(entry.inImageText).toBe(true);
    expect(note).toMatch(/in-image text/i);
  });

  it("leaves a served manual pick unannotated", () => {
    expect(resolveImageModel({ refCount: 1, model: "nanobanana" }).note).toBeUndefined();
  });
});

describe("video model Auto", () => {
  // Before resolveReelModel existed, "auto" simply missed the REEL_MODELS lookup
  // and fell through to the default — the composer's video Auto toggle did
  // nothing, silently. This is the test that would have caught that.
  it("actually resolves Auto instead of falling through to the default", () => {
    expect(resolveReelModel({ model: "auto" }).entry.id).not.toBe(DEFAULT_REEL_MODEL);
  });

  // Kling, not Veo: Veo refuses benign product scenes the others accept, and at
  // ~$2 a clip it burns a Light plan in five videos. See REEL_QUALITY.
  it("picks the model Auto is tuned for, consistently across empty values", () => {
    for (const model of AUTO) {
      expect(resolveReelModel({ model }).entry.id).toBe("kling3");
    }
  });

  it("honors a manual pick", () => {
    for (const id of Object.keys(REEL_MODELS)) {
      expect(resolveReelModel({ model: id }).entry.id).toBe(id);
    }
  });

  it("falls back to a real catalog entry for an unknown id", () => {
    expect(resolveReelModel({ model: "nope" }).entry).toBe(REEL_MODELS[DEFAULT_REEL_MODEL]);
  });
});
