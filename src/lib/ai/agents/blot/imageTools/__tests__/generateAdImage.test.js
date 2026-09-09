/**
 * The chat path and the campaign path have to hand the art director the same
 * things, or "generate an ad for me" produces a nice photograph of the product
 * and build_campaign produces an ad.
 *
 * Two gaps this pins down:
 *
 *  1. NO ARGUMENT. Chat passed no angle, no awareness stage and no words for the
 *     image, so there was nothing for the picture to dramatize.
 *  2. THE SCENE LOCK. Chat passed whatever scene one-liner the model wrote for
 *     itself into `userScene`, which the art director treats as NON-NEGOTIABLE.
 *     The model's own casual "clean lifestyle shot" became an unbreakable spec
 *     and there was nothing left to design — the same over-specification that
 *     made written-out scenes collapse the campaign path to one flat shot.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const artDirectAd = vi.fn();
const editImage = vi.fn();
const generateImage = vi.fn();

vi.mock("../../creativePhase/generation/artDirectAd", () => ({
  artDirectAd: (...a) => artDirectAd(...a),
}));

vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  generateImage: (...a) => generateImage(...a),
}));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => ({}) }));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: async () => ({ title: "Ellie Pad", description: "A washable pee pad", image_url: null }),
  // Name resolution is a fallback for prose ("the Ellie Pad"); these cases pass ids.
  resolveProductIdByName: async () => null,
}));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage: async (a) => ({ id: "img_1", prompt: a.prompt }) }));
// Only the DB write is stubbed. draftId / readChatDrafts / pendingChatDrafts stay real,
// so the pending-vs-first-draft branch under test is the genuine one.
vi.mock("@/lib/ads/creative/chatPromptDrafts", async (importOriginal) => ({
  ...(await importOriginal()),
  persistChatDrafts: async () => ({ persisted: true }),
}));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, next() {}, append: () => 0, finish() {}, clear() {} }),
  CHECK_STEP: "Checking it over",
  REDRAW_STEP: "Drawing it again",
}));

const { generateAdImage } = await import("../generateAdImage");

const CTX = { brandKit: { industry: "Pet", target_audience: "Dog owners", colors: ["#BF605B"] } };
const BASE = { productImageUrls: ["https://product.png"], productIds: ["p1"] };

beforeEach(() => {
  artDirectAd.mockReset().mockResolvedValue({ prompt: "a directed prompt" });
  editImage.mockReset().mockResolvedValue({ ok: true, url: "https://out.png" });
  generateImage.mockReset().mockResolvedValue({ ok: true, url: "https://t2i.png" });
});

const directedWith = () => artDirectAd.mock.calls[0][0];

describe("the argument reaches the art director", () => {
  it("passes the angle, so the picture has something to dramatize", async () => {
    const angle = { label: "Doesn't look like a pee pad", hook: "Your home is too nice for that", awareness: "problem_aware" };
    await generateAdImage(CTX, { ...BASE, angle });
    expect(directedWith().angle).toEqual(angle);
  });

  it("passes the words that go ON the image", async () => {
    await generateAdImage(CTX, { ...BASE, overlayText: "50% OFF", callouts: ["MACHINE WASHABLE"], reassurance: "Free returns" });
    const d = directedWith();
    expect(d.headline).toBe("50% OFF");
    expect(d.callouts).toEqual(["MACHINE WASHABLE"]);
    expect(d.reassurance).toBe("Free returns");
  });

  it("passes a live offer", async () => {
    await generateAdImage(CTX, { ...BASE, offer: "25% off this week" });
    expect(directedWith().offer).toBe("25% off this week");
  });

  it("passes the brand's own palette", async () => {
    await generateAdImage(CTX, BASE);
    expect(directedWith().brand.colors).toEqual(["#BF605B"]);
  });
});

describe("the scene lock", () => {
  it("stays empty when the user did not art direct", async () => {
    // The whole point. Anything here becomes NON-NEGOTIABLE downstream.
    await generateAdImage(CTX, { ...BASE, angle: { label: "x" } });
    expect(directedWith().userScene).toBeNull();
  });

  it("carries the user's own words when they did", async () => {
    await generateAdImage(CTX, { ...BASE, scene: "on a marble counter at sunset" });
    expect(directedWith().userScene).toBe("on a marble counter at sunset");
  });
});

describe("falling back to the template", () => {
  it("gives it the angle to draw toward when there is no scene", async () => {
    artDirectAd.mockResolvedValue(null);
    await generateAdImage(CTX, { ...BASE, angle: { label: "Doesn't look like a pee pad", hook: "Your home is too nice" } });
    // The hook is the sharper of the two, so it wins over the label.
    expect(editImage.mock.calls[0][0].instruction).toContain("Your home is too nice");
  });

  it("still prefers the user's scene when they gave one", async () => {
    artDirectAd.mockResolvedValue(null);
    await generateAdImage(CTX, { ...BASE, scene: "in the snow", angle: { label: "x", hook: "y" } });
    expect(editImage.mock.calls[0][0].instruction).toContain("in the snow");
  });
});

describe("honest failure", () => {
  // Used to assert a refusal. No product photo is no longer a dead end: a
  // business that has not photographed its product, and every SaaS or service
  // business that has nothing to photograph, could not previously make a single
  // ad. The ad is the same job either way — the angle, the buyer's reason, the
  // awareness stage and the offer all still apply — so it builds, and the art
  // director is told there is no photo rather than being skipped.
  it("builds from the brief alone when there is no product photo", async () => {
    const out = await generateAdImage(
      { brandKit: {} },
      { productImageUrls: [], productIds: [], angle: { label: "Time saved" } },
    );
    expect(out.ok).toBe(true);
    expect(artDirectAd).toHaveBeenCalled();
    // No reference pixels go to the model.
    expect(artDirectAd.mock.calls[0][0].productImageUrls).toEqual([]);
  });

  it("routes to text-to-image, not the edit endpoint, when there is no photo", async () => {
    await generateAdImage({ brandKit: {} }, { productImageUrls: [], productIds: [] });
    expect(generateImage).toHaveBeenCalledTimes(1);
    expect(editImage).not.toHaveBeenCalled();
  });

  it("still uses image-to-image whenever a photo exists", async () => {
    await generateAdImage(CTX, BASE);
    expect(editImage).toHaveBeenCalledTimes(1);
    expect(generateImage).not.toHaveBeenCalled();
  });
});

describe("what the new ad must not look like", () => {
  it("passes the shots to avoid, so a refresh can't return a variation of the ad it replaces", async () => {
    // siblingDirections has been a parameter of the art director prompt since the
    // beginning and nothing ever passed it, which is why two ads in one set came
    // back as the same living room.
    await generateAdImage(CTX, {
      ...BASE,
      angle: { label: "x" },
      avoid: ["product on white, headline in a top bar", "before/after split in a kitchen"],
    });
    expect(directedWith().siblingDirections).toEqual([
      "product on white, headline in a top bar",
      "before/after split in a kitchen",
    ]);
  });

  it("passes an empty list when there is nothing to avoid", async () => {
    await generateAdImage(CTX, { ...BASE, angle: { label: "x" } });
    expect(directedWith().siblingDirections).toEqual([]);
  });

  it("drops blanks and caps the list so it can't flood the brief", async () => {
    await generateAdImage(CTX, { ...BASE, angle: { label: "x" }, avoid: ["a", "", null, "b", "c", "d", "e"] });
    expect(directedWith().siblingDirections).toEqual(["a", "b", "c", "d"]);
  });
});

/**
 * ⚠️ THE CHAT PROMPT-APPROVAL GATE WAS REMOVED on 2026-09-08. The block that used to
 * sit here tested handing a pending draft back instead of re-describing a shot — the
 * whole draft/approve/render round trip. generate_ad now renders on the turn the owner
 * picks an angle, so there is no draft to hand back and nothing to narrate twice.
 *
 * What survived that block is in generateAdImage.renderInputs.test.js: the product
 * photo and `textless` still have to reach the renderer, which is what the draft was
 * really being trusted to carry.
 */
describe("no prompt-approval step", () => {
  it("renders on the first call rather than drafting", async () => {
    const out = await generateAdImage(
      { ...CTX, conversationId: "c1", conversation: { metadata: {} } },
      { ...BASE, angle: { label: "Doesn't look like a pee pad" } },
    );

    expect(out.awaiting).toBeUndefined();
    expect(out.draft_id).toBeUndefined();
    expect(out.say_to_user).toBeUndefined();
    expect(out.entry).toBeTruthy();
  });

  it("art-directs and renders in the same turn", async () => {
    await generateAdImage(
      { ...CTX, conversationId: "c1", conversation: { metadata: {} } },
      BASE,
    );

    expect(artDirectAd).toHaveBeenCalledOnce();
    expect(editImage.mock.calls.length + generateImage.mock.calls.length).toBe(1);
  });
});
