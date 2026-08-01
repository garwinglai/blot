import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateOneCreative } = vi.hoisted(() => ({ generateOneCreative: vi.fn() }));
const { saveImageToAssets } = vi.hoisted(() => ({ saveImageToAssets: vi.fn() }));
vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));

import { generateCarouselCards, CARD_SCENES, DEFAULT_CAROUSEL_CARDS } from "../generateCarouselCards";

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

  it("passes a DISTINCT scene per card (not N duplicates)", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    await generateCarouselCards(COMMON);

    const scenes = generateOneCreative.mock.calls.map((c) => c[0].directedScene);
    expect(scenes).toEqual(CARD_SCENES.slice(0, DEFAULT_CAROUSEL_CARDS));
    expect(new Set(scenes).size).toBe(scenes.length); // all distinct
    // Carousel cards never burn in overlay text.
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

  it("caps at the number of available scenes even if asked for more", async () => {
    let call = 0;
    generateOneCreative.mockImplementation(async () => genOk(call++));
    const { cards } = await generateCarouselCards({ ...COMMON, cardCount: 99 });
    expect(cards).toHaveLength(CARD_SCENES.length);
  });

  it("returns an empty set when every card fails (caller handles <2)", async () => {
    generateOneCreative.mockResolvedValue({ error: "no_product_image" });
    const { cards, shared } = await generateCarouselCards(COMMON);
    expect(cards).toHaveLength(0);
    expect(shared).toBeNull();
  });
});
