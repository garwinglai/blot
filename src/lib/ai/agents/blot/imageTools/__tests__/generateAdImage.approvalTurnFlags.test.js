/**
 * Both new facts have to survive the approval turn.
 *
 * The render call is told to pass "draft_id and nothing else", so anything decided while
 * DRAFTING and not written onto the draft is gone by the time the picture is made. This
 * file exists because chatPromptDrafts.js has learned that lesson three times already —
 * product_ids, the video draft's starting frame, and its lines — and each one shipped as
 * a silent wrong render rather than an error.
 *
 *  - for_another_brand: dropped, an approved ad for somebody else's product renders with
 *    this account's logo attached as a last image.
 *  - textless: dropped, the defect screen is never told the frame was meant to be
 *    wordless, so text in it is not a defect and the reroll never fires.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const artDirectAd = vi.fn();
const renderCreativeChecked = vi.fn();
const persistChatDrafts = vi.fn();
const resolveBrandLogoUrl = vi.fn();

vi.mock("../../creativePhase/generation/artDirectAd", () => ({
  artDirectAd: (...a) => artDirectAd(...a),
}));
vi.mock("../../creativePhase/generation/renderCreativeChecked", () => ({
  renderCreativeChecked: (...a) => renderCreativeChecked(...a),
}));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
  resolveBrandLogoAssetId: async () => null,
}));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: async () => null,
  resolveProductIdByName: async () => null,
}));
// Only the DB write is stubbed — normalizeDraft, readChatDrafts and pickChatDraft stay
// real, which is the whole point: the round-trip under test is the genuine one.
vi.mock("@/lib/ads/creative/chatPromptDrafts", async (importOriginal) => ({
  ...(await importOriginal()),
  persistChatDrafts: (...a) => persistChatDrafts(...a),
}));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, finish() {}, clear() {} }),
  SAVE_IMAGE_STEP: "save",
}));

const { generateAdImage } = await import("../generateAdImage");
const { CHAT_DRAFTS_KEY } = await import("@/lib/ads/creative/chatPromptDrafts");

const CTX = {
  conversationId: "c1",
  conversation: { metadata: {} },
  brandKit: { business_name: "Blot", industry: "Technology & SaaS", colors: ["#795DA5"] },
};
const BASE = { productImageUrls: ["https://red-top.png"], angle: { label: "Wear it anywhere" } };

beforeEach(() => {
  artDirectAd.mockReset().mockResolvedValue({ prompt: "a directed prompt", summary: "a shot" });
  renderCreativeChecked.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
  persistChatDrafts.mockReset().mockResolvedValue({ persisted: true });
  resolveBrandLogoUrl.mockReset().mockResolvedValue("https://blot-logo.png");
});

/** Draft once, then hand the saved draft back the way the next turn would read it. */
async function draftThenApprove(args) {
  const first = await generateAdImage(CTX, { ...BASE, ...args });
  const saved = persistChatDrafts.mock.calls[0][0].drafts;
  const ctx = { ...CTX, conversation: { metadata: { [CHAT_DRAFTS_KEY]: { drafts: saved } } } };
  await generateAdImage(ctx, { draftId: first.draft_id });
  return { first, saved };
}

describe("for_another_brand survives the approval turn", () => {
  it("is written onto the draft", async () => {
    const { saved } = await draftThenApprove({ forAnotherBrand: true });
    expect(saved[0].for_another_brand).toBe(true);
  });

  it("still withholds the logo on the turn that actually renders", async () => {
    await draftThenApprove({ forAnotherBrand: true });
    expect(resolveBrandLogoUrl).not.toHaveBeenCalled();
  });

  it("leaves the owner's own ad branded on both turns", async () => {
    const { saved } = await draftThenApprove({});
    expect(saved[0].for_another_brand).toBe(false);
    expect(resolveBrandLogoUrl).toHaveBeenCalledTimes(2);
  });
});

/**
 * ⚠️ FOUND BY THE TEST ABOVE, not by reading. The logo resolved once across two turns
 * instead of twice, and the reason was that `hasProductPhoto` had gone false on the
 * render turn: the draft carried the owner's catalog ids and NOT the photo they had
 * dropped into the chat, which has no id to be re-resolved from. The approved prompt —
 * "keep the product shown in the provided image exactly as it is" — was then sent to
 * the image model with no image, which is the exact trap generateAdImage's own header
 * warns about and which its fix only ever half closed.
 */
describe("an attached reference survives the approval turn", () => {
  it("is written onto the draft, since it has no catalog id to come back from", async () => {
    const { saved } = await draftThenApprove({});
    expect(saved[0].product_image_urls).toEqual(["https://red-top.png"]);
  });

  // The render turn deliberately skips the art director — re-directing would write a
  // different shot than the one the owner read. So the photo has to arrive at the
  // RENDERER, which is the leg that was broken.
  it("reaches the image model, so the approved lock has something to lock", async () => {
    await draftThenApprove({});
    expect(artDirectAd).toHaveBeenCalledTimes(1);
    expect(renderCreativeChecked.mock.calls[0][0].renderArgs.imageUrls)
      .toContain("https://red-top.png");
  });

  it("is not sent an instruction about nothing when there is genuinely no photo", async () => {
    const first = await generateAdImage(CTX, { angle: { label: "Time saved" }, productIds: [] });
    const saved = persistChatDrafts.mock.calls[0][0].drafts;
    expect(saved[0].product_image_urls).toEqual([]);
    const ctx = { ...CTX, conversation: { metadata: { [CHAT_DRAFTS_KEY]: { drafts: saved } } } };
    await generateAdImage(ctx, { draftId: first.draft_id });
    expect(renderCreativeChecked.mock.calls[0][0].renderArgs.imageUrls).toEqual([]);
  });
});

describe("textless survives the approval turn", () => {
  it("is written onto the draft when no words were asked for", async () => {
    const { saved } = await draftThenApprove({});
    expect(saved[0].textless).toBe(true);
  });

  it("reaches the defect screen on the render turn, where the arguments are long gone", async () => {
    await draftThenApprove({});
    expect(renderCreativeChecked.mock.calls[0][0].textless).toBe(true);
  });

  it("is false for an ad that carries copy, so its text is never called a defect", async () => {
    const { saved } = await draftThenApprove({ overlayText: "50% OFF" });
    expect(saved[0].textless).toBe(false);
    expect(renderCreativeChecked.mock.calls[0][0].textless).toBe(false);
  });
});
