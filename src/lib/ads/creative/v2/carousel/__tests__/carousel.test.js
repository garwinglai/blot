/**
 * A carousel written by the one ad writer: one ad with cards, checked card by card and as a set
 * (migration item 4, 2026-10-03).
 */
import { describe, it, expect } from "vitest";
import { carouselIdeaSchema, asCarouselAd, cardsAsAds, CAROUSEL_BRIEF } from "../carouselIdea";
import { cardsRepeat, cardsTooLong, checkCarousels } from "../checkCarousel";
import { adWriterPrompt } from "../../writeAdIdeas";

const card = (over = {}) => ({ job: "stops the scroll", picture: "A wool runner on a mossy rock by a stream, early light.", on_image_words: "Wool, not plastic.", render: "photo", photo: "A wool runner on a mossy rock, phone snapshot.", headline: "Made from merino wool", description: "", ...over });
const carousel = (cards) => ({
  who: "w", feel: "f", awareness: "problem_aware", argument: "Wool, not oil", why: "y", format: "carousel", why_it_stops: "s",
  primary_text: "Most sneakers are plastic. Ours are wool.", cta: "SHOP_NOW", kind: "product_hero", hook_type: "bold_claim", offer: "none", cards,
});

describe("the carousel the writer writes", () => {
  it("is one ad with 2 to 10 cards", () => {
    expect(carouselIdeaSchema.safeParse(carousel([card(), card({ on_image_words: "Machine washable." })])).success).toBe(true);
    expect(carouselIdeaSchema.safeParse(carousel([card()])).success).toBe(false);
  });

  it("puts card 1 on the ad itself, keeping every card", () => {
    const ad = asCarouselAd(carousel([card(), card({ picture: "Two runners in a washing machine drum.", on_image_words: "Machine washable.", headline: "Toss them in the wash" })]));
    expect(ad).toMatchObject({ media_type: "carousel", on_image_words: "Wool, not plastic.", headline: "Made from merino wool" });
    expect(ad.cards).toHaveLength(2);
    expect(cardsAsAds(ad)[1]).toMatchObject({ argument: "Wool, not oil", on_image_words: "Machine washable." });
  });

  it("is told what a carousel is, only when it is one", () => {
    const research = { sections: {} };
    expect(adWriterPrompt({ kind: "chat", research, carousel: true })).toContain(CAROUSEL_BRIEF);
    expect(adWriterPrompt({ kind: "chat", research })).not.toContain("[A CAROUSEL]");
    expect(CAROUSEL_BRIEF).toMatch(/no card shows a button/);
  });
});

describe("the set held together", () => {
  it("sends back two cards that say the same thing or show the same picture", () => {
    expect(cardsRepeat([card(), card({ picture: "A wool sneaker beside a coffee mug on a desk.", on_image_words: "Plastic? No. Wool.", headline: "Wool, never plastic" })])[0]).toMatch(/cards 1 and 2 say the same thing/);
    expect(cardsRepeat([card(), card({ on_image_words: "Machine washable.", headline: "Toss them in the wash" })])[0]).toMatch(/show the same picture/);
    expect(cardsRepeat([card(), card({ picture: "Two runners tumbling in a washing machine drum, seen through the glass door.", on_image_words: "Machine washable.", headline: "Toss them in the wash" })])).toEqual([]);
  });

  it("keeps each card's lines to what Meta shows under it", () => {
    const faults = cardsTooLong([card({ headline: "A headline far too long to fit under a card", description: "A description that runs on" })]);
    expect(faults).toHaveLength(2);
    // A character or two over is shown whole, and is not worth the owner's attention.
    expect(cardsTooLong([card({ headline: "Shoes made from wool, not plastic" })])).toEqual([]);
  });

  it("names the carousel and the card for every fault", () => {
    const faults = checkCarousels([carousel([card(), card({ on_image_words: "Wool, not plastic." })])], { sections: {} });
    expect(faults.length).toBeGreaterThan(0);
    expect(faults.every((f) => f.startsWith("Carousel 1, "))).toBe(true);
  });
});
