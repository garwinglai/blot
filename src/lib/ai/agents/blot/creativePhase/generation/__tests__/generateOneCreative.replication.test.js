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

  // ⚠️⚠️ THE WORDS ARE THE SWAP. An exact replication keeps another company's
  // LAYOUT, so the one thing that must become this advertiser's is the text. This
  // branch passed `headlineInImage` only — a studio-path override that is null on
  // every campaign build — so the instruction never said what to write, and the
  // image model filled the gap from the reference's own words. Dogfooded
  // 2026-08-13: replicating a competitor's ad returned "You're writing. Not
  // marketing. / Your AI Copywriter can handle it." for a Meta ads product.
  describe("the advertiser's own words", () => {
    it("EXACT sets the headline from the ad's generated copy", async () => {
      await run({ replicateExactly: true });
      // generateSingleAd is mocked to return headline "y".
      expect(editImage.mock.calls[0][0].instruction).toMatch(/Set the main headline to "y"/);
    });

    it("falls back to the planned hook when the copy pass returns nothing", async () => {
      const { generateSingleAd } = await import("../generateSingleAd");
      generateSingleAd.mockResolvedValueOnce(null);
      await run({ replicateExactly: true, directedHook: "Builders build. Blot runs the ads." });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/Set the main headline to "Builders build\. Blot runs the ads\."/);
    });

    it("an explicit studio headline still wins", async () => {
      await run({ replicateExactly: true, headlineInImage: "Studio override" });
      expect(editImage.mock.calls[0][0].instruction).toMatch(/Set the main headline to "Studio override"/);
    });

    // ⚠️ "KEEP THE WORDS" REACHES THIS BRANCH TOO. directedOverlayText is where a
    // redraw's kept line arrives (resolveOverlay) and where the cohort brief's
    // agreed line arrives on a build — and the chain reached past it to freshly
    // written copy, so the one instruction the owner gave was the one thing
    // dropped. Dogfooded 2026-08-17: a NomoHaus ad saying "There's a better-looking
    // way." was redrawn against a dragged-in reference with "keep the words", and
    // the prompt set the angle's hook instead while Blot said the words were kept.
    it("EXACT keeps the words the ad already says over newly written copy", async () => {
      await run({ replicateExactly: true, directedOverlayText: "There's a better-looking way." });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/Set the main headline to "There's a better-looking way\."/);
      // The copy pass returns "y"; the owner's kept line outranks it.
      expect(editImage.mock.calls[0][0].instruction).not.toMatch(/Set the main headline to "y"/);
    });

    it("a studio override still outranks the kept words", async () => {
      await run({
        replicateExactly: true,
        directedOverlayText: "There's a better-looking way.",
        headlineInImage: "Studio override",
      });
      expect(editImage.mock.calls[0][0].instruction).toMatch(/Set the main headline to "Studio override"/);
    });

    // "No text on it at all" must not be overridden by the line the ad used to
    // carry — that is the whole point of asking for a clean image.
    it("EXACT does not reinstate the words when text is suppressed", async () => {
      await run({
        replicateExactly: true,
        directedOverlayText: "There's a better-looking way.",
        suppressOverlayText: true,
      });
      expect(editImage.mock.calls[0][0].instruction)
        .not.toMatch(/Set the main headline to "There's a better-looking way\."/);
    });

    // INSPIRED restages the scene rather than keeping the reference's text blocks,
    // so its words come from the art director, not from this swap.
    it("does not force a headline on INSPIRED", async () => {
      await run({ replicateExactly: false });
      expect(editImage.mock.calls[0][0].instruction).not.toMatch(/Set the main headline to/);
    });

    // ⚠️ THE BLOCKS UNDER THE HEADLINE. Supplying only the headline fixed only the
    // headline: the panel beneath came back paraphrased from the reference, carrying
    // a competitor's price ("$99/month") and product description onto this ad.
    it("EXACT supplies the supporting line from the ad's copy", async () => {
      const { generateSingleAd } = await import("../generateSingleAd");
      generateSingleAd.mockResolvedValueOnce({
        primary_text: "x", headline: "y", description: "Meta campaigns, start to finish.", cta: "SHOP_NOW",
      });
      await run({ replicateExactly: true });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/Set the supporting line under the headline to "Meta campaigns, start to finish\."/);
    });

    it("EXACT pins the advertiser's real price so the reference's cannot ride along", async () => {
      await run({
        replicateExactly: true,
        creativeCtx: { product: { price_cents: 5900 } },
      });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/Wherever the layout shows a price, it reads "\$59"/);
    });

    it("names prices and the reference's own product among what must not carry over", async () => {
      await run({ replicateExactly: true });
      const { instruction } = editImage.mock.calls[0][0];
      expect(instruction).toMatch(/do not carry over any claim it makes:.*prices/);
      expect(instruction).toMatch(/what the reference's own product does/);
    });

    // ⚠️ THE LAST UNSUPPLIED BLOCK. With the headline, support line and price all
    // supplied correctly, the panel underneath STILL came back as the reference's
    // product lightly reworded ("Your Marketing Agents automated 24/7 — SEO,
    // Social, Content" on an ad for a Meta ads tool). "Rewrite to suit this
    // product" needs the model to know what the product is.
    it("EXACT tells the model what the advertiser sells", async () => {
      await run({
        replicateExactly: true,
        creativeCtx: {
          product: { title: "Blot", description: "Runs your Meta ad campaigns end to end." },
        },
      });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/For background, this advertiser sells: Blot — Runs your Meta ad campaigns end to end\./);
    });

    // The real dogfood row is titled "blot sub" with no description. A name-first
    // fallback would have shipped "This advertiser sells: blot sub" — technically
    // grounded, and no more useful to write from than nothing.
    it("backs a bare product name with the business description", async () => {
      await run({
        replicateExactly: true,
        creativeCtx: {
          product: { title: "blot sub", description: null },
          business: { description: "An AI media buyer for Meta ads." },
        },
      });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/this advertiser sells: blot sub — An AI media buyer for Meta ads\./);
    });

    it("falls back to the business description when the product has none", async () => {
      await run({
        replicateExactly: true,
        creativeCtx: { product: null, business: { description: "An AI media buyer for Meta ads." } },
      });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/this advertiser sells: An AI media buyer for Meta ads\./);
    });

    // Knowing nothing is still a real state (a brand kit that was never filled in).
    // It must not print a dangling "This advertiser sells:" with nothing after it.
    it("says nothing about the product when nothing is known", async () => {
      await run({ replicateExactly: true, creativeCtx: { product: null, business: {} } });
      expect(editImage.mock.calls[0][0].instruction).not.toMatch(/advertiser sells/);
    });

    // ⚠️ REVERSED 2026-08-14. These facts used to be computed only when
    // replicateExactly was true, on the theory that inspired mode keeps no text
    // blocks so has nothing to rewrite. It keeps no blocks and still writes words,
    // and with no facts it wrote them about the reference's company: a `like_this`
    // ad for a Meta ads tool came back selling "file sharing, storage &
    // collaboration". The facts are computed for both fidelities now.
    it("describes the advertiser on INSPIRED too, so the new words are about them", async () => {
      await run({
        replicateExactly: false,
        creativeCtx: { product: { title: "Blot", description: "Runs Meta ads." } },
      });
      expect(editImage.mock.calls[0][0].instruction)
        .toMatch(/THIS advertiser sells: Blot — Runs Meta ads\./);
    });

    it("still says nothing on INSPIRED when nothing is known", async () => {
      await run({ replicateExactly: false, creativeCtx: { product: null, business: {} } });
      expect(editImage.mock.calls[0][0].instruction).not.toMatch(/advertiser sells/);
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

// Migration item 4 (2026-10-03): a box the one writer wrote from a reference is drawn on v2.
const renderV2Creative = vi.fn(async () => ({ imageResult: { ok: true, url: "https://cdn/v2.png" }, instruction: "[creative v2]" }));
vi.mock("@/lib/ads/creative/v2/render/renderV2Creative", () => ({ renderV2Creative: (...a) => renderV2Creative(...a) }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: vi.fn(async () => []) }));

describe("a v2 ad built from a reference", () => {
  const v2Angle = { label: "Cost", hook: "Half the cost", design: { picture: "p", render: "designed", format: "f" } };

  it("is drawn on v2 with the reference, not by the old replication branch", async () => {
    renderV2Creative.mockClear(); editImage.mockClear(); generateImage.mockClear();
    const out = await run({ angle: v2Angle, replicateExactly: true });
    expect(renderV2Creative).toHaveBeenCalledTimes(1);
    expect(renderV2Creative.mock.calls[0][0].reference).toEqual({ url: REF, mode: "exact" });
    expect(editImage).not.toHaveBeenCalled();
    expect(out.imageResult.url).toBe("https://cdn/v2.png");
  });

  it("follows it loosely on 'like this'", async () => {
    renderV2Creative.mockClear();
    await run({ angle: v2Angle, replicateExactly: false });
    expect(renderV2Creative.mock.calls[0][0].reference).toEqual({ url: REF, mode: "like" });
  });
});
