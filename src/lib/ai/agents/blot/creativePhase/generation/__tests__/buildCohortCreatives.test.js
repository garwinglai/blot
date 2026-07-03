import { describe, it, expect } from "vitest";
import { runPool, resolveBoxMode } from "../buildCohortCreatives";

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
  const urls = {
    [AS_IS_ID]: "https://cdn/asis.png",
    [SEED_ID]: "https://cdn/seed.png",
  };

  it("returns as_is for an ad-ready provided image", () => {
    const box = { provided_image: { asset_id: AS_IS_ID, ad_ready: true } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "as_is",
      seedUrls: ["https://cdn/asis.png"],
    });
  });

  it("returns seed for a provided image that is NOT ad-ready", () => {
    const box = { provided_image: { asset_id: SEED_ID, ad_ready: false } };
    expect(resolveBoxMode(box, urls)).toEqual({
      mode: "seed",
      seedUrls: ["https://cdn/seed.png"],
    });
  });

  it("returns generate when no image is earmarked", () => {
    const box = { provided_image: null };
    expect(resolveBoxMode(box, urls)).toEqual({ mode: "generate", seedUrls: null });
  });

  it("falls back to generate when the provided asset_id has no resolvable URL", () => {
    const box = { provided_image: { asset_id: "cccccccc-cccc-cccc-cccc-cccccccccccc", ad_ready: true } };
    expect(resolveBoxMode(box, urls)).toEqual({ mode: "generate", seedUrls: null });
  });

  it("treats a missing provided_image safely", () => {
    expect(resolveBoxMode({}, urls)).toEqual({ mode: "generate", seedUrls: null });
    expect(resolveBoxMode(null, urls)).toEqual({ mode: "generate", seedUrls: null });
  });
});
