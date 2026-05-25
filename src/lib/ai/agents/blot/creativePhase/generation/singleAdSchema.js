/**
 * Structured output schema for a single ad's generated copy.
 *
 * Constraints encoded in the schema (not just the prompt) so the model
 * retries on validation failure rather than silently slipping past:
 *   - hook:        6-12 words
 *   - headline:    ≤8 words
 *   - primary_text: 50-125 words, 2 variants
 *   - description: ≤4 words (Meta description field)
 *   - cta:         enum of Meta CTA button types
 */

import { z } from "zod";

const META_CTAS = [
  "SHOP_NOW", "LEARN_MORE", "SIGN_UP", "GET_OFFER", "ORDER_NOW",
  "BOOK_NOW", "DOWNLOAD", "SUBSCRIBE", "CONTACT_US", "APPLY_NOW",
  "GET_QUOTE", "WATCH_MORE", "SEE_MORE", "GET_STARTED",
];

const wordCount = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;

export const singleAdCreativeSchema = z.object({
  hook: z.string()
    .refine((s) => {
      const n = wordCount(s);
      return n >= 6 && n <= 12;
    }, { message: "hook must be 6-12 words" })
    .describe("Opening scroll-stop. 6-12 words. Specific noun or numeral. No vague verbs."),
  headline: z.string()
    .refine((s) => wordCount(s) <= 8, { message: "headline must be ≤8 words" })
    .describe("Meta headline field. ≤8 words. Benefit-led."),
  primary_texts: z.array(z.string()
    .refine((s) => {
      const n = wordCount(s);
      return n >= 50 && n <= 125;
    }, { message: "primary_text must be 50-125 words" }))
    .length(2)
    .describe("Two primary text variants. Each 50-125 words. Different framings within the same angle."),
  description: z.string()
    .refine((s) => wordCount(s) <= 4, { message: "description must be ≤4 words" })
    .optional()
    .describe("Meta description field. ≤4 words. Optional."),
  cta: z.enum(META_CTAS).describe("Meta CTA button type"),
  reasoning: z.string().min(20)
    .describe("Why these choices match the angle, voice anchors, and prior ad differentiation"),
});

export { META_CTAS };
