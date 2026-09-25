/**
 * Derive brand feedstock fields from scraped content.
 *
 * Takes scraped markdown (homepage + about + product pages, plus
 * optional review text) and asks an LLM to extract:
 *   - pain_points: what the BUYER was living with before they found this (see below)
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
 *
 * ⚠️ A PAIN POINT IS THE BUYER'S EXPERIENCE, NOT THE PRODUCT'S JOB, AND THE DIFFERENCE ONLY
 * SHOWS UP FOR SOME BUSINESSES. This asked for "problems the product solves", which is the
 * same sentence as the buyer's experience whenever the problem is physically felt — live on
 * allbirds.com it returned "socks that slip or show above low-cut sneakers" and "feet tired
 * after everyday wear", which is exactly right and needs no translation.
 *
 * It breaks for a product whose value is INFORMATION, because there the problem it solves is
 * by definition something the buyer has not noticed. Live on blot.dev, same code, same
 * instruction: "not knowing when to scale, pause, or kill an ad based on performance data",
 * "ad creative fatigue hitting in as few as 5 days", "Meta attribution changes making numbers
 * unreliable". Every one true about the product, and none of them a sentence anybody has ever
 * said about their own week. Five of eight came back like that, the ads step read them as the
 * buyer's voice, and cold ads opened on instrument readings — "$0 left. Still running." — for
 * people who have never seen the instrument.
 *
 * So the ask is the buyer's side of it. For shoes that changes nothing. For an instrument it
 * is the whole difference between "you can't see where your budget went" (the product's
 * claim) and "spent $500, got nothing" (theirs). Still evidence-bound: what the content
 * supports, never a guess at a feeling.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const MAX_PAIN_POINTS = 8;
const MAX_USE_CASES = 8;
const MAX_VOICE_EXAMPLES = 5;

const MAX_PAGES = 6;

/**
 * ⚠️ THIS CAP IS APPLIED TO PROSE, NOT TO RAW MARKDOWN, AND THE DIFFERENCE IS
 * THE WHOLE FEEDSTOCK. It used to slice 4000 characters off the FRONT of
 * Firecrawl's raw output, which on a real storefront is the header: a wishlist
 * link, "skip to content", a promo banner, the nav, and — on every Shopify site
 * — the country/currency selector, which alone is a couple of thousand
 * characters of flag images and "Luxembourg - EUR".
 *
 * Measured live on rothys.com, 2026-09-25 (lead dbce9dfa):
 *
 *     4 pages crawled, 214,552 characters of markdown
 *     raw 0..4000 on ALL FOUR pages ends mid-country-list
 *     → declined: "All scraped pages rendered only navigation, currency
 *        selectors, and a promotional banner"
 *
 * The model was describing what it was handed, accurately. The same crawl fed
 * whole to analyzeBrandFromContent produced a full business description, the
 * audience and four value props, because that path never truncated. The owner
 * then saw "We couldn't pull these from your site: brand voice examples,
 * positioning" plus an empty Your Buyer section — a claim about THEIR site,
 * caused by our slice. Rothy's "About Women's Shoes" copy, which is exactly the
 * feedstock this call exists to read, sits at raw offset ~20,000.
 *
 * So strip the chrome first and cap what is left. After `readablePageText`,
 * Rothy's 214,552 characters become 18,574 of actual sentences, and the cap
 * stops mattering on most sites at all.
 */
const PAGE_CHAR_CAP = 6000;

// ── Output schema ────────────────────────────────────────────────────────

/**
 * ⚠️ NO `.max()`, NO `.min()`, NO `.optional()`, NO `.default()` ON ANYTHING HERE,
 * AND EVERY ONE OF THOSE COST THE BRAND KIT ITS VOICE SECTION.
 *
 * Measured live on nike.com, 2026-09-06:
 *
 *     [Router] claude-sonnet returned a shape the schema rejected:
 *              No object generated: response did not match schema.. Trying next...
 *     [deriveBrandFeedstock] failed: Provider returned error
 *     [analyzeBrandFromUrl] timing feedstock: 18936ms
 *
 * Nineteen seconds, two providers, nothing to show for it — and downstream that
 * surfaces as "We couldn't pull these from your site: brand voice examples,
 * positioning" plus an empty Your Buyer section. It reads to the owner as Blot
 * being unable to understand their website. Their website was fine.
 *
 * The same three rules are written out at the top of auditLandingPage's schema,
 * which learned them the hard way first. This file never got the memo:
 *
 *   - LENGTH CAPS REJECT, THEY DO NOT TRIM. One voice example quoted at 300
 *     characters and Zod throws away the whole object — all five quotes, both
 *     lists, the story and the positioning. A cap belongs in the description
 *     (where overshooting is free) and in the clamp below.
 *   - `.min()` IS THE SAME TRAP POINTING THE OTHER WAY. `min(10)` on a voice
 *     example rejects everything over one short verbatim quote, and quoting
 *     short lines is exactly what a brand like this gives you.
 *   - `.optional()` AND `.default()` BOTH MAKE A FIELD OPTIONAL IN THE EMITTED
 *     JSON SCHEMA. The structured-output modes these tiers route through require
 *     `required` to list every property, so seven optional fields is seven ways
 *     for the call to fail before it starts. `.nullable()` is the tool.
 *
 * Ask for every field every time, take whatever comes back, and shape it in code
 * where a long sentence costs a truncation instead of a report.
 */
