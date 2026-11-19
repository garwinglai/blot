/**
 * The described ad's brief and the look at a finished picture (drawAd). Every other brief is
 * CONCEPT_CRAFT_V2, which shares its picture and word lines with these (craft.js).
 */
import { renderClientBlock } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";
import { PHOTO_FEEL, PICTURE_PROMPT } from "./craft";

const CLAIMS = "Every claim you add about the business (a number, a result, an ingredient, a feature, a review, a quote) comes from [THE CLIENT] and keeps the meaning it has there, also when you shorten it. A customer's words in quote marks are theirs exactly. That includes every word and number the picture shows, on a tag, a document, a package or a screen. Scenes, people and moments are yours to invent.";

/**
 * The whole brief for one described ad (writeAdIdeas kind "described"): their ad and how to brief
 * the image model, but not the how-many-words line, since the words are theirs.
 * Pure.
 */
export function describedWriterBrief(description, words = undefined) {
  return [describedBrief(description, words), CLAIMS, PHOTO_FEEL, PICTURE_PROMPT].join("\n\n");
}

/**
 * The writer's brief for an ad the owner described: make exactly that one ad, with exactly the
 * words they asked for (askedWords), and design it as any other ad.
 *
 * ⚠️ DESIGNED, NOT PASSED THROUGH (owner call 2026-10-11). Their words went to the image model as
 * its whole prompt, and a split ad came back as a generic AI ad with a stray "Shop Now". The
 * writer now designs it, adding nothing they did not ask for.
 * `words`: their text, null for none, undefined when it could not be read. Pure.
 */
export function describedBrief(description, words = undefined) {
  const text = words ? `The words on the image are exactly: "${words}".` : words === null ? "They wrote no words for the image, so it carries none." : "Any words on the image are ones they wrote.";
  return `You are the creative director at the best performance ad shop there is. The owner described the ad they want, in their words: "${String(description || "").trim()}". Make that one ad, exactly as they described it: everything they asked for, and nothing they did not. ${text} Where they left a choice to you, make it plainly, and keep it the same everywhere in the ad. Their own words stay as they wrote them; the rules below are for what you add.`;
}

/** The look at the finished ad, before the owner sees it. `ad.on_image` null: the words are the prompt's. Pure. */
export function lookPrompt({ ad, research, refs }) {
  return [
    renderClientBlock(research.sections),
    `This is a finished Meta feed ad for this client, made by an image model from this prompt:\n${ad.image_prompt}`,
    ad.on_image == null ? "Any words on it are only the ones that prompt asks for." : `The words on it should read exactly: "${ad.on_image}".`,
    refs.length ? `After the ad come the reference images it was given: ${refs.map((r) => r.what).join(", ")}.` : null,
    // ⚠️ A REFERENCE'S SCENE IS NOT THIS BUSINESS'S (dogfood 2026-11-19: its man and garden came back in a
    // kitchen remodeler's ad, and nothing flagged it).
    refs.some((r) => r.follow) ? "Its people, place and objects are this business's own: any copied from the ad it was given to follow are broken." : null,
    "Look at it as the person scrolling past would, and as the owner who has to stand behind it. Read every word and number visible anywhere in it, on props and screens too. Say what is broken, if anything: words misspelled, garbled, repeated or different from the ones above; a number or claim [THE CLIENT] does not support; the product drawn differently from its reference; the logo mangled; another company's brand or product anywhere in it; anything the prompt asks for that is missing or wrong; anything that says the opposite of the idea. Taste, layout and style are the image model's call. When something is broken, write one short edit instruction that fixes it, naming what to change and where, and say whether the fault is in the words.",
  ].filter(Boolean).join("\n\n");
}
