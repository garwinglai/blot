import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchProductGrounding, runEditImage, runGenerateImage, emitGeneratedImage, buildAdInstruction } = vi.hoisted(() => ({
  fetchProductGrounding: vi.fn(),
  runEditImage: vi.fn(),
  runGenerateImage: vi.fn(),
  emitGeneratedImage: vi.fn(),
  buildAdInstruction: vi.fn(() => "INSTRUCTION"),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding,
  resolveProductIdByName: async () => null,
}));
vi.mock("@/services/fal", () => ({ editImage: runEditImage, generateImage: runGenerateImage }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage }));
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({ buildAdInstruction }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance: () => {}, finish: () => {}, clear: () => {} }),
  SAVE_IMAGE_STEP: "save",
}));

import { generateAdImage } from "../generateAdImage";
import { draftId, readChatDrafts } from "@/lib/ads/creative/chatPromptDrafts";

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

/**
 * ⚠️⚠️ THE RE-DRAFT GUARD. The prompt block tells Blot to answer a "go" with the
 * draft_id; dogfooding 2026-08-11 showed it calling in clean instead, leaving two
 * unrendered drafts on one conversation while the owner read the same concept twice and
 * never got a picture. The campaign path learned the same lesson: a prompt is not a
 * guard. Only an explicit `changes` may re-draft while one is pending.
 */
describe("a repeat call while a draft is pending", () => {
  const PENDING = "PENDING PROMPT";
  const pendingCtx = () => ({
    ...writableCtx(),
    conversation: {
      metadata: {
        image_prompt_drafts: {
          drafts: [{ id: draftId(PENDING), prompt: PENDING, summary: "the split card", created_at: "2026-08-11T00:00:00.000Z" }],
        },
      },
    },
  });

  beforeEach(() => {
    // The outer beforeEach doesn't touch buildAdInstruction, so without this a previous
    // test's call leaks in and "wrote nothing new" passes or fails by test order.
    buildAdInstruction.mockClear();
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
  });

  it("hands the SAME draft back and writes nothing new", async () => {
    const out = await generateAdImage(pendingCtx(), { productIds: ["066806ab"] });
    expect(out.already_drafted).toBe(true);
    expect(out.draft_id).toBe(draftId(PENDING));
    expect(buildAdInstruction).not.toHaveBeenCalled();
    expect(runEditImage).not.toHaveBeenCalled();
  });

  it("routes Blot to the draft_id rather than to another description", async () => {
    const out = await generateAdImage(pendingCtx(), { productIds: ["066806ab"] });
    expect(out.say_to_user).toMatch(/ALREADY drafted/);
    expect(out.say_to_user).toContain(draftId(PENDING));
    expect(out.say_to_user).toMatch(/Do NOT describe it to them again/);
  });

  it("DOES re-draft when the user asked for a change", async () => {
    const out = await generateAdImage(pendingCtx(), {
      productIds: ["066806ab"], changes: "make the headline bigger",
    });
    expect(out.already_drafted).toBeUndefined();
    expect(out.awaiting).toBe("user_confirmation");
    expect(out.draft_id).not.toBe(draftId(PENDING));
  });

  it("renders on an approved draft_id even with one pending", async () => {
    const ctxWithBoth = pendingCtx();
    ctxWithBoth.conversation.metadata.image_prompt_drafts.drafts.push({
      id: draftId(APPROVED), prompt: APPROVED, created_at: "2026-08-11T00:00:00.000Z",
    });
    const out = await generateAdImage(ctxWithBoth, { productIds: ["066806ab"], ...approved });
    expect(out.ok).toBe(true);
    expect(runEditImage).toHaveBeenCalled();
  });
});

/**
 * ⚠️ THE DRAFT REMEMBERS ITS PRODUCT. The approval turn is told to pass "draft_id and
 * nothing else", so the render has no product args to work from. Dogfooded on the
 * analysis refresh path: "go" came back as "which product is this?" and the picture
 * could never be made. Ids, not urls — signed urls rotate.
 */
describe("an approved render with no product args", () => {
  const P = "PROMPT WITH PRODUCT";
  const ctxWithDraft = () => ({
    ...writableCtx(),
    conversation: {
      metadata: {
        image_prompt_drafts: {
          drafts: [{
            id: draftId(P), prompt: P, product_ids: ["066806ab"],
            created_at: "2026-08-11T00:00:00.000Z",
          }],
        },
      },
    },
  });

  it("resolves the photo from the ids stored on the draft", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
    const out = await generateAdImage(ctxWithDraft(), { draftId: draftId(P) });
    expect(out.ok).toBe(true);
    expect(fetchProductGrounding).toHaveBeenCalledWith({}, "u1", "066806ab");
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({
      imageUrls: ["https://store/ellie.jpg"],
      instruction: P,
    }));
  });

  it("stores the product ids when it writes the draft", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
    const c = writableCtx();
    const out = await generateAdImage(c, { productIds: ["066806ab"] });
    expect(out.awaiting).toBe("user_confirmation");
    // persistChatDrafts mirrors onto the in-memory conversation, so the id it hands the
    // model is already backed by a draft that knows which product it is for.
    const stored = readChatDrafts(c.conversation);
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(out.draft_id);
    expect(stored[0].product_ids).toEqual(["066806ab"]);
  });
});

/**
 * ⚠️⚠️ THE LOGO IS NOT THE PRODUCT. Dogfooded 2026-08-11: Blot offered "the Blot logo" as
 * the anchor image for a SaaS ad and passed it as the product. The image model did what a
 * product reference means — it built packaging around it — and a software subscription
 * shipped as a cardboard box full of cables and chargers. generate_ad's own description
 * already forbids passing a logo; the description was not enough.
 */
describe("a logo passed as the product", () => {
  const LOGO_ID = "logo-asset-9999";
  const logoCtx = () => ({
    ...writableCtx(),
    supabase: {
      ...writableCtx().supabase,
      from: (table) => table === "assets"
        ? {
            select: () => ({
              eq: () => ({
                or: () => ({ order: () => ({ limit: async () => ({ data: [{ id: LOGO_ID }] }) }) }),
              }),
            }),
          }
        : writableCtx().supabase.from(table),
    },
  });

  beforeEach(() => {
    buildAdInstruction.mockClear();
    fetchProductGrounding.mockResolvedValue(null);
  });

  it("drops it and builds the productless ad instead", async () => {
    const out = await generateAdImage(logoCtx(), {
      productImageUrls: [`https://cdn/assets/${LOGO_ID}/mark.png`],
    });
    expect(out.awaiting).toBe("user_confirmation");
    // Never sent as a reference, so nothing can build packaging around it.
    expect(buildAdInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ products: expect.not.arrayContaining([
        expect.objectContaining({ url: expect.stringContaining(LOGO_ID) }),
      ]) }),
    );
  });

  it("still keeps a REAL product photo alongside", async () => {
    const out = await generateAdImage(logoCtx(), {
      productImageUrls: ["https://cdn/assets/real-product/photo.png"],
    });
    expect(out.awaiting).toBe("user_confirmation");
    expect(buildAdInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ products: expect.arrayContaining([
        expect.objectContaining({ url: "https://cdn/assets/real-product/photo.png" }),
      ]) }),
    );
  });
});
