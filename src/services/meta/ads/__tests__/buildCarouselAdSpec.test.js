import { describe, it, expect } from "vitest";
import { buildCarouselAdSpec } from "../write";

const baseCards = [
  { imageHash: "h1", headline: "Card one", description: "First" },
  { imageHash: "h2", headline: "Card two" },
];

describe("buildCarouselAdSpec", () => {
  it("maps cards to child_attachments with per-card headline/description", () => {
    const spec = buildCarouselAdSpec({
      pageId: "p1", link: "https://shop.com/x", message: "Shop the range", ctaType: "SHOP_NOW", cards: baseCards,
    });
    expect(spec.page_id).toBe("p1");
    expect(spec.link_data.message).toBe("Shop the range");
    expect(spec.link_data.child_attachments).toHaveLength(2);
    expect(spec.link_data.child_attachments[0]).toMatchObject({
      image_hash: "h1",
      name: "Card one",
      description: "First",
      call_to_action: { type: "SHOP_NOW", value: { link: "https://shop.com/x" } },
    });
    // Second card has no description → key omitted, not null.
    expect(spec.link_data.child_attachments[1]).not.toHaveProperty("description");
  });

  it("a card's own link/cta overrides the shared defaults", () => {
    const spec = buildCarouselAdSpec({
      pageId: "p1", link: "https://shop.com/all", ctaType: "SHOP_NOW",
      cards: [{ imageHash: "h1", link: "https://shop.com/deep", ctaType: "LEARN_MORE" }],
    });
    expect(spec.link_data.child_attachments[0].link).toBe("https://shop.com/deep");
    expect(spec.link_data.child_attachments[0].call_to_action).toEqual({
      type: "LEARN_MORE", value: { link: "https://shop.com/deep" },
    });
  });

  it("drops cards missing an image_hash (never posts a card with no media)", () => {
    const spec = buildCarouselAdSpec({
      pageId: "p1", link: "https://shop.com/x", cards: [{ imageHash: "h1" }, { headline: "no image" }],
    });
    expect(spec.link_data.child_attachments).toHaveLength(1);
  });

  it("attaches the IG actor and defaults the Meta optimization flags", () => {
    const spec = buildCarouselAdSpec({ pageId: "p1", igUserId: "ig1", cards: baseCards });
    expect(spec.instagram_user_id).toBe("ig1");
    expect(spec.link_data.multi_share_optimized).toBe(true);
    expect(spec.link_data.multi_share_end_card).toBe(true);
  });

  it("preserves strategist card order when multiShareOptimized is false", () => {
    const spec = buildCarouselAdSpec({ pageId: "p1", cards: baseCards, multiShareOptimized: false });
    expect(spec.link_data.multi_share_optimized).toBe(false);
  });
});
