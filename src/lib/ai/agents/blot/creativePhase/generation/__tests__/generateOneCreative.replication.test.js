import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The REPLICATION branch of generateOneCreative — what actually reaches the
 * image model when a cohort box is built from a reference ad.
 *
 * These pin the two things that made an exact replication come back as a flat
 * product pasted into the reference's layout: the fidelity flag has to survive
 * the trip, and the forced aspect ratio must NOT (the reference's crop is part
 * of the layout being kept).
 */

const editImage = vi.fn(async () => ({ ok: true, url: "https://cdn/out.png" }));
const generateImage = vi.fn(async () => ({ ok: true, url: "https://cdn/out.png" }));
const removeBackground = vi.fn(async () => "https://cdn/cutout.png");

vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  generateImage: (...a) => generateImage(...a),
  removeBackground: (...a) => removeBackground(...a),
}));
// Default: this product HAS a catalog photo. The productless describe below
// overrides it to null, which is the SaaS / service case.
const fetchProductGrounding = vi.fn(async () => ({
  image_url: "https://cdn/product.png",
  title: "Ellie Pad",
  description: "A designer pet pee pad",
}));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: (...a) => fetchProductGrounding(...a),
}));
vi.mock("../generateSingleAd", () => ({
  generateSingleAd: vi.fn(async () => ({ primary_text: "x", headline: "y", cta: "SHOP_NOW" })),
}));
vi.mock("../generateReplicationConcept", () => ({
  generateReplicationConcept: vi.fn(async () => ({ scene: "a restaged scene" })),
}));
vi.mock("@/lib/brand/buildBrandKit", () => ({ buildBrandKit: vi.fn(async () => ({})) }));
vi.mock("../../buildCreativePhaseContext", () => ({
  buildCreativePhaseContext: vi.fn(async () => ({})),
}));
vi.mock("@/lib/billing/credits", () => ({ meterFor: vi.fn(() => null) }));
// The advertiser's logo. Default: none on file, which reproduces the behavior every
// assertion below was written against. The logo describe block overrides it.
const resolveBrandLogoUrl = vi.fn(async () => null);
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
}));
vi.mock("@/lib/billing/usageContext", () => ({
  runWithUsageMeter: vi.fn((_m, fn) => fn()),
}));

import { generateOneCreative } from "../generateOneCreative";
import { generateReplicationConcept } from "../generateReplicationConcept";

beforeEach(() => {
  fetchProductGrounding.mockResolvedValue({
    image_url: "https://cdn/product.png",
    title: "Ellie Pad",
    description: "A designer pet pee pad",
  });
  resolveBrandLogoUrl.mockResolvedValue(null);
});

const REF = "https://cdn/reference-ad.png";

const run = (over = {}) =>
  generateOneCreative({
    ctx: { imageModel: "nanobanana" },
    supabase: {},
    userId: "u1",
    plan: { plan_data: { product: { product_id: "p1" } } },
    product: { product_id: "p1" },
    angle: { label: "Cost", buyer_reason: "sick of disposables" },
    adIndex: 0,
    productImageUrls: [],
    referenceAdUrls: [REF],
    aspectRatio: "1:1",
    ...over,
  });

