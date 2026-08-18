/**
 * The reference ad that was dropped on the floor, and the sentence that claimed
 * it wasn't.
 *
 * ⚠️ THE REAL SESSION. Dogfooded 2026-08-17 on the NomoHaus account, plan
 * 49fd7e12. A dark navy SaaS dashboard ad was dragged into the composer with
 * "make the new image look like this ad I just dragged in — same layout and
 * style, but with our pad". Blot answered:
 *
 *   "Matched to your reference's layout with the Ellie Pad in place"
 *
 * The prompt that actually ran was the register rotation's before/after: a
 * yellowed disposable pad on a warm oak floor. Nothing of the reference. It could
 * not have been otherwise — regenerateAdMedia only ever read a reference already
 * stored ON THE BOX, so an ad shared at the moment of asking had no path in at
 * all, and the tool returned nothing that would have contradicted the claim.
 *
 * Two failures, and the second is the dangerous one: a missing capability is an
 * absence, but a missing capability reported as done is a lie the owner acts on.
 * So this pins both — the url reaches the generator, and the result says whether
 * it did.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateOneCreative = vi.fn();
const saveImageToAssets = vi.fn();

vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: vi.fn(async () => ({})) }));
vi.mock("../readAdImageText", () => ({ readAdImageText: vi.fn(async () => null) }));
vi.mock("@/lib/ads/plan/planAccessors", () => ({ getPlanProductForCreative: () => ({ name: "Ellie Pad" }) }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../generateCarouselCards", () => ({ generateCarouselCards: vi.fn() }));
vi.mock("../generateProductMotionVideo", () => ({ generateProductMotionVideo: vi.fn() }));

const { regenerateAdMedia } = await import("../regenerateAdMedia");

const REFERENCE = "https://example.test/dragged-in-ad.png";

// An ad that was NOT built from any reference — the state every ordinary ad is
// in, and the state the NomoHaus ad was in when its reference went missing.
const BOX = {
  ad_index: 0,
  angle: { label: "Not another ugly pee pad" },
  asset_id: null,
  overlay: { text: "There's a better-looking way." },
};

// Only the asset mime lookup is reached with asset_id null, so a stub that
// answers nothing is enough to run the image path end to end.
const supabase = {
  from: () => ({
    select: () => ({
      eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }), maybeSingle: async () => ({ data: null }) }),
    }),
  }),
};

beforeEach(() => {
  vi.clearAllMocks();
  generateOneCreative.mockResolvedValue({
    imageResult: { ok: true, url: "https://example.test/out.png" },
    instruction: "a prompt",
  });
  saveImageToAssets.mockResolvedValue({ success: true, data: { id: "asset-1", url: "https://example.test/out.png" } });
});

async function redraw(extra) {
  return regenerateAdMedia({ supabase, userId: "u1", planId: "p1", plan: {}, box: BOX, ...extra });
}

describe("the dragged-in ad reaches the generator", () => {
  it("passes it as a reference, not as a product seed", async () => {
    await redraw({ referenceUrl: REFERENCE, replicateExactly: true });
    const args = generateOneCreative.mock.calls[0][0];
    expect(args.referenceAdUrls).toEqual([REFERENCE]);
    // ⚠️ The shared ad is the LOOK. Feeding it as a product seed would build the
    // ad around a competitor's product, which is worse than ignoring it.
    expect(args.productImageUrls).toEqual([]);
    expect(args.replicateExactly).toBe(true);
  });

  it("carries the two fidelities apart", async () => {
    await redraw({ referenceUrl: REFERENCE, replicateExactly: false });
    expect(generateOneCreative.mock.calls[0][0].replicateExactly).toBe(false);
  });

  // The whole point of the fix: an ad shared NOW outranks whatever this ad was
  // originally built from.
  it("outranks a reference already stored on the ad", async () => {
    const boxWithOwn = {
      ...BOX,
      provided_image: { url: "https://example.test/old-reference.png", use: "replicate" },
    };
    await regenerateAdMedia({
      supabase, userId: "u1", planId: "p1", plan: {}, box: boxWithOwn,
      referenceUrl: REFERENCE, replicateExactly: true,
    });
    expect(generateOneCreative.mock.calls[0][0].referenceAdUrls).toEqual([REFERENCE]);
  });
});

describe("the result says what was actually used", () => {
  it("reports a reference when one ran", async () => {
    const res = await redraw({ referenceUrl: REFERENCE, replicateExactly: true });
    expect(res.reference_used).toBe(true);
    expect(res.reference_fidelity).toBe("exact");
  });

  it("reports inspired separately from exact", async () => {
    const res = await redraw({ referenceUrl: REFERENCE, replicateExactly: false });
    expect(res.reference_fidelity).toBe("inspired");
  });

  // ⚠️ THE SENTENCE THAT LIED. With no reference this must come back false, so
  // the tool can forbid the claim rather than leave the model to infer it from
  // what it asked for.
  it("reports no reference on an ordinary redraw", async () => {
    const res = await redraw({});
    expect(res.reference_used).toBe(false);
    expect(res.reference_fidelity).toBeNull();
  });

  it("reports the direction it actually ran", async () => {
    const res = await redraw({ imageDirection: "outdoors, at dusk" });
    expect(res.direction_used).toBe("outdoors, at dusk");
    expect(generateOneCreative.mock.calls[0][0].scenePrompt).toBe("outdoors, at dusk");
  });
});
