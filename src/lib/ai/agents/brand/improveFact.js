/**
 * "Improve with AI" for one Business Context fact: rewrite it into better MATERIAL for the ad step.
 *
 * The rules come from how the ad step reads facts, not from taste:
 *  - The concept brief gets facts as "material to build from, never lines to quote"
 *    (renderClientBlock), and builds an ad on one fact at most. A fact that names a concrete
 *    thing gives it an idea. A fact that only praises gives it nothing, and gets copied as slop.
 *  - ⚠️ A NUMBER IN A FACT IS A NUMBER ADS MAY STATE. checkAdCopy.inventedFigures allows any figure
 *    found in the facts, and inventedRate matches count and period. So the rewrite keeps every
 *    figure exactly and never adds one. An invented "500+ customers" here would ship in an ad.
 *  - ⚠️ QUOTES ARE VERBATIM. checkAdCopy.misquoted lets an ad quote a review only word for word,
 *    shortened with "...". customer_words and brand_words may be trimmed to their strongest exact
 *    span, never reworded.
 *  - Em dashes and semicolons are refused in ads (machinePunctuation), so none here.
 *
 * When the line is already good, or cannot get better without a detail only the owner knows, it
 * comes back near unchanged with a `note` saying what to add.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const QUOTE_KINDS = new Set(["customer_words", "brand_words"]);

const KIND_GOAL = {
  how_it_works: "What it is, what it is made of or how it works, and what the buyer actually gets. Name the thing: the material, the step, the result, the timeframe.",
  proof: "Something the business can back up: a figure, rating, guarantee or credential. Say what the figure measures. Keep the figure exactly as written.",
  alternative: "What the buyer would otherwise use (a named kind of competitor, an agency, doing it themselves) and the concrete way this business differs.",
  detail: "One concrete, specific fact: sizes, shipping, hours, area served, terms, what is included.",
  customer_words: "A customer's own words. Keep them exact.",
  brand_words: "The business's own line, in its own voice. Keep it exact.",
};

const schema = z.object({
  text: z.string().describe("The improved fact"),
  note: z.string().describe("One short sentence telling the owner what detail would make it stronger, or empty"),
});

export async function improveFact({ kind, text, business, meter }) {
  const quote = QUOTE_KINDS.has(kind);
  const about = [business?.business_name, business?.industry].filter(Boolean).join(", ");
  const rules = quote
    ? `This is a quote and must stay word for word. You may only cut it down to its most vivid, specific exact span, using "..." where you cut from the middle. Cut generic praise and filler at the start or end ("honestly", "amazing", "would recommend", "love it") so the specific part (what happened, when, what changed) is what remains. Never change, add or reorder a word, and do not change capitals or punctuation inside the span you keep. If it is already tight, return it unchanged.`
    : `Rewrite it as one plain fact in one sentence, under 200 characters, as you would tell a colleague.
- A fact names a thing. A claim only praises it. Keep the concrete parts and drop the praise, the slogans and the filler ("high quality", "seamlessly", "best in class", "unlock", "transform", "elevate", "game-changer").
- Keep every number, price, rating, count and time period EXACTLY as written. Never add a number, statistic, customer count, award or guarantee that is not in the original. If you are unsure whether something is true, leave it out.
- Keep it about this business only. Do not turn it into ad copy, a headline or a call to action. No "you", no exclamation marks.
- Do not start with the business name. Everything here is about this business already.
- No em dashes and no semicolons.`;

  const { object } = await generateObjectWithFallback("chat", {
    schema,
    maxOutputTokens: 400,
    meter,
    prompt: `You tidy one fact a business owner wrote about their business${about ? ` (${about})` : ""}. Blot's ad step builds ads from these facts, so the best fact is specific, true and plain.

Section: ${KIND_GOAL[kind]}

${rules}

If the fact cannot get better without a detail only the owner knows (which number, which material, which competitor), return it with only the cleanup you can safely do, and put one short hint in "note", like "Add how many reviews and the average rating." Write the hint in plain words with no dashes. Otherwise leave "note" empty.

The fact:
${text}`,
  }, "claude-sonnet");

  const raw = String(object?.text || "").trim();
  // The note is UI copy, which takes no dashes: a range reads "7am to 5pm".
  const note = String(object?.note || "").replace(/\s*[\u2013\u2014]\s*/g, " to ").trim() || null;
  if (!raw) return null;
  if (quote) return keepsQuote(text, raw) ? { text: raw, note } : { text, note: note || NO_SAFE_TRIM };
  const next = raw.replace(/\s*[—;]\s*/g, ", ").slice(0, 400);
  return addsNoFigures(text, next) ? { text: next, note } : { text, note: NO_NEW_FIGURES };
}

const NO_SAFE_TRIM = "This already reads well as a quote. Keep it as it is.";
const NO_NEW_FIGURES = "Blot kept your wording so no number changes. Add any figures yourself.";

const figures = (s) => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/,/g, ""));

/** ⚠️ Deterministic, not trusted to the prompt: every figure in the rewrite was in the original. */
export function addsNoFigures(original, next) {
  const had = new Set(figures(original));
  return figures(next).every((n) => had.has(n));
}

/** A trimmed quote is only exact spans of the original, joined by "...". */
export function keepsQuote(original, next) {
  const norm = (s) => s.replace(/[\u201C\u201D"]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const src = norm(original);
  const parts = norm(next).split(/\s*(?:\.\.\.|\u2026)\s*/).filter(Boolean);
  return parts.length > 0 && parts.every((p) => src.includes(p));
}
