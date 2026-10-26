/**
 * A carousel, written by the one ad writer as ONE ad with cards (migration item 4, 2026-10-03).
 *
 * ⚠️ A CAROUSEL IS ONE AD, NOT SEVERAL. One argument, one primary text and one button for the
 * whole swipe; each card has its own picture, words on the image, headline and description. The
 * old builder picked a fixed beat per card from a list (carouselBeats.js), and a list of beats is
 * a template: the writer names each card's job here, in its own words.
 *
 * Campaign drafts only (owner call 2026-10-03): plain chat never makes a carousel. Square cards.
 *
 * ⚠️ "THE LAST MAKES ACTING EASY" DREW BUTTONS (carousel round 2, 2026-10-03): two of four last cards
 * came back as a booking screen with a "Book" button, which Meta refuses, and the redraw ran out of
 * time. The brief says the last card gives the reason to act and that Meta adds the button.
 */
import { z } from "zod";
import { adIdeaSchema } from "../ideaSchema";
import { RENDERS, MAX_IMAGE_WORDS } from "../designSchema";

// Meta's recommended lengths for a carousel card, so none of it is cut under the card.
export const CARD_HEADLINE_MAX = 32;
export const CARD_DESCRIPTION_MAX = 18;
export const MIN_CARDS = 2;
export const MAX_CARDS = 10;

export const cardSchema = z.object({
  job: z.string().describe("What this card does in the swipe, in a few plain words of your own (card 1 stops the scroll)."),
  picture: z.string().describe("What this card shows, in one or two sentences a designer could build from, with the real words in any screen or conversation."),
  on_image_words: z.string().describe(`The exact words on this card, ${MAX_IMAGE_WORDS} at most, or "" when it needs none.`),
  render: z.string().describe(`One of ${RENDERS.join(", ")}.`),
  photo: z.string().nullable().describe("The photograph this card needs when it shows anything real, under 50 words, with no words or logos in it, and how it is shot. Null when it is all type, a screen or numbers."),
  headline: z.string().describe(`${CARD_HEADLINE_MAX} characters at most, shown under this card: what this card gives the reader.`),
  description: z.string().describe(`${CARD_DESCRIPTION_MAX} characters at most, under the headline, or "" for none.`),
});

// A card is always laid out, so a carousel has no picture build (build, image_prompt).
const SHARED = adIdeaSchema.omit({ picture: true, on_image_words: true, build: true, image_prompt: true, photo: true, headline: true, description: true });

export const carouselIdeaSchema = SHARED.extend({
  cards: z.array(cardSchema).min(MIN_CARDS).max(MAX_CARDS).describe("The cards in swipe order, as many as the argument needs, usually 3 to 5."),
});

export const carouselIdeasSchema = (count) => z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences, written before any ad."),
  ads: z.array(carouselIdeaSchema).length(count).describe(count === 1 ? "The one carousel." : `Exactly ${count} carousels, each a different bet.`),
});

/** What the writer is told when the ad is a carousel. */
export const CAROUSEL_BRIEF = "[A CAROUSEL] This ad is a carousel: one ad people swipe through, square cards read in order. "
  + "It makes one argument, with one primary text and one button for the whole swipe. Card 1 has to stop the scroll on its "
  + "own, because most people only ever see it. Every next card gives a new reason to keep going (a step, a proof, a detail, "
  + "what changes), never the same point in new words, and the last gives the reason to act now. Meta puts the real button "
  + "under every card, so no card shows a button, a booking screen or a sign-up form. Use as many cards as the argument "
  + "needs, usually 3 to 5. Each card is a finished picture of its own, with its own words on the image (short, or none), "
  + "headline and description. The cards share one look, set when they are drawn, so describe what each shows, not its style.";

/**
 * A written carousel in the shape everything downstream reads: card 1's picture and lines on the
 * ad itself (the checks, the draft box, isV2), and the cards kept whole. Pure.
 */
export function asCarouselAd(idea) {
  const cards = Array.isArray(idea?.cards) ? idea.cards : [];
  const first = cards[0] || {};
  return {
    ...idea,
    media_type: "carousel",
    picture: first.picture || "", on_image_words: first.on_image_words || "", render: first.render || "designed",
    photo: first.photo ?? null, headline: first.headline || "", description: first.description || "",
    cards,
  };
}

/** Each card as an ad of its own, for the checks one ad gets. Pure. */
export function cardsAsAds(idea) {
  return (idea?.cards || []).map((card) => ({ ...idea, ...card, cards: undefined }));
}