describe("generateOneCreative — replication branch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("EXACT passes no aspect ratio — the reference's crop IS the layout", () => {
    // The cohort default is 1:1. Forcing it contradicts "keep its composition
    // and crop exactly": a portrait reference has to be re-framed to come back
    // square, and re-framing is re-rendering. The chat replicate_ad path, which
    // produces faithful replications, passes none.
    return run({ replicateExactly: true }).then(() => {
      const call = editImage.mock.calls[0][0];
      expect(call.aspectRatio).toBeUndefined();
      expect(call.needsText).toBe(true);
      expect(call.imageUrls).toEqual([REF, "https://cdn/product.png"]);
    });
  });

  // ⚠️⚠️ THE GATE APPLIES HERE TOO (issue #8). This branch art-directed itself
  // unconditionally, so a replicated ad rendered a scene the owner had never seen —
  // the gate stood open on the one path they cared most about, since a reference ad is
  // something they picked out by hand and approved a description of.
  describe("an owner-approved shot", () => {
    const APPROVED = { scene: "bold claim left, Blot's chat panel right, cropped close" };

    it("renders the approved text and does NOT art-direct a new scene", async () => {
      await run({ approvedScene: APPROVED });
      expect(generateReplicationConcept).not.toHaveBeenCalled();
      expect(editImage.mock.calls[0][0].instruction).toMatch(/bold claim left/);
    });

    it("applies on EXACT too, where it overrides the scene hint", async () => {
      await run({ approvedScene: APPROVED, replicateExactly: true, scenePrompt: "something else" });
      expect(editImage.mock.calls[0][0].instruction).toMatch(/bold claim left/);
      expect(editImage.mock.calls[0][0].instruction).not.toMatch(/something else/);
    });

    // A blank row must not read as an approval and quietly suppress the art director.
    it("falls back to art direction when the approved scene is empty", async () => {
      await run({ approvedScene: { scene: "   " } });
      expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
    });

    it("art-directs as before when there is no approval", async () => {
      await run({});
      expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
    });
  });

  it("INSPIRED still honors the requested aspect ratio", async () => {
    await run({ replicateExactly: false });
    expect(editImage.mock.calls[0][0].aspectRatio).toBe("1:1");
  });

  it("EXACT feeds the product photo as shot — no cutout", async () => {
    // A floating cutout gives the model no light or contact to work from and is
    // what pushes it toward a pasted-in product render.
    await run({ replicateExactly: true });
    expect(removeBackground).not.toHaveBeenCalled();
    expect(editImage.mock.calls[0][0].imageUrls[1]).toBe("https://cdn/product.png");
  });

  it("INSPIRED still cuts the product out for a clean restage", async () => {
    await run({ replicateExactly: false });
    expect(removeBackground).toHaveBeenCalled();
    expect(editImage.mock.calls[0][0].imageUrls[1]).toBe("https://cdn/cutout.png");
  });

  it("EXACT skips the concept LLM (re-describing the picture is the drift source)", async () => {
    await run({ replicateExactly: true });
    expect(generateReplicationConcept).not.toHaveBeenCalled();
  });

  it("EXACT sends the exact-fidelity instruction, INSPIRED the restage one", async () => {
    await run({ replicateExactly: true });
    const exactInstruction = editImage.mock.calls[0][0].instruction;
    expect(exactInstruction).toMatch(/exact layout template/i);
    expect(exactInstruction).toMatch(/present it the way the reference presents its own product/i);
    expect(exactInstruction).toMatch(/keep every other subject in the reference/i);

    editImage.mockClear();
    await run({ replicateExactly: false });
    const inspired = editImage.mock.calls[0][0].instruction;
    expect(inspired).toMatch(/imitate its overall look/i);
    expect(inspired).not.toMatch(/exact layout template/i);
  });
});

/**
 * A business with NO product photo — a SaaS, a service — can still legitimately say
 * "copy this ad's layout". This branch assumed a product photo always existed, so on
 * that path `referenceUrls[0]` was undefined: it paid birefnet to cut out nothing and
 * handed the image model [reference, undefined], silently filtered to one image by
 * editImage. The instruction still announced "you are given 2 images... the second is
 * a product, keep its design exactly as shown" and told it to "place the provided
 * product where the reference's product sits" — all pointing at an image that was
 * never sent. A model told to preserve a product it cannot see invents one, which is
 * how a SaaS ad came back centred on a made-up object.
 */
