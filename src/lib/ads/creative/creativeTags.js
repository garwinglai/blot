/**
 * What an ad is made of, as a short fixed list of tags, so results add up across campaigns.
 *
 * ⚠️ WHY TAGS AND NOT ONE-CHANGE-AT-A-TIME TESTS. Owner call 2026-09-29, on Meta's Andromeda
 * delivery: Meta matches each ad to the people it predicts will respond and moves spend to its
 * pick within days, and ads that look alike are treated as one ad and share one slot. So a
 * pair of ads differing only in their words is not a test, and "which change caused the win"
 * cannot be answered inside the platform. What CAN be learned is which kinds of ad keep
 * winning for this product, across many ads and campaigns. That needs every ad described the
 * same way, in words that pool.
 *
 * ⚠️ CLOSED LISTS, BECAUSE FREE TEXT NEVER ADDS UP. "Founder talking to camera" and "owner on
 * camera" are one kind of picture and two strings. `speaks_to` stays free text on purpose: it
 * pushes each ad at a different person and is read by people, never grouped on.
 *
 * ⚠️ `picture` IS THE GENERATOR'S OWN LAYOUT LIST (AD_TECHNIQUES), so the tag on a generated
 * ad is the picture it actually got. A tag the renderer ignores would teach the next campaign
 * about a picture nobody made. Pictures the owner brings can be anything, so their read uses
 * the wider OWNER_PICTURES list, which contains every generated one.
 */
import { z } from "zod";
import { AD_TECHNIQUES } from "./angleDirection";

/** The layouts Blot can generate. */
export const PICTURES = Object.freeze(AD_TECHNIQUES.map((t) => t.id));

/**
 * The kinds of picture a creative v2 concept is (creative/v2/designSchema). On that road the
 * concept picks its own picture, so the tag is its format rather than a generator layout.
 */
export const FORMATS = Object.freeze([
  "product_demo", "chat_demo", "before_after", "comparison", "big_number", "chart",
  "photo_in_use", "text_message", "review", "statement", "offer", "output",
]);

/** Every picture a shared image can be, the generated ones and the v2 formats included. */
export const OWNER_PICTURES = Object.freeze([...new Set([
  ...PICTURES, "product_hero", "person_to_camera", "screenshot", "text_statement", "testimonial", "other", ...FORMATS,
])]);

export const HOOK_TYPES = Object.freeze(["question", "number", "bold_claim", "callout", "story", "how_to"]);

export const OFFER_KINDS = Object.freeze(["none", "free_trial", "discount", "guarantee", "free_shipping", "bonus", "other"]);

/** The tags results are pooled on. `speaks_to` is not one of them: see above. */
export const POOLED_TAGS = Object.freeze(["picture", "hook_type", "offer"]);

export const conceptTagsSchema = z.object({
  speaks_to: z.string().describe(
    "Who this ad talks to, in a few plain words. Spread these across the set: Meta shows each ad to the people "
    + "it predicts will respond, so ads aimed at different people reach different buyers.",
  ),
  picture: z.enum(PICTURES).describe(
    "The layout of the picture. contrast: what this replaces beside the product. problem_moment: the situation "
    + "it is for, product in it. before_after: the same scene twice. payoff_in_use: someone using it. Ads with "
    + "the same picture and different words look like one ad to Meta, so vary this.",
  ),
  hook_type: z.enum(HOOK_TYPES).describe(
    "How the hook opens. question, number (a real figure they have), bold_claim, callout (names the reader), "
    + "story (a moment they lived), how_to.",
  ),
  offer: z.enum(OFFER_KINDS).describe(
    "The offer this ad leads with, from what the business already gives a new customer. none when it leads "
    + "with no offer. Your call per ad: use it where it earns its place, not on every ad by default.",
  ),
});

/** The tags an ad carries, cleaned to the lists, or null. Pure. */
export function cleanTags(tags) {
  if (!tags || typeof tags !== "object") return null;
  const pick = (value, list) => (list.includes(value) ? value : null);
  const out = {
    speaks_to: typeof tags.speaks_to === "string" && tags.speaks_to.trim() ? tags.speaks_to.trim().slice(0, 80) : null,
    picture: pick(tags.picture, OWNER_PICTURES),
    hook_type: pick(tags.hook_type, HOOK_TYPES),
    offer: pick(tags.offer, OFFER_KINDS),
  };
  return Object.values(out).some(Boolean) ? out : null;
}

const WORDS = {
  contrast: "side by side", problem_moment: "the problem moment", before_after: "before and after",
  payoff_in_use: "in use", product_demo: "a product demo", chat_demo: "a chat demo", comparison: "a comparison",
  big_number: "one big number", chart: "a chart", photo_in_use: "a photo in use", text_message: "a text thread",
  review: "a customer review", statement: "a bold statement", offer: "the offer", output: "what it made", product_hero: "the product on its own", person_to_camera: "a person to camera",
  screenshot: "a screenshot", text_statement: "a bold line of text", testimonial: "a customer's words",
  question: "a question", number: "a number", bold_claim: "a bold claim", callout: "calls out the reader",
  story: "a story", how_to: "a how-to", none: "no offer", free_trial: "the free trial", discount: "money off",
  guarantee: "the guarantee", free_shipping: "free shipping", bonus: "a bonus", other: "other",
};

/** A tag value in plain words, for anything a person reads. */
export const tagWords = (value) => WORDS[value] || String(value || "").replace(/_/g, " ");

/** One line describing an ad's tags, or "". Pure. */
export function tagLine(tags) {
  const t = cleanTags(tags);
  if (!t) return "";
  return [
    t.speaks_to ? `for ${t.speaks_to}` : null,
    t.picture ? `picture: ${tagWords(t.picture)}` : null,
    t.hook_type ? `opens with ${tagWords(t.hook_type)}` : null,
    t.offer && t.offer !== "none" ? `leads with ${tagWords(t.offer)}` : null,
  ].filter(Boolean).join(", ");
}
