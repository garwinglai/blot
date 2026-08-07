import { describe, it, expect, vi, beforeEach } from "vitest";

// A generated image is a PROPOSAL. Nothing reaches the assets library until the
// owner clicks Save (or Use this creative) on the card — emitting one must never
// write a library row on its own, or the library fills with rejects.
const saveImageUrlToAssets = vi.fn();
const persistSharedAssetIds = vi.fn();

vi.mock("@/services/assets/saveImageUrlToAssets", () => ({
  saveImageUrlToAssets: (...a) => saveImageUrlToAssets(...a),
}));
vi.mock("@/lib/ai/agents/blot/stateHelpers/persistSharedAssetIds", () => ({
  persistSharedAssetIds: (...a) => persistSharedAssetIds(...a),
}));
vi.mock("@/services/assets/persistGeneratedImage", () => ({
  persistGeneratedImage: async () => ({ url: "https://storage/persisted.png" }),
}));
vi.mock("../resolveCreativeContext", () => ({
  resolveImageCreativeContext: async () => null,
}));

const { emitGeneratedImage } = await import("../emitGeneratedImage");

const ctx = { supabase: {}, userId: "u1", conversationId: "c1", conversation: { metadata: {} } };

beforeEach(() => {
  saveImageUrlToAssets.mockReset();
  persistSharedAssetIds.mockReset();
});

describe("emitGeneratedImage", () => {
  it("never writes a library asset — the card's Save button owns that", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "edited",
      prompt: "add wet spots",
    });
    expect(saveImageUrlToAssets).not.toHaveBeenCalled();
    expect(persistSharedAssetIds).not.toHaveBeenCalled();
    expect(entry.saved_to_asset_id).toBeNull();
  });

  it("persists the pixels durably so the card survives a reload", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated",
    });
    expect(entry.url).toBe("https://storage/persisted.png");
  });

  // save-generated reads this when the user saves, so the assembled instruction
  // (replicate_ad's real prompt) still lands on the asset.
  it("carries the literal model instruction on the envelope", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "replicated",
      prompt: null, generationPrompt: "replicate exactly, swap the product",
    });
    expect(entry.generation_prompt).toBe("replicate exactly, swap the product");
  });

  it("leaves generation_prompt null when the tool didn't record one", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated", prompt: "a cat",
    });
    expect(entry.generation_prompt).toBeNull();
  });
});