export const FeedstockResultSchema = z.object({
  declined: z
    .boolean()
    .describe("true only when the content is too thin to derive anything useful, for example a page that is nothing but a contact form or navigation."),
  decline_reason: z
    .string()
    .nullable()
    .describe("Null unless declined is true. One short sentence saying what was missing."),
  pain_points: z
    .array(z.string())
    .describe(
      `3 to ${MAX_PAIN_POINTS} problems in the BUYER'S OWN EXPERIENCE, each one short sentence under 200 characters: `
      + "what they were living with BEFORE they found this, said the way they would say it, not the way the product "
      + 'describes what it fixes. Concrete beats abstract: "dry skin that flares with fragrance", not "skin issues". '
      + "When the product's value is information, the two come apart and the buyer's side is the one to write: "
      + '"not knowing when to scale or kill an ad" is what the tool measures, "spent the budget and got nothing back" '
      + "is what happened to them. Only what the content actually evidences. Empty array if it does not say.",
    ),
  use_cases: z
    .array(z.string())
    .describe(`3 to ${MAX_USE_CASES} situations the product is used in, each under 200 characters. Concrete moments, settings or behaviours. Empty array if the content does not say.`),
  brand_story: z
    .string()
    .describe("One paragraph of 50 to 200 words of origin or founder narrative, if the content carries one. Empty string if it does not, and never invent one."),
  positioning_notes: z
    .string()
    .describe("One to three sentences under 1000 characters. Premium versus mass, science versus story, the key differentiator. Empty string if the content does not say."),
  brand_voice_examples: z
    .array(z.string())
    .describe(`3 to ${MAX_VOICE_EXAMPLES} sentences quoted VERBATIM from the source content that show how the brand sounds, each under 280 characters. Quote, never paraphrase. Empty array if nothing in the content is quotable.`),
  reasoning: z
    .string()
    .nullable()
    .describe("Null on almost every run. Use it only to note something a reader of these fields would otherwise misread."),
});

/**
 * The caps the schema used to enforce, applied where overshooting is survivable.
 *
 * ⚠️ IT CLAMPS RATHER THAN REJECTS, WHICH IS THE WHOLE POINT OF MOVING THEM HERE.
 * A voice example that runs long arrives trimmed instead of taking the other four
 * with it. Nothing here can throw.
 */
function _shape(object) {
  const line = (value, cap) => {
    const text = typeof value === "string" ? value.trim() : "";
    return text.length > cap ? `${text.slice(0, cap - 1).trimEnd()}…` : text;
  };
  const list = (value, max, cap) =>
    (Array.isArray(value) ? value : [])
      .map((v) => line(v, cap))
      // A blank entry is not a finding, and `.min()` used to reject the object
      // over one. Dropping it costs the entry and keeps the rest.
      .filter((v) => v.length > 1)
      .slice(0, max);

  return {
    declined: Boolean(object?.declined),
    decline_reason: line(object?.decline_reason, 500) || undefined,
    pain_points: list(object?.pain_points, MAX_PAIN_POINTS, 200),
    use_cases: list(object?.use_cases, MAX_USE_CASES, 200),
    brand_story: line(object?.brand_story, 2000),
    positioning_notes: line(object?.positioning_notes, 1000),
    brand_voice_examples: list(object?.brand_voice_examples, MAX_VOICE_EXAMPLES, 280),
  };
}

// ── System prompt ────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are extracting creative-strategy FEEDSTOCK from a brand's website content. The output feeds an LLM that writes Meta ad creative.

You receive:
  - Scraped markdown content (homepage, about, product pages)
  - Optional review excerpts

You extract:
  - pain_points: 3-8 problems in the BUYER'S experience before they found this product, in their words rather than the product's. Prefer customer phrasing from reviews when available. Concrete > abstract.
  - use_cases: 3-8 situations the product is used in. Concrete moments / settings / behaviors.
  - brand_story: 1 paragraph (50-200 words) of origin / founder narrative if discoverable. Empty string if not.
  - positioning_notes: 1-3 sentences of free-form positioning text. Premium vs mass, science vs story, key differentiator.
  - brand_voice_examples: 3-5 actual sentences quoted from the source content that exemplify how the brand sounds. Verbatim only — do not invent.

