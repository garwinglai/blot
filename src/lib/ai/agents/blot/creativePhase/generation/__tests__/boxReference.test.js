/**
 * A draft box built from an ad the owner gave to copy is written and drawn on v2 with it
 * (migration item 4, 2026-10-03).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: vi.fn(async (_s, _u, ids) => ({ [ids[0]]: `https://cdn/${ids[0]}.png` })) }));
vi.mock("@/lib/ads/creative/v2/reference/readReference", () => ({ readReference: vi.fn(async () => ({ kind: "review card", words: [] })) }));
vi.mock("@/lib/ai/agents/blot/imageTools/makeChatAds", () => ({ writeChatIdeas: vi.fn() }));

const { boxReference, readBoxReference, isReferenceBox } = await import("../boxReference");
const { needsWriting } = await import("../writeOpenBoxes");

describe("the reference a box is built from", () => {
  it("is exact for replicate and like for like_this, resolved from its asset", async () => {
    expect(await boxReference({}, "u", { provided_image: { asset_id: "a1", use: "replicate" } })).toEqual({ url: "https://cdn/a1.png", mode: "exact" });
    expect(await boxReference({}, "u", { provided_image: { url: "https://x/r.png", use: "like_this" } })).toEqual({ url: "https://x/r.png", mode: "like" });
  });

  it("is none for a seed photo, the owner's finished ad, or no image", async () => {
    expect(await boxReference({}, "u", { provided_image: { asset_id: "a1", use: "seed" } })).toBeNull();
    expect(await boxReference({}, "u", { provided_image: { asset_id: "a1", ad_ready: true } })).toBeNull();
    expect(isReferenceBox({})).toBe(false);
  });

  it("carries its read for the writer", async () => {
    expect(await readBoxReference({ url: "u", mode: "like" })).toMatchObject({ url: "u", mode: "like", read: { kind: "review card" } });
    expect(await readBoxReference(null)).toBeNull();
  });
});

describe("which open boxes the writer fills", () => {
  it("a reference box now, but never the owner's finished image or a box already written", () => {
    expect(needsWriting({ provided_image: { asset_id: "a", use: "replicate" } })).toBe(true);
    expect(needsWriting({ provided_image: { asset_id: "a", use: "like_this" } })).toBe(true);
    expect(needsWriting({ provided_image: { asset_id: "a", ad_ready: true } })).toBe(false);
    expect(needsWriting({ angle: { design: { picture: "p", image_prompt: "p" } } })).toBe(false);
    // Written for the old layout route, with no prompt: written again (owner call 2026-11-19).
    expect(needsWriting({ angle: { design: { picture: "p" } } })).toBe(true);
  });
});
