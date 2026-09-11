/**
 * What actually reaches the image model on a chat generation.
 *
 * ⚠️ This file replaces generateAdImage.approvalTurnFlags.test.js. That file tested
 * what a DRAFT had to remember so a second, approving call rendered the right ad.
 * There is no second call any more: the chat prompt-approval step was removed on
 * 2026-09-08, so generate_ad renders on the turn the owner picks an angle.
 *
 * The two invariants it was really protecting outlived the draft, and are what is
 * tested here — both shipped as silent WRONG RENDERS rather than errors:
 *
 *  - product photo: if the owner's photo doesn't reach the renderer, the instruction
 *    "keep the product shown in the provided image exactly as it is" is an instruction
 *    about nothing, and a model told to preserve a product it cannot see invents one.
 *  - textless: if the defect screen isn't told the frame was meant to be wordless,
 *    text in it is not counted as a defect and the reroll never fires.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const artDirectAd = vi.fn();
const renderCreativeChecked = vi.fn();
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
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, next() {}, append: () => 0, finish() {}, clear() {} }),
  CHECK_STEP: "Checking it over",
  REDRAW_STEP: "Drawing it again",
}));

const { generateAdImage } = await import("../generateAdImage");

const CTX = {
  conversationId: "c1",
  conversation: { metadata: {} },
  brandKit: { business_name: "Blot", industry: "Technology & SaaS", colors: ["#795DA5"] },
};
const BASE = { productImageUrls: ["https://red-top.png"], angle: { label: "Wear it anywhere" } };

const renderArgs = () => renderCreativeChecked.mock.calls[0][0].renderArgs;

beforeEach(() => {
  artDirectAd.mockReset().mockResolvedValue({ prompt: "a directed prompt", summary: "a shot" });
  renderCreativeChecked.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
  resolveBrandLogoUrl.mockReset().mockResolvedValue("https://blot-logo.png");
});

describe("one call, one picture", () => {
  it("renders instead of handing back a prompt to approve", async () => {
    const out = await generateAdImage(CTX, BASE);

    expect(out.ok).toBe(true);
    expect(out.entry).toEqual({ id: "img_1" });
    // The removed gate: no draft id, nothing awaiting, nothing to say back.
    expect(out.awaiting).toBeUndefined();
    expect(out.draft_id).toBeUndefined();
    expect(out.say_to_user).toBeUndefined();
    expect(renderCreativeChecked).toHaveBeenCalledOnce();
  });

  it("art-directs exactly once — the shot is written and rendered in the same turn", async () => {
    await generateAdImage(CTX, BASE);
    expect(artDirectAd).toHaveBeenCalledOnce();
  });

  /**
   * ⚠️ ONE IMAGE, BECAUSE SOMEBODY IS WAITING ON IT. Owner's call 2026-09-11. The
   * defect screen costs a vision call and then a whole second render on the
   * slowest step in the product, and it was not earning that: measured over 30
   * days and 225 renders, 13 rerolls, and ZERO of them carried a correction. Every
   * one re-sent a byte-identical prompt to the same model, which renderCreative
   * Checked's own notes record as measured and rejected.
   *
   * ⚠️ THE FLAG, NOT THE CALL COUNT, IS WHAT THIS PINS. renderCreativeChecked is
   * mocked in this file, so a reroll happening inside it is invisible here — which
   * is exactly how the old behaviour survived every test in this suite. The only
   * thing observable from outside is what we ask it for.
   */
  it("asks for one image and no defect screen", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderCreativeChecked.mock.calls[0][0].enabled).toBe(false);
  });

  it("renders the shot the art director wrote", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderArgs().approvedPrompt).toBe("a directed prompt");
  });
});

describe("the product photo reaches the image model", () => {
  it("passes an attached photo through to the renderer", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderArgs().imageUrls).toContain("https://red-top.png");
  });

  it("sends NO images when there is genuinely no photo, rather than a lock on nothing", async () => {
    await generateAdImage(CTX, { angle: { label: "Time saved" }, productIds: [] });
    expect(renderArgs().imageUrls).toEqual([]);
  });
});

/**
 * ⚠️ THE SHAPE HAS TO REACH BOTH THE RENDER AND THE BRIEF. Passing it only to the
 * renderer is how a video seed once got a scene written for "the square frame" and
 * came back 716x1284 with the subject floating between two dead bands. Same trap for
 * 4:5, which the chat path now uses.
 */
describe("the frame shape reaches the art director as well as the render", () => {
  const frameShape = () => artDirectAd.mock.calls[0][0].frameShape;

  it("composes square for a square render", async () => {
    await generateAdImage(CTX, { ...BASE, aspectRatio: "1:1" });
    expect(frameShape()).toBe("square");
    expect(renderArgs().aspectRatio).toBe("1:1");
  });

  it("composes portrait for a 4:5 render", async () => {
    await generateAdImage(CTX, { ...BASE, aspectRatio: "4:5" });
    expect(frameShape()).toBe("portrait");
    expect(renderArgs().aspectRatio).toBe("4:5");
  });

  it("composes vertical for a 9:16 render", async () => {
    await generateAdImage(CTX, { ...BASE, aspectRatio: "9:16" });
    expect(frameShape()).toBe("vertical");
  });

  // Omitting it still means "follow the source". The clamp to 1:1 / 4:5 lives in
  // generate_ad, so this function keeps working for a caller that means 9:16.
  it("leaves the ratio off the render when none was asked for", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderArgs().aspectRatio).toBeUndefined();
    expect(frameShape()).toBe("square");
  });
});

/**
 * ONE list for the whole job. The checklist is opened here, before the art director
 * runs, and handed to renderCreativeChecked to append to — so the render never starts
 * a list of its own and a reroll extends the list instead of restarting it.
 */
describe("who owns the progress checklist", () => {
  const checkedArgs = () => renderCreativeChecked.mock.calls[0][0];

  it("opens one for a single ad and hands it down", async () => {
    await generateAdImage(CTX, BASE);
    expect(checkedArgs().progress).toBeTruthy();
  });

  // A batch owns a shared row per ad; a list started here would replace it and take
  // the other ads' rows with it. See claimBatchRow.
  it("opens none when the batch already owns one", async () => {
    await generateAdImage(CTX, { ...BASE, inBatch: true });
    expect(checkedArgs().progress).toBeNull();
  });

  // ⚠️ THE DOUBLE PASS. renderCreative starts its OWN list per call, and this wrapper
  // calls it twice on a reroll — which is what made a rerolled ad run both rows to
  // done and then restart them from zero, reading as a race. It stays silent now.
  it("never lets the render start a second list", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderArgs().progressLabels).toBeNull();
  });
});

describe("textless reaches the defect screen", () => {
  it("is true when no words were asked for", async () => {
    await generateAdImage(CTX, BASE);
    expect(renderCreativeChecked.mock.calls[0][0].textless).toBe(true);
  });

  it("is false for an ad that carries copy, so its text is never called a defect", async () => {
    await generateAdImage(CTX, { ...BASE, overlayText: "50% OFF" });
    expect(renderCreativeChecked.mock.calls[0][0].textless).toBe(false);
  });
});