HARD RULES:
  - NEVER invent specifics. If the content doesn't tell you, return "" or [].
  - brand_voice_examples must be VERBATIM strings from the source content. Quote, don't paraphrase.
  - pain_points should be concrete (e.g. "dry skin that flares with fragrance"), not abstract ("skin issues").
  - pain_points are the BUYER'S side, not the product's. Ask: could they have said this sentence last month, before they knew this product existed? For a physical product that is usually the same sentence either way. For a product whose value is information it is not — what it measures ("frequency doubled", "when to scale or kill", "attribution is unreliable") is not what they feel ("spent the budget and got nothing", "it takes my whole weekend to launch anything"). Write what they feel, where the content supports it.
  - Decline (declined=true) if the content is too thin to derive anything useful (e.g. only a contact form, only navigation).

Output: structured JSON matching the schema.`;

// ── User prompt builder ──────────────────────────────────────────────────

/**
 * Markdown images and links, including the multi-line ones Firecrawl emits for
 * a card whose whole tile is a link. Written to tolerate one level of nested
 * parentheses in a URL, which product URLs do contain.
 */
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g;
const MARKDOWN_LINK = /\[([\s\S]*?)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g;

/**
 * One page's markdown as the sentences a reader would actually see.
 *
 * Three passes, each earning its place on real crawls (see PAGE_CHAR_CAP):
 *   - images go entirely, alt text included. A collection page is mostly
 *     `![Model wearing The Point III in Cherry.](https://cdn.shopify.com/...)`
 *     and the URL is pure token cost with nothing to extract from it.
 *   - links keep their LABEL and lose their target. "SHOP NEW CLOGS" is worth
 *     reading; the href behind it is not.
 *   - repeated lines collapse. The promo banner, nav and footer repeat several
 *     times within a single page and identically across every page of a site.
 *
 * ⚠️ IT MUST NOT DROP SHORT LINES WHOLESALE. Headlines are short, and headlines
 * are where a brand's voice actually lives — "CELEBRATE FLAVOR®" is four words
 * and it is the single best voice example snacks.com has.
 */
export function readablePageText(markdown) {
  const stripped = String(markdown || "")
    .replace(MARKDOWN_IMAGE, " ")
    .replace(MARKDOWN_LINK, "$1");

  const seen = new Set();
  const lines = [];
  for (const raw of stripped.split("\n")) {
    const text = raw.replace(/\\/g, "").replace(/\s+/g, " ").trim();
    // Two characters or fewer is punctuation left behind by a stripped link,
    // not a sentence. A bare URL is what an unlinked asset path leaves.
    if (text.length < 3 || /^https?:\/\//.test(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(text);
  }
  return lines.join("\n");
}

export function buildFeedstockUserPrompt({
  brand_name = null,
  industry = null,
  scraped_pages = [],
  review_excerpts = [],
}) {
  const pagesBlock = (scraped_pages || [])
    .filter((p) => p && p.markdown)
    .slice(0, MAX_PAGES) // cap on volume
    .map((p) => ({ url: p.url || "(no url)", text: readablePageText(p.markdown).slice(0, PAGE_CHAR_CAP) }))
    // A page whose chrome was the only thing on it contributes nothing but a
    // heading, and a run of bare headings is what reads to the model as "this
    // site is empty". Measured on the TEXT, never the block: a long enough URL
    // clears any block-length floor on its own.
    .filter((p) => p.text.length > 20)
    .map((p) => `### ${p.url}\n${p.text}`)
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
      /**
       * ⚠️ `maxTokens` WAS HERE AND IT HAS BEEN DEAD SINCE THE AI SDK v6 UPGRADE,
       * which renamed it `maxOutputTokens`. The router never read it, so this
       * call has always been unbounded — removed rather than renamed, because
       * reviving a 2000 token ceiling over eight pain points, eight use cases, a
       * paragraph of story and five quotes is how a structured call starts
       * failing with `finishReason: "length"` and no object at all. That failure
       * looks exactly like the schema rejection this file just came back from.
       */
      temperature: 0.2,
    });
    // ⚠️ SHAPED, NOT RETURNED RAW. The length caps that used to live in the
    // schema live in _shape now, because there they truncate one field instead
    // of rejecting the whole object. See the note above the schema.
    return _shape(object);
  } catch (err) {
    console.warn("[deriveBrandFeedstock] failed:", err.message);
    return _emptyResult({ decline_reason: `LLM call failed: ${err.message}` });
  }
}

/**
 * The shape returned when this call never produced a reading at all.
 *
 * ⚠️ `derivation_failed` IS WHAT SEPARATES OUR FAILURE FROM THE SITE'S. A model
 * that read the pages and declined is evidence about the website; a provider
 * error, or a caller that handed us nothing, is evidence about us. Both end in
 * the same empty fields, and without this flag scrapeGapsFrom reports both as
 * "We couldn't pull these from your site" — telling an owner their site is thin
 * because our request 500'd. See scrapeGaps.js.
 */
function _emptyResult({ decline_reason }) {
  return {
    declined: true,
    derivation_failed: true,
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
export const __test__ = { SYSTEM_PROMPT, buildFeedstockUserPrompt, readablePageText, _emptyResult, _shape, PAGE_CHAR_CAP };
