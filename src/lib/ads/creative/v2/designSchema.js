/**
 * What a v2 concept carries beyond today's: the whole ad, decided together.
 *
 * ⚠️ THE PICTURE IS DECIDED WITH THE WORDS, BY THE SAME MIND. The old road wrote a hook
 * here and let three later passes (cohort brief, art director, type menu) decide what the
 * picture was and what else got printed on it. The 2026-09-29 experiment wrote the picture,
 * the image words and the copy in one call and beat that road on every brand.
 *
 * ⚠️ `render` IS THE ROUTE, NOT A STYLE. Photographs of people and products come out best
 * from the image model; numbers, charts, comparisons and product demos come out best set in
 * HTML by code, where every letter is real type (owner read of the same experiment).
 */
import { z } from "zod";
import { conceptSchema } from "@/lib/ads/campaignFlow/concepts/conceptsSchema";
import { conceptTagsSchema, FORMATS } from "@/lib/ads/creative/creativeTags";
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

export { FORMATS };

export const RENDERS = Object.freeze(["photo", "designed"]);

/** The most words that may sit on the picture. The owner's rule: a picture says the rest. */
export const MAX_IMAGE_WORDS = 8;

export const designSchema = z.object({
  format: z.enum(FORMATS).describe("What kind of picture this is."),
  picture: z.string().describe(
    "What the image shows, in one or two sentences a designer could build from. For a demo, the actual exchange or screen, "
    + "with the real words in it.",
  ),
  render: z.enum(RENDERS).describe(
    "photo: the photograph fills the frame and the words sit on it. designed: a laid-out graphic (a chat, the product's screen, "
    + "a comparison, a chart, one big number, a text thread), which may hold a photograph as one of its parts.",
  ),
  photo: z.string().nullable().describe(
    "The photograph this ad needs, whenever the picture shows anything real (the product, a person, a place, a before and after "
    + "of real things), whichever render it is: the photograph alone, with no words, logos or text in it, under 50 words. Null "
    + "only when everything in the picture is type, a screen, a chart or numbers.",
  ),
  ground: z.string().describe(
    "The background this ad sits on, as one hex color, chosen by you so the ad looks designed and sits well with the brand's colors. "
    + "The brand's colors are the accents (pills, highlighted words, buttons inside a depicted screen), not necessarily the ground. "
    + "Chosen per ad, so the set does not all sit on one color.",
  ),
});

export const draftSchema = z.object({
  headline: z.string().describe("Under 40 characters, shown under the image."),
  primary_text: z.string().describe("Under 125 characters, shown above the image. Carries what the picture cannot."),
  description: z.string().describe("Under 27 characters, shown under the headline. Says something the picture and headline do not."),
  cta: z.enum(META_CTAS).describe(
    "The button Meta puts under the ad: the one this buyer is ready to press for what the page offers. A free trial or a signup "
    + "is SIGN_UP, a purchase SHOP_NOW or ORDER_NOW, a booking BOOK_NOW, a quote GET_QUOTE, and LEARN_MORE when they are not "
    + "ready to act yet. Never a buy button on a campaign that is not selling.",
  ),
});

export const conceptV2Schema = conceptSchema.extend({
  hook: z.string().describe(
    `The exact words on the image, ${MAX_IMAGE_WORDS} words at most, and "" when the picture needs none. Only what the picture `
    + "cannot say by itself.",
  ),
  idea: z.string().describe("Who it speaks to, and what this ad tests that the others do not, in one sentence."),
  design: designSchema,
  draft: draftSchema,
  tags: conceptTagsSchema.extend({
    picture: z.enum(FORMATS).describe("The same as design.format. Results pool by it, so ads of one format add up."),
  }),
});
