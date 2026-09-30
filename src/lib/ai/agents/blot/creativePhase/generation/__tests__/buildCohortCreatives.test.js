import { describe, it, expect } from "vitest";
import { runPool, resolveBoxMode, pictureWordsForBox, ctaFor } from "../buildCohortCreatives";

describe("runPool", () => {
  it("processes every item, index-aligned to the input", async () => {
    const items = [1, 2, 3, 4, 5];
    const out = await runPool(items, async (n) => n * 2, 2);
    expect(out).toEqual([2, 4, 6, 8, 10]);
  });

  it("never exceeds the concurrency width in flight at once", async () => {
    let inFlight = 0;
    let peak = 0;
    const items = Array.from({ length: 10 }, (_, i) => i);
    await runPool(
      items,
      async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
      },
      3,
    );
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("still completes when concurrency exceeds the item count", async () => {
    const out = await runPool([1, 2], async (n) => n + 1, 8);
    expect(out).toEqual([2, 3]);
  });

  it("handles an empty list without hanging", async () => {
    const out = await runPool([], async (n) => n, 3);
    expect(out).toEqual([]);
  });
});

describe("resolveBoxMode", () => {
  const AS_IS_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const SEED_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const REF_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
  const urls = {
    [AS_IS_ID]: "https://cdn/asis.png",
    [SEED_ID]: "https://cdn/seed.png",
    [REF_ID]: "https://cdn/ref.png",
  };

  it("returns as_is for a drop_in provided image", () => {
    const box = { provided_image: { asset_id: AS_IS_ID, use: "drop_in" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "as_is",
      seedUrls: ["https://cdn/asis.png"],
      referenceUrl: null,
      replicateExactly: false,
    });
  });

  it("returns reference (style source, no product seed) for a like_this image", () => {
    const box = { provided_image: { asset_id: REF_ID, use: "like_this" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "reference",
      seedUrls: null,
      referenceUrl: "https://cdn/ref.png",
      replicateExactly: false,
    });
  });

  it("returns reference + EXACT for a replicate image", () => {
    // "Copy this ad" must reach buildReplicationInstruction as fidelity:exact.
    // Before this the build path had no exact mode at all, so a user who asked
    // for a copy always got an inspired restage of the scene instead.
    const box = { provided_image: { asset_id: REF_ID, use: "replicate" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "reference",
      seedUrls: null,
      referenceUrl: "https://cdn/ref.png",
      replicateExactly: true,
    });
  });

  it("reads a REFERENCE ad's url off the box (no asset_id to resolve)", () => {
    // A Research reference has no library row, so it travels as a url. Resolving
    // only through urlByAssetId is what sent this box to 'generate'.
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const box = { provided_image: { asset_id: null, url: REF_URL, use: "replicate" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "reference",
      seedUrls: null,
      referenceUrl: REF_URL,
      replicateExactly: true,
    });
  });

  it("a reference url with use like_this stays INSPIRED", () => {
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const box = { provided_image: { asset_id: null, url: REF_URL, use: "like_this" } };
    expect(resolveBoxMode(box, urls)).toMatchObject({
      mode: "reference",
      referenceUrl: REF_URL,
      replicateExactly: false,
    });
  });

  it("prefers the box's own url over a stale asset lookup", () => {
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const box = { provided_image: { asset_id: SEED_ID, url: REF_URL, use: "replicate" } };
    expect(resolveBoxMode(box, urls).referenceUrl).toBe(REF_URL);
  });

  it("returns seed for a seed-use provided image", () => {
    const box = { provided_image: { asset_id: SEED_ID, use: "seed" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "seed",
      seedUrls: ["https://cdn/seed.png"],
      referenceUrl: null,
      replicateExactly: false,
    });
  });

  it("legacy: ad_ready true → as_is, false → seed (multi-turn vision path)", () => {
    expect(resolveBoxMode({ provided_image: { asset_id: AS_IS_ID, ad_ready: true } }, urls)).toEqual({
      mode: "as_is",
      seedUrls: ["https://cdn/asis.png"],
      referenceUrl: null,
      replicateExactly: false,
    });
    expect(resolveBoxMode({ provided_image: { asset_id: SEED_ID, ad_ready: false } }, urls)).toEqual({
      mode: "seed",
      seedUrls: ["https://cdn/seed.png"],
      referenceUrl: null,
      replicateExactly: false,
    });
  });

  it("returns generate when no image is earmarked", () => {
    const box = { provided_image: null };
    expect(resolveBoxMode(box, urls)).toEqual({ mode: "generate", seedUrls: null, referenceUrl: null, replicateExactly: false });
  });

  // The user earmarked an image for this ad and it cannot be loaded. That is a
  // failure to report, not a licence to invent a different ad — the flag is what
  // lets the builder tell the two apart.
  it("flags an unresolvable provided asset_id instead of silently generating", () => {
    const box = { provided_image: { asset_id: "cccccccc-cccc-cccc-cccc-cccccccccccc", use: "drop_in" } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "generate",
      seedUrls: null,
      referenceUrl: null,
      replicateExactly: false,
      unresolvedProvidedImage: true,
    });
  });

  it("does not flag a box that never had an image earmarked", () => {
    expect(resolveBoxMode({ provided_image: null }, urls).unresolvedProvidedImage).toBeUndefined();
    expect(resolveBoxMode({}, urls).unresolvedProvidedImage).toBeUndefined();
  });

  it("treats a missing provided_image safely", () => {
    expect(resolveBoxMode({}, urls)).toEqual({ mode: "generate", seedUrls: null, referenceUrl: null, replicateExactly: false });
    expect(resolveBoxMode(null, urls)).toEqual({ mode: "generate", seedUrls: null, referenceUrl: null, replicateExactly: false });
  });
});

describe("pictureWordsForBox", () => {
  const briefs = { 0: { overlay_text: "One chat runs your whole Meta campaign" } };

  /**
   * Live 2026-08-19: the owner gave three exact headlines and approved them, and all
   * three ads rendered something else. The approved shot was never consulted.
   */
  it("uses the words the owner approved, over the later machine pass", () => {
    const box = { ad_index: 0, approved_scene: { on_image_text: "Meta campaigns that run themselves" } };
    expect(pictureWordsForBox(box, briefs)).toBe("Meta campaigns that run themselves");
  });

  it("falls back to the cohort brief when the shot carries no words", () => {
    const box = { ad_index: 0, approved_scene: { on_image_text: null } };
    expect(pictureWordsForBox(box, briefs)).toBe("One chat runs your whole Meta campaign");
    expect(pictureWordsForBox({ ad_index: 0 }, briefs)).toBe("One chat runs your whole Meta campaign");
  });

  it("is null when neither pass wrote any", () => {
    expect(pictureWordsForBox({ ad_index: 1, approved_scene: null }, briefs)).toBeNull();
    expect(pictureWordsForBox(null, null)).toBeNull();
  });
});

describe("ctaFor", () => {
  it("ships the button agreed with the copy, and the generated one only when none was", () => {
    expect(ctaFor({ agreed_copy: { headline: "h", cta: "SIGN_UP" } }, "SHOP_NOW")).toBe("SIGN_UP");
    expect(ctaFor({ agreed_copy: { headline: "h" } }, "SHOP_NOW")).toBe("SHOP_NOW");
    expect(ctaFor(null, null)).toBeNull();
  });
});
