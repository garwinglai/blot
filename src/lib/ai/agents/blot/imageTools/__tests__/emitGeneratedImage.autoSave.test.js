import { describe, it, expect, vi, beforeEach } from "vitest";

// The bug this guards: an image Blot made in chat existed ONLY as a chat
// envelope entry, with no library asset id. asset_mapping can only bind library
// UUIDs, so build_campaign silently dropped the reference and generated a
// second, different image for that ad — after the user had approved the first.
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
  saveImageUrlToAssets.mockReset().mockResolvedValue({ id: "asset-99" });
  persistSharedAssetIds.mockReset().mockResolvedValue({ persisted: true });
});

describe("emitGeneratedImage — auto-save to library", () => {
  it("saves the image and stamps the asset id onto the entry", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "edited",
      prompt: "add wet spots", autoSaveToLibrary: true,
    });
    expect(saveImageUrlToAssets).toHaveBeenCalledOnce();
    expect(entry.saved_to_asset_id).toBe("asset-99");
  });

  it("registers it as a shared asset so the next turn can bind it by id", async () => {
    await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated", autoSaveToLibrary: true,
    });
    expect(persistSharedAssetIds).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: "c1", assetIds: ["asset-99"] }),
    );
  });

  it("records the prompt on the asset", async () => {
    await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "edited",
      prompt: "add wet spots", sourceAssetId: "src-1", autoSaveToLibrary: true,
    });
    expect(saveImageUrlToAssets).toHaveBeenCalledWith(
      expect.objectContaining({ generationPrompt: "add wet spots", generationSourceAssetId: "src-1" }),
    );
  });

  it("stays OFF by default — the creative phase saves on 'Use this creative'", async () => {
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated",
    });
    expect(saveImageUrlToAssets).not.toHaveBeenCalled();
    expect(entry.saved_to_asset_id).toBeNull();
  });

  // Degraded beats broken: the user still gets their image this turn. The only
  // cost is falling back to the old silent-drop behavior at build time.
  it("still returns the image when the save fails", async () => {
    saveImageUrlToAssets.mockRejectedValue(new Error("storage down"));
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated", autoSaveToLibrary: true,
    });
    expect(entry.url).toBe("https://storage/persisted.png");
    expect(entry.saved_to_asset_id).toBeNull();
    expect(persistSharedAssetIds).not.toHaveBeenCalled();
  });

  it("still returns the image when the shared-asset registration fails", async () => {
    persistSharedAssetIds.mockRejectedValue(new Error("metadata write failed"));
    const entry = await emitGeneratedImage({
      ctx, sourceUrl: "https://fal/out.png", derivationType: "generated", autoSaveToLibrary: true,
    });
    expect(entry.saved_to_asset_id).toBe("asset-99");
  });
});
