/**
 * The carousel that became three copies of one picture.
 *
 * ⚠️ A carousel earns its format by telling a small story across its cards — hero,
 * then detail, then in use. That comes from `cardScene`, one per card, on top of
 * the shared brief.
 *
 * A user's own scene direction used to REPLACE the whole brief, card role
 * included, so every card was generated from one identical instruction and the
 * set collapsed. It sat latent for as long as a bare redraw was allowed to carry
 * no direction: with `scenePrompt` undefined the card roles applied and carousels
 * came out fine. Requiring a direction on every picture redraw (nothing is drawn
 * that nobody described) made the broken path the only path — a fix upstream
 * turning a dormant bug into a certainty.
 *
 * The two things answer different questions, so both are kept: the direction says
 * WHAT to shoot, the card role says what this card does in the set.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateOneCreative = vi.fn();
const saveImageToAssets = vi.fn();

vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));
vi.mock("../buildCreativeContext", () => ({ copyFromGeneratedAd: () => ({}) }));
vi.mock("@/lib/utils/dogfoodLog", () => ({ dogfoodLog: () => {} }));

const { generateCarouselCards, CARD_SCENES } = await import("../generateCarouselCards");

beforeEach(() => {
  vi.clearAllMocks();
  generateOneCreative.mockResolvedValue({
    imageResult: { ok: true, url: "https://example.test/c.png" },
    generatedCopy: { headline: "h", description: "d" },
    instruction: "prompt",
  });
  saveImageToAssets.mockImplementation(async ({ fileName }) => ({
    success: true, data: { id: `asset-${fileName}`, url: "https://example.test/c.png" },
  }));
});

const baseArgs = {
  adIndex: 0,
  angle: { label: "Everything custom, nothing generic" },
  scenePrompt: "a lush floral arch in a warmly lit Atlanta event space",
};

describe("every card keeps its own job", () => {
  it("hands each card a different role even when the user directed the scene", async () => {
    await generateCarouselCards({ baseArgs, planId: "p1", userId: "u1", supabase: {}, cardCount: 3 });

    const roles = generateOneCreative.mock.calls.map(([a]) => a.cardScene);
    expect(roles).toEqual([CARD_SCENES[0], CARD_SCENES[1], CARD_SCENES[2]]);
    // ⚠️ THE COLLAPSE. Three identical briefs is the failure this pins.
    expect(new Set(roles).size).toBe(3);
  });

  it("still passes the user's direction to every card", async () => {
    await generateCarouselCards({ baseArgs, planId: "p1", userId: "u1", supabase: {}, cardCount: 3 });
    for (const [args] of generateOneCreative.mock.calls) {
      expect(args.scenePrompt).toBe("a lush floral arch in a warmly lit Atlanta event space");
    }
  });

  // A reference the owner dragged in applies to the whole carousel, not one card.
  it("carries a reference through to every card", async () => {
    await generateCarouselCards({
      baseArgs: { ...baseArgs, referenceAdUrls: ["https://example.test/ref.png"], replicateExactly: false },
      planId: "p1", userId: "u1", supabase: {}, cardCount: 3,
    });
    for (const [args] of generateOneCreative.mock.calls) {
      expect(args.referenceAdUrls).toEqual(["https://example.test/ref.png"]);
    }
  });

  // The headline rides in each card's own name, not burned into the picture, so
  // the overlay is deliberately cleared. Pinned because "keep the words" must
  // never be reported as honoured on a format that cannot carry them.
  it("burns no words into any card", async () => {
    await generateCarouselCards({ baseArgs, planId: "p1", userId: "u1", supabase: {}, cardCount: 3 });
    for (const [args] of generateOneCreative.mock.calls) {
      expect(args.directedOverlayText).toBeNull();
    }
  });
});
