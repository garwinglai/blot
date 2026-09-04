/**
 * The one instruction that tells a copy model what language to write in.
 *
 * ⚠️ THERE WAS NO SUCH INSTRUCTION ANYWHERE. Every prompt in the creative phase
 * described tone, framework, voice and length, and none of them said which
 * LANGUAGE — so output was English by default and by luck: a German advertiser
 * whose scraped site was German got a coin-flip between German and English
 * headlines inside a single set of ads.
 *
 * Five separate prompt builders write reader-facing words (the copy prompt, the
 * per-field redraft, the cohort briefs that author on-image text, the carousel
 * card lines, and the replication instruction). They deliberately do not share a
 * prompt, so they share this string instead.
 *
 * Returns "" when the ads should be in English, which is every US advertiser and
 * anyone who has not answered the language question yet — so the prompts those
 * builders produce are byte-identical to before unless the owner opted in.
 */

import { copyLanguageFor } from "@/lib/ads/business/marketProfile";

/**
 * @param {object|null} market - ctx.market, from buildCreativePhaseContext
 * @returns {string} A prompt block, or "" for English.
 */
export function languageDirective(market) {
  const lang = copyLanguageFor(market);
  if (!lang) return "";

  return [
    `## Language — write in ${lang.name}`,
    `Every reader-facing string you produce must be written in ${lang.name} (${lang.code}): the headline, the primary text, the description, the call to action, and any words that appear inside the image.`,
    `Write it as a native ${lang.name} speaker would say it, not as a translation of an English line. Idiom, sentence rhythm and punctuation follow ${lang.name} convention.`,
    // The reasoning field is read by Blot and by us, never by the buyer, and the
    // rest of the prompt (frameworks, slot names, voice anchors) is in English.
    // Keeping the model's own thinking in English keeps that consistent.
    `Your strategy_reasoning and any other internal/explanatory field stay in English — only the words the customer reads are in ${lang.name}.`,
    `Names stay as they are: the brand, the product, and any proper noun are never translated.`,
  ].join("\n");
}

/**
 * The same instruction, compressed to one line, for prompts that are a tight
 * list of rules rather than a document with sections.
 */
export function languageLine(market) {
  const lang = copyLanguageFor(market);
  if (!lang) return "";
  return `- LANGUAGE: write every customer-facing word in ${lang.name} (${lang.code}), natively rather than translated. Brand and product names stay as they are. Internal reasoning fields stay in English.`;
}
