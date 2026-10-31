/**
 * The described ad's brief. Every other brief is
 * CONCEPT_CRAFT_V2, which shares its picture and word lines with these (craft.js).
 */
import { renderClientBlock } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";
import { BUILD_CHOICE, PICTURE_PROMPT } from "./craft";

const CLAIMS = "Every claim you add about the business (a number, a result, an ingredient, a feature, a review, a quote) comes from [THE CLIENT] and keeps the meaning it has there, also when you shorten it. A customer's words in quote marks are theirs exactly. That includes every word and number the picture shows, on a tag, a document, a package or a screen. Scenes, people and moments are yours to invent.";

/**
 * The whole brief for one described ad (writeAdIdeas kind "described"): their ad, the build choice
 * and how to brief the image model, but not the how-many-words line, since the words are theirs.
 * Pure.
 */
export function describedWriterBrief(description, words = undefined) {
  return [describedBrief(description, words), CLAIMS, BUILD_CHOICE, PICTURE_PROMPT].join("\n\n");
}

/**
 * The writer's brief for an ad the owner described: make exactly that one ad, with exactly the
 * words they asked for (askedWords), and design it as any other ad, picture or layout.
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
