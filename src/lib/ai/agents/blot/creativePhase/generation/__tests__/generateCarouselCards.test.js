import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateOneCreative } = vi.hoisted(() => ({ generateOneCreative: vi.fn() }));
const { saveImageToAssets } = vi.hoisted(() => ({ saveImageToAssets: vi.fn() }));
vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));

import { generateCarouselCards, DEFAULT_CAROUSEL_CARDS } from "../generateCarouselCards";
import { ALL_BEAT_NAMES } from "../carouselBeats";

const baseArgs = { adIndex: 2, angle: { label: "durability" }, plan: {}, product: {} };
const COMMON = { baseArgs, planId: "11111111-2222-3333-4444-555555555555", userId: "u1", supabase: {} };

function genOk(i) {
  return {
    imageResult: { ok: true, url: `https://cdn/card${i}.png` },
    generatedCopy: { headline: `Headline ${i}`, description: `Desc ${i}`, primary_text: `Body ${i}`, cta: i === 0 ? "SHOP_NOW" : "LEARN_MORE" },
  };
}

describe("generateCarouselCards", () => {
  beforeEach(() => {
    generateOneCreative.mockReset();
    saveImageToAssets.mockReset();
    saveImageToAssets.mockImplementation(async ({ imageUrl }) => ({
      success: true,
      data: { id: `asset-for-${imageUrl.split("/").pop()}` },
    }));
  });

  it("generates the default number of distinct cards", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    const { cards, shared, cta } = await generateCarouselCards(COMMON);

    expect(cards).toHaveLength(DEFAULT_CAROUSEL_CARDS);
    expect(cards[0]).toMatchObject({ asset_id: "asset-for-card0.png", headline: "Headline 0", description: "Desc 0" });
    // Shared copy + CTA come from the FIRST card.
    expect(shared.primary_texts[0].text).toBe("Body 0");
    expect(cta).toBe("SHOP_NOW");
  });

  // ⚠️ THE ASSERTION USED TO BE `scenes === CARD_SCENES.slice(0, n)` — it pinned a
  // fixed list of CAMERA POSITIONS (hero, close-up, in use) applied positionally to
  // every carousel on the platform. It passed for a year while the output was three
  // near-identical pictures, because distinct STRINGS were never the property that
  // mattered. What matters is that each card makes a different ARGUMENT, which is
  // what the beats carry (see carouselBeats.js).
  it("gives every card a distinct argument, not a distinct camera position", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    await generateCarouselCards(COMMON);

    const scenes = generateOneCreative.mock.calls.map((c) => c[0].cardScene);
    const args = generateOneCreative.mock.calls.map((c) => c[0].cardArgument);
    expect(scenes).toHaveLength(DEFAULT_CAROUSEL_CARDS);
    expect(new Set(scenes).size).toBe(scenes.length);
    // The half that stops the HEADLINES repeating. A distinct picture carrying the
    // angle's hook is still the same card.
    expect(args.every(Boolean)).toBe(true);
    expect(new Set(args).size).toBe(args.length);
    // Only the hook card leads with the angle's hook; the rest write to their beat.
    const hooks = generateOneCreative.mock.calls.map((c) => c[0].directedHook);
    expect(hooks.filter(Boolean).length).toBeLessThanOrEqual(1);
    // ⚠️ NOT "no text on the card". This stops a FIXED line being forced onto every
    // card; the art director still sets type in the frame.
    expect(generateOneCreative.mock.calls.every((c) => c[0].directedOverlayText === null)).toBe(true);
  });

  it("drops a card whose generation fails, keeping the rest", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => {
      const i = call++;
      return i === 1 ? { error: "art_direction_failed" } : genOk(i);
    });
    const { cards } = await generateCarouselCards(COMMON);
    expect(cards).toHaveLength(DEFAULT_CAROUSEL_CARDS - 1);
  });

  it("drops a card whose image save fails", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    saveImageToAssets.mockImplementationOnce(async () => ({ success: false, error: "boom" }));
    const { cards } = await generateCarouselCards(COMMON);
    expect(cards).toHaveLength(DEFAULT_CAROUSEL_CARDS - 1);
  });

  // Meta's ceiling is 10 cards; the beat menu is what actually runs out first, so
  // the cap is whichever is smaller. Pinned so a request for 99 can never fan out
  // into 99 paid generations.
  it("caps a runaway card count", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    const { cards } = await generateCarouselCards({ ...COMMON, cardCount: 99 });
    expect(cards.length).toBeLessThanOrEqual(ALL_BEAT_NAMES.length);
    expect(cards.length).toBeLessThanOrEqual(10);
  });

  it("returns an empty set when every card fails (caller handles <2)", async () => {
    generateOneCreative.mockResolvedValue({ error: "no_product_image" });
    const { cards, shared } = await generateCarouselCards(COMMON);
    expect(cards).toHaveLength(0);
    expect(shared).toBeNull();
  });
});
