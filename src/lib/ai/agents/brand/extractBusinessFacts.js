/**
 * Read a business's pages into short facts, each with the page it came from.
 *
 * ⚠️ FACTS, NOT CLAIMS, AND NEVER AD COPY. The old read summarized a site into benefit bullets
 * ("Integrates seamlessly with Meta, Shopify, and Canva"), which is the site's marketing said
 * again in a model's voice, and the ad step copied it into ad after ad. The experiment that beat
 * the pipeline (2026-09-29) was fed plain facts instead: how the product works, what the buyer
 * gets, what customers say. Ideas come from those; lines come from the model.
 *
 * ⚠️ NO WORDS-TO-AVOID HERE. The old read guessed them "from tone", and every ad holding one was
 * then refused: a hard block built on a guess. Only the owner says what is off-limits.
 *
 * Schema rules from deriveBrandFeedstock: no min, max, optional or default. They reject the
 * whole object; caps live in the description and in code.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

export const FACT_KINDS = Object.freeze(["how_it_works", "customer_words", "brand_words", "proof", "alternative", "detail"]);
const MAX_FACTS = 40;

const factsSchema = z.object({
  facts: z.array(z.object({
    kind: z.enum(FACT_KINDS).describe(
      "how_it_works: the value to the buyer, for any kind of business: what it is, what it is made of or how it works, and what the buyer actually gets (a shirt's fabric and fit, a service's steps and what is included, an app's workflow). customer_words: a customer's own words, "
      + "quoted exactly: a review, a testimonial, a question buyers ask. brand_words: one of the business's own lines, quoted exactly, "
      + "that shows how it talks. proof: something it can back up, such as a number, a rating, a count of customers, a guarantee or a "
      + "credential, with the figure exactly as the page gives it. alternative: what the buyer would otherwise use, and how this differs. "
      + "detail: any other concrete fact.",
    ),
    text: z.string().describe("One fact in one plain sentence under 200 characters, or the exact quote for customer_words and brand_words."),
    source_url: z.string().nullable().describe("The page it came from, as given above."),
  })).describe(`Up to ${MAX_FACTS} facts, the most concrete first. Only what the pages say. Leave out slogans and benefit claims with nothing concrete in them.`),
});

export function factsPrompt({ name, pages }) {
  return [
    `These are pages from ${name || "a business"}'s website. Write down what is true about the business, as short facts.`,
    "Prefer the concrete: how it works, what someone gets and when, prices and terms, real numbers, what customers actually said, "
    + "what they would use instead. A fact names a thing; a claim only praises it. Keep facts, drop claims.",
    "Quote customer words and brand lines exactly. Everything else in plain words, as you would tell a colleague.",
    "Write down only what the pages say. When they do not say something, leave it out.",
    ...pages.map((p) => `--- ${p.url} ---\n${p.text}`),
  ].join("\n\n");
}

/** @returns {Promise<{kind, text, source_url}[]>} */
export async function extractBusinessFacts({ name, pages, meter = null }) {
  if (!pages?.length) return [];
  const { object } = await generateObjectWithFallback("analysis", {
    schema: factsSchema,
    prompt: factsPrompt({ name, pages }),
    maxOutputTokens: 8000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "low" } },
    ...(meter ? { meter } : { unmetered: "business facts read" }),
  }, "claude-opus");
  const urls = new Set(pages.map((p) => p.url));
  return (object?.facts || [])
    .filter((f) => FACT_KINDS.includes(f?.kind) && typeof f.text === "string" && f.text.trim())
    .slice(0, MAX_FACTS)
    .map((f) => ({ kind: f.kind, text: f.text.trim().slice(0, 400), source_url: urls.has(f.source_url) ? f.source_url : null }));
}
