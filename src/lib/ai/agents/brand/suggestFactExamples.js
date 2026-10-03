/**
 * Two short example facts for one Business Context section, written for THIS business, so the
 * owner sees the shape of a good answer in their own world instead of a generic one.
 *
 * ⚠️ EXAMPLES, NEVER FACTS. Nothing here is saved or read by the ad step. They are placeholders
 * the owner rewrites with what is actually true, so the prompt asks for plausible shapes, and the
 * drawer labels them as examples.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const WHAT_EACH_HOLDS = {
  how_it_works: "what the buyer gets and why it is worth it",
  proof: "a number, rating, guarantee or credential the business could back up",
  customer_words: "a line a customer might say in a review, in their own words",
  alternative: "what a buyer would use instead (a competitor, an agency, doing it themselves) and how this business differs",
  brand_words: "a line the business itself might say, in its own voice",
  detail: "any other concrete, specific fact about the business",
};

// No .max(): Anthropic structured output rejects maxItems. The slice below keeps two.
const schema = z.object({ examples: z.array(z.string()) });

export async function suggestFactExamples({ kind, business, meter }) {
  const holds = WHAT_EACH_HOLDS[kind];
  if (!holds) return [];
  const about = [
    business?.business_name && `Name: ${business.business_name}`,
    business?.industry && `Industry: ${business.industry}`,
    business?.business_description && `About: ${String(business.business_description).slice(0, 600)}`,
  ].filter(Boolean).join("\n");

  // ⚠️ preferredModel names a non-reasoning model: the fast chain leads with o4-mini, which
  // spends a short budget reasoning and returns nothing.
  const { object } = await generateObjectWithFallback("fast", {
    schema,
    maxOutputTokens: 300,
    meter,
    prompt: `Write 2 short example entries for a business owner filling in a list of facts about their business.

${about || "Industry: unknown"}

Each entry is ${holds}. Make them specific to this kind of business, under 15 words each, plain words, no em dashes, no quotation marks.`,
  }, "claude-haiku");

  return (object?.examples || []).map((e) => e.trim()).filter(Boolean).slice(0, 2);
}