describe("generateOneCreative — replication with no product photo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchProductGrounding.mockResolvedValue(null); // nothing to photograph
  });

  it("sends the reference alone instead of a phantom second image", async () => {
    await run({ replicateExactly: false });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([REF]);
  });

  it("does not pay to cut out a product that does not exist", async () => {
    await run({ replicateExactly: false });
    expect(removeBackground).not.toHaveBeenCalled();
  });

  it("drops every instruction that points at the missing product", async () => {
    await run({ replicateExactly: false });
    const instruction = editImage.mock.calls[0][0].instruction;
    expect(instruction).toContain("You are given 1 image");
    expect(instruction).not.toMatch(/the second image/i);
    expect(instruction).not.toMatch(/provided product|provided element/i);
    expect(instruction).not.toMatch(/keep its design exactly as shown/i);
  });

  it("keeps the exact-layout contract on exact, minus the product swap", async () => {
    await run({ replicateExactly: true });
    const instruction = editImage.mock.calls[0][0].instruction;
    expect(instruction).toMatch(/exact layout template/i);
    expect(instruction).not.toMatch(/place the provided product/i);
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([REF]);
  });

  it("tells the concept pass there is no product hero to stage", async () => {
    await run({ replicateExactly: false });
    expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
    expect(generateReplicationConcept.mock.calls[0][0].productImageUrls).toEqual([]);
  });

  it("still uses the reference — it does NOT fall through to generating from scratch", async () => {
    // The whole point: no product photo must not mean "ignore the ad they pointed at".
    await run({ replicateExactly: false });
    expect(editImage).toHaveBeenCalledTimes(1);
    expect(generateImage).not.toHaveBeenCalled();
  });
});

/**
 * THE LUMI BUG (issue #8). Dogfood plan 7ec8c704 bound the reference correctly and
 * still shipped the reference brand's logo, because the pipeline sent only
 * [reference, product] while the instruction said "leave out the reference's logo and
 * write the brand name as the user's own". A diffusion model cannot draw a mark it has
 * never seen, so it kept the one in front of it.
 */
describe("generateOneCreative — the advertiser's logo reaches the model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchProductGrounding.mockResolvedValue({
      image_url: "https://cdn/product.png", title: "Ellie Pad", description: "A pad",
    });
    resolveBrandLogoUrl.mockResolvedValue("https://cdn/blot-logo.png");
  });

  it("appends the logo LAST so the instruction's ordinals line up", async () => {
    await run({ replicateExactly: true });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([
      REF, "https://cdn/product.png", "https://cdn/blot-logo.png",
    ]);
  });

  it("describes the logo element in the instruction", async () => {
    await run({ replicateExactly: true });
    const instruction = editImage.mock.calls[0][0].instruction;
    expect(instruction).toContain("You are given 3 image(s)");
    expect(instruction).toMatch(/The third image is this advertiser's own logo/);
    expect(instruction).toMatch(/replaces the reference's mark entirely/i);
  });

  it("sends [reference, logo] with no phantom product when there is no product photo", async () => {
    fetchProductGrounding.mockResolvedValue(null);
    await run({ replicateExactly: true });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([REF, "https://cdn/blot-logo.png"]);
    const instruction = editImage.mock.calls[0][0].instruction;
    expect(instruction).toContain("You are given 2 image(s)");
    // The trap: a logo is an element, so this must NOT read as a product swap.
    expect(instruction).not.toMatch(/place the provided product/i);
    expect(instruction).toMatch(/advertiser's own logo/);
  });

  it("sends no logo element at all when the advertiser has none on file", async () => {
    resolveBrandLogoUrl.mockResolvedValue(null);
    await run({ replicateExactly: true });
    expect(editImage.mock.calls[0][0].imageUrls).toEqual([REF, "https://cdn/product.png"]);
    const instruction = editImage.mock.calls[0][0].instruction;
    // No logo ELEMENT is described — nothing points at a third image. (Exact mode
    // still says "leave out the reference's logo", which is about the reference.)
    expect(instruction).not.toMatch(/advertiser's own logo/);
    expect(instruction).not.toMatch(/The third image/);
    expect(instruction).toContain("You are given 2 image(s)");
  });

  it("does not cut out the logo — it is artwork, not a subject to isolate", async () => {
    await run({ replicateExactly: false });
    // removeBackground runs on the PRODUCT for an inspired restage, never the mark.
    expect(removeBackground).toHaveBeenCalledTimes(1);
    expect(removeBackground.mock.calls[0][0]).toBe("https://cdn/product.png");
  });
});
