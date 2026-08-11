import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchProductGrounding, runEditImage, runGenerateImage, emitGeneratedImage, buildAdInstruction } = vi.hoisted(() => ({
  fetchProductGrounding: vi.fn(),
  runEditImage: vi.fn(),
  runGenerateImage: vi.fn(),
  emitGeneratedImage: vi.fn(),
  buildAdInstruction: vi.fn(() => "INSTRUCTION"),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({ fetchProductGrounding }));
vi.mock("@/services/fal", () => ({ editImage: runEditImage, generateImage: runGenerateImage }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage }));
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({ buildAdInstruction }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance: () => {}, finish: () => {}, clear: () => {} }),
  SAVE_IMAGE_STEP: "save",
}));

import { generateAdImage } from "../generateAdImage";
import { draftId } from "@/lib/ads/creative/chatPromptDrafts";

/**
 * ⚠️ THE CHAT GATE IS ON (issue #8). A first call DRAFTS and renders nothing, so these
 * tests drive the second call — the one carrying the draft_id — to reach the render.
 *
 * `renderedCtx` fakes a conversation that already holds the approved draft. The prompt
 * text has to match what the code will build (buildAdInstruction is mocked to
 * "INSTRUCTION", and artDirectAd is unmocked-but-failing here, so the template wins),
 * because the draft id IS the hash of the prompt.
 */
const ctx = { supabase: {}, userId: "u1", conversationId: "c1" };

// A conversations row the draft can actually be written to. The draft branch reports a
// failure when the save doesn't land — correctly, since a dead draft_id would strand
// the owner approving something that no longer exists — so drafting needs a real client.
const writableCtx = () => ({
  userId: "u1",
  conversationId: "c1",
  conversation: { metadata: {} },
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: {} }, error: null }) }) }),
      }),
      update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
    }),
  },
});

const APPROVED = "INSTRUCTION";
const renderedCtx = () => ({
  ...ctx,
  conversation: {
    metadata: {
      image_prompt_drafts: {
        drafts: [{ id: draftId(APPROVED), prompt: APPROVED, created_at: "2026-08-11T00:00:00.000Z" }],
      },
    },
  },
});
const approved = { draftId: draftId(APPROVED) };

/**
 * The pinned campaign chat can name a product but cannot reach its image URL
 * (consult_product_catalog reports has_image and withholds the URL). If ids alone
 * don't resolve a photo, the model scavenges the nearest URL — which is the brand
 * logo, and it gets rendered AS the product.
 */
describe("generateAdImage — product id alone", () => {
  beforeEach(() => {
    fetchProductGrounding.mockReset();
    runEditImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/out.png" });
    runGenerateImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/t2i.png" });
    emitGeneratedImage.mockReset().mockResolvedValue({ id: "img1", url: "https://store/img1.png" });
  });

  it("resolves the catalog photo when only a product_id is passed", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", description: "A designer pee pad", image_url: "https://store/ellie.jpg" });

    const out = await generateAdImage(renderedCtx(), { productIds: ["066806ab"], prompt: "in a warm living room", ...approved });

    expect(out.ok).toBe(true);
    // ⚠️ The catalog photo still reaches the image model on the APPROVED render. It
    // would be easy to return the stored prompt with no images and call that done —
    // but the approved text says to keep the product exactly as shown, so sending it
    // without the photo is an instruction about nothing, and the model invents a
    // product to obey it.
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://store/ellie.jpg"] }));
  });

  // The real title/description ground the SHOT, so that grounding has to happen on the
  // first (drafting) call — by the time a draft is approved the words are already written.
  it("grounds the draft in the product's real title and description", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", description: "A designer pee pad", image_url: "https://store/ellie.jpg" });

    const out = await generateAdImage(writableCtx(), { productIds: ["066806ab"], prompt: "in a warm living room" });

    // Drafted, not rendered: no credit spent until the owner says go.
    expect(out.awaiting).toBe("user_confirmation");
    expect(runEditImage).not.toHaveBeenCalled();
    expect(buildAdInstruction).toHaveBeenCalledWith(expect.objectContaining({
      products: [expect.objectContaining({ title: "Ellie Pad", url: "https://store/ellie.jpg" })],
    }));
  });

  it("still prefers an image the owner actually attached", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
    await generateAdImage(renderedCtx(), { productImageUrls: ["https://upload/theirs.jpg"], productIds: ["066806ab"], prompt: "x", ...approved });
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://upload/theirs.jpg"] }));
  });

  // A catalog product with no photo on file used to end the turn with "attach a
  // product photo". It now builds the ad from the brief instead — the product's
  // title and description still ground it, only the pixels are missing.
  it("builds anyway when the id resolves no photo", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: null });
    const out = await generateAdImage(renderedCtx(), { productIds: ["066806ab"], prompt: "x", ...approved });
    expect(out.ok).toBe(true);
  });
});
