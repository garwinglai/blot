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
const removeBackground = vi.fn(async () => "https://cdn/cutout.png");

vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  removeBackground: (...a) => removeBackground(...a),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: vi.fn(async () => ({
    image_url: "https://cdn/product.png",
    title: "Ellie Pad",
    description: "A designer pet pee pad",
  })),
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
vi.mock("@/lib/billing/usageContext", () => ({
  runWithUsageMeter: vi.fn((_m, fn) => fn()),
}));

import { generateOneCreative } from "../generateOneCreative";
import { generateReplicationConcept } from "../generateReplicationConcept";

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
