/**
 * Derive brand feedstock fields from scraped content.
 *
 * Takes scraped markdown (homepage + about + product pages, plus
 * optional review text) and asks an LLM to extract:
 *   - pain_points: problems the product solves (verbatim where possible)
 *   - use_cases: situations the product is used in
 *   - brand_story: founder / origin narrative (one paragraph)
 *   - positioning_notes: premium vs mass, science vs story, etc.
 *   - brand_voice_examples: 3-5 actual sentences showing how the brand sounds
 *
 * Intentionally does NOT derive restricted_topics — compliance content
 * should be user-declared, not LLM-inferred (the cost of a false
 * restriction is silently degrading creative).
 *
 * Conservative defaults: when the model isn't confident in a field,
 * it omits it. The caller merges derived output with existing brand
 * kit values rather than overwriting.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const MAX_PAIN_POINTS = 8;
const MAX_USE_CASES = 8;
const MAX_VOICE_EXAMPLES = 5;

// ── Output schema ────────────────────────────────────────────────────────

export const FeedstockResultSchema = z.object({
  declined: z.boolean(),
  decline_reason: z.string().max(500).optional(),
  pain_points: z.array(z.string().min(2).max(200)).max(MAX_PAIN_POINTS).default([]),
  use_cases: z.array(z.string().min(2).max(200)).max(MAX_USE_CASES).default([]),
  brand_story: z.string().max(2000).default(""),
  positioning_notes: z.string().max(1000).default(""),
  brand_voice_examples: z
    .array(z.string().min(10).max(280))
    .max(MAX_VOICE_EXAMPLES)
    .default([]),
  reasoning: z.string().max(2000).optional(),
});

// ── System prompt ────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are extracting creative-strategy FEEDSTOCK from a brand's website content. The output feeds an LLM that writes Meta ad creative.

You receive:
  - Scraped markdown content (homepage, about, product pages)
  - Optional review excerpts

You extract:
  - pain_points: 3-8 specific problems the product solves. Prefer customer phrasing from reviews when available. Concrete > abstract.
  - use_cases: 3-8 situations the product is used in. Concrete moments / settings / behaviors.
  - brand_story: 1 paragraph (50-200 words) of origin / founder narrative if discoverable. Empty string if not.
  - positioning_notes: 1-3 sentences of free-form positioning text. Premium vs mass, science vs story, key differentiator.
  - brand_voice_examples: 3-5 actual sentences quoted from the source content that exemplify how the brand sounds. Verbatim only — do not invent.

HARD RULES:
  - NEVER invent specifics. If the content doesn't tell you, return "" or [].
  - brand_voice_examples must be VERBATIM strings from the source content. Quote, don't paraphrase.
  - pain_points should be concrete (e.g. "dry skin that flares with fragrance"), not abstract ("skin issues").
  - Decline (declined=true) if the content is too thin to derive anything useful (e.g. only a contact form, only navigation).

Output: structured JSON matching the schema.`;

// ── User prompt builder ──────────────────────────────────────────────────

export function buildFeedstockUserPrompt({
  brand_name = null,
  industry = null,
  scraped_pages = [],
  review_excerpts = [],
}) {
  const pagesBlock = (scraped_pages || [])
    .filter((p) => p && p.markdown)
    .slice(0, 6) // cap on volume
    .map((p) => {
      const truncated = String(p.markdown).slice(0, 4000);
      return `### ${p.url || "(no url)"}\n${truncated}`;
    })
    .join("\n\n");

  const reviewsBlock = (review_excerpts || [])
    .slice(0, 30)
    .map((r) => `- "${String(r).slice(0, 400)}"`)
    .join("\n");

  return [
    "## Brand",
    JSON.stringify({ name: brand_name, industry }, null, 2),
    "",
    "## Scraped pages",
    pagesBlock || "(no scraped content)",
    "",
    "## Review excerpts",
    reviewsBlock || "(no reviews available)",
    "",
    "Extract feedstock per the schema. Quote verbatim where the rules require it. Decline cleanly if the content is too thin.",
  ].join("\n");
}

// ── Main entry point ─────────────────────────────────────────────────────

/**
 * @param {Object} args
 * @param {string} [args.brand_name]
 * @param {string} [args.industry]
 * @param {Array<{ url, markdown }>} [args.scraped_pages]
 * @param {string[]} [args.review_excerpts]
 * @returns {Promise<FeedstockResult>}
 */
export async function deriveBrandFeedstock({
  brand_name = null,
  industry = null,
  scraped_pages = [],
  review_excerpts = [],
}) {
  const hasContent =
    (scraped_pages || []).some((p) => p?.markdown) || (review_excerpts || []).length > 0;
  if (!hasContent) {
    return _emptyResult({ decline_reason: "no scraped content to analyze" });
  }

  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: FeedstockResultSchema,
      system: SYSTEM_PROMPT,
      prompt: buildFeedstockUserPrompt({
        brand_name,
        industry,
        scraped_pages,
        review_excerpts,
      }),
      maxTokens: 2000,
      temperature: 0.2,
    });
    return object;
  } catch (err) {
    console.warn("[deriveBrandFeedstock] failed:", err.message);
    return _emptyResult({ decline_reason: `LLM call failed: ${err.message}` });
  }
}

function _emptyResult({ decline_reason }) {
  return {
    declined: true,
    decline_reason,
    pain_points: [],
    use_cases: [],
    brand_story: "",
    positioning_notes: "",
    brand_voice_examples: [],
  };
}

// ── Merge helper ─────────────────────────────────────────────────────────

/**
 * Merge LLM-derived feedstock with the existing brand-kit values.
 * Rules:
 *   - Arrays: deduplicated union, capped at the field max
 *   - Strings: use existing if present, else derived
 * Never silently drops user-entered values.
 */
export function mergeFeedstock(existing, derived) {
  if (!derived || derived.declined) return existing;

  const mergeList = (a, b, max) => {
    const seen = new Set();
    const out = [];
    for (const v of [...(a || []), ...(b || [])]) {
      const s = typeof v === "string" ? v.trim() : null;
      if (!s) continue;
      const lower = s.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(s);
      if (out.length >= max) break;
    }
    return out;
  };

  return {
    pain_points: mergeList(existing?.pain_points, derived.pain_points, MAX_PAIN_POINTS),
    use_cases: mergeList(existing?.use_cases, derived.use_cases, MAX_USE_CASES),
    brand_story:
      (existing?.brand_story && existing.brand_story.trim().length > 0)
        ? existing.brand_story
        : derived.brand_story || "",
    positioning_notes:
      (existing?.positioning_notes && existing.positioning_notes.trim().length > 0)
        ? existing.positioning_notes
        : derived.positioning_notes || "",
    brand_voice_examples: mergeList(
      existing?.brand_voice_examples,
      derived.brand_voice_examples,
      MAX_VOICE_EXAMPLES,
    ),
  };
}

// Exported for tests
export const __test__ = { SYSTEM_PROMPT, buildFeedstockUserPrompt, _emptyResult };
