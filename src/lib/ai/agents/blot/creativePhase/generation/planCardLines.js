/**
 * planCardLines — ONE LLM call that writes the line for EVERY card in a carousel,
 * with the whole swipe in view.
 *
 * ⚠️ WHY ONE CALL AND NOT N. The cards generate concurrently, so no card can see
 * what its siblings wrote, and every one of them is handed the same angle, the
 * same product and the same brand. Given that, they converge — which is not a
 * model failure so much as the inevitable answer to the same question asked four
 * times. Dogfooded 2026-08-18 on a four-card Blot carousel:
 *
 *   card 1: "Still building Meta ads by hand?"
 *   card 2: "Why are your Meta ads bleeding cash?"
 *   card 3: "Still building Meta ads by hand?"
 *   card 4: "Still building Meta ads by hand?"
 *
 * Four genuinely different pictures — a campaign card, a desk of sticky notes, a
 * software panel, a flat violet close — and the reader is told the same thing
 * three times. The headline is the part people actually read, so a carousel that
 * repeats it has not done its job however well the images argue.
 *
 * Giving each card its own BEAT was necessary and is not sufficient: a beat says
 * what this card must establish, and two cards can both establish their own beat
 * while opening with the same sentence. Distinctness across a set is a
 * CROSS-CARD constraint, and a constraint between N things cannot be enforced by
 * N independent calls that cannot see each other.
 *
 * This is exactly the argument planCohortBriefs already makes for ads in a set
 * ("two ads on the same angle must not open with the same line"), one level down.
 * Same shape, same reason, same failure mode when it is missing.
 *
 * ⚠️ NOT SCENES. angleDirection.js records what happened when one call wrote the
 * scene for every ad at once: it anchored, and the set came back as one flat shot
 * N times. Pictures stay per-card and structural. This writes TEXT only, which is
 * where a cross-item constraint actually lives.
 *
 * Returns an array of { headline, on_image } indexed by card, or null on any
 * failure — a null just means each card writes its own line, i.e. today.
 */

import { z } from "zod";
import { languageLine } from "./languageDirective";
import { generateObjectWithFallback } from "@/lib/ai";

const TIMEOUT_MS = 30000;

// Lengths, enforced by TRIMMING rather than by a schema max — see the headline
// field. A card's line has to read in a feed at a glance; the words on the
// picture are shorter still, because type competes with the shot.
const HEADLINE_CHARS = 80;
const ON_IMAGE_CHARS = 48;

/**
 * Why the last call failed, for the caller's event log.
 *
 * Module-level rather than returned, because the contract is "an array or null"
 * and every caller already treats null as "carry on without me". The reason is
 * diagnostic only and is never load-bearing.
 */
let lastFailure = null;
export function lastCardLinesFailure() {
  return lastFailure;
}

export const cardLinesSchema = z.object({
  swipe_reasoning: z
    .string()
    .optional()
    .describe(
      "How the swipe builds: what each card adds that the one before it did not. Name the "
      + "progression, not the product.",
    ),
  cards: z
    .array(
      z.object({
        // ⚠️ OPTIONAL, AND READ BY NOTHING. It was required, and requiring a field
        // no code reads is pure failure surface: the whole object fails schema
        // validation, the pass returns nothing, and every card falls back to
        // writing its own line — the converged set this exists to prevent. Kept
        // only because asking the model to state which card it is answering for
        // seems to help it keep them straight. Placement is by ARRAY POSITION
        // (see mapCardLines); this value is never used to index anything.
        card_index: z.number().int().min(0).optional(),
        // ⚠️ NO HARD CAP. artDirectAd already records this lesson and I ignored it:
        // "a tight cap here does not produce a shorter prompt, it fails the WHOLE
        // object". Reproduced 2026-08-18 — Lolliday failed schema validation on
        // all three attempts while NomoHaus and Blot passed, so the carousel that
        // most needed distinct lines was the one guaranteed not to get them.
        // Length is steered by the description and ENFORCED BY TRIMMING in
        // mapCardLines, where running long costs a few words instead of the set.
        headline: z
          .string()
          .describe(
            "This card's line, 3-9 words. It must do THIS CARD'S JOB and say something no other "
            + "card says. Never a rewording of another card's line: if two cards could swap "
            + "headlines and still make sense, one of them is wasted.",
          ),
        on_image: z
          .string()
          .optional()
          .describe(
            "The words to render ON this card's picture, when they differ from the headline. "
            + "Usually shorter — a few words. Omit to put the headline itself on the image.",
          ),
      }),
    )
    .min(1),
});

/**
 * @param {Object} args
 * @param {Object} args.angle — { label, hook, buyer_reason }
 * @param {Array<{name: string, argument: string}>} args.beats — ordered card beats
 * @param {Object} [args.creativeCtx] — shared brand/business context
 * @param {Object} [args.product] — { title, description }
 * @returns {Promise<Array<{headline: string, on_image: string|null}>|null>}
 */
export async function planCardLines({ angle, beats, creativeCtx = null, product = null }) {
  lastFailure = null;
  if (!Array.isArray(beats) || beats.length === 0) {
    lastFailure = "no_beats";
    return null;
  }

  const business = creativeCtx?.business || null;
  const facts = [
    business?.name ? `Business: ${business.name}` : null,
    business?.industry ? `Industry: ${business.industry}` : null,
    business?.description ? `What it does: ${business.description}` : null,
    product?.title ? `Product: ${product.title}` : null,
    product?.description ? `Product detail: ${product.description}` : null,
    angle?.label ? `This ad's angle: ${angle.label}` : null,
    angle?.hook ? `The approved hook: ${angle.hook}` : null,
    angle?.buyer_reason ? `Why this buyer buys: ${angle.buyer_reason}` : null,
  ].filter(Boolean).join("\n");

  const cardList = beats
    .map((b, i) => `Card ${i + 1} — ${b.name}: ${b.argument}`)
    .join("\n");

  const prompt = [
    "You are writing the lines for ONE Meta carousel ad. A carousel is read as a single object:",
    "the reader swipes through it in a few seconds, and every card has to give them something new.",
    "",
    facts,
    "",
    "THE CARDS, in swipe order. Each one has a different job:",
    cardList,
    "",
    "Write one line per card, in order.",
    "",
    "The rules that matter:",
    "- Card 1 carries the approved hook, or a close variant of it. It is the only card that may.",
    "- Every other card says something the reader does NOT already know from the cards before it.",
    "- No two cards may make the same point in different words. That is the single failure to avoid:",
    "  a set of four paraphrases teaches the reader nothing and wastes three cards.",
    "- The last card asks for the action.",
    "- Plain language. No hype, no invented numbers, no statistic this business has not given you.",
    "- No em dashes and no semicolons.",
    // These lines are rendered onto the cards, so language belongs in the rules.
    languageLine(creativeCtx?.market) || null,
  ].filter(Boolean).join("\n");

  // ⚠️ ONE RETRY, because failing here is INVISIBLE. A failed pass returns
  // nothing and every card quietly writes its own line — which is precisely the
  // converged set this exists to prevent, so a transient blip silently undoes the
  // fix and the ad still looks finished. Probed 2026-08-18: three calls in quick
  // succession, two came back empty on rate limiting and the third returned four
  // clean distinct lines. Same reasoning as the art director's retry.
  const askOnce = async () => {
    const call = generateObjectWithFallback("chat", {
      schema: cardLinesSchema,
      prompt,
      temperature: 0.8,
    });
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("card_lines_timeout")), TIMEOUT_MS),
    );
    return Promise.race([call, timeout]);
  };

  try {
    // ⚠️ BACKOFF, NOT JUST A RETRY. An immediate second attempt is the wrong shape
    // for the error this actually hits: dogfooded 2026-08-18 running two carousel
    // builds at once, Lolliday came back "Provider returned error |
    // AI_APICallError" while NomoHaus succeeded, and a retry fired into the same
    // rate limit microseconds later. Two attempts, spaced, because failing here is
    // invisible — every card falls back to writing its own line and the set
    // converges exactly as it did before any of this existed.
    let object;
    for (let attempt = 0; ; attempt++) {
      try {
        ({ object } = await askOnce());
        break;
      } catch (err) {
        if (attempt >= 2) throw err;
        const wait = 1200 * (attempt + 1);
        console.warn(`[planCardLines] ${err?.message || "call failed"} — retrying in ${wait}ms`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }

    return mapCardLines(object?.cards, beats.length);
  } catch (err) {
    // The reason travels with the failure. "It returned nothing" is not a
    // diagnosis, and this pass failing is invisible in the output — every card
    // just writes its own line, which is what it did before this existed.
    lastFailure = [err?.message, err?.cause?.message, err?.name]
      .filter(Boolean).join(" | ") || "unknown";
    console.warn("[planCardLines] failed, cards will write their own:", lastFailure);
    return null;
  }
}

/**
 * Place the model's answers onto the cards.
 *
 * ⚠️ ARRAY POSITION IS THE TRUTH, `card_index` IS NOT — and getting this
 * backwards silently undid the entire pass. The prompt lists the cards as
 * "Card 1 … Card 4", because that is how a person reads a carousel, so the model
 * answers with card_index 1-4. Indexing a 0-based array by that put card 1's line
 * in slot 1, pushed card 4's past the end, and left slot 0 null — so every card
 * fell back to writing its own headline and the set converged exactly as before.
 *
 * Dogfooded 2026-08-18: the pass returned four good, distinct lines and the ad
 * still shipped with three copies of one. A silent off-by-one is worse than a
 * failure, because a failure would at least have been logged.
 *
 * The cards are asked for in order and come back in order, so position is both
 * simpler and more robust than a number the model has to keep straight. A short
 * answer leaves the tail null, which degrades to per-card copy for those cards
 * rather than failing the whole carousel.
 */
export function mapCardLines(cards, count) {
  const list = Array.isArray(cards) ? cards : [];
  const byIndex = new Array(count).fill(null);
  list.slice(0, count).forEach((c, i) => {
    const line = clamp(c?.headline, HEADLINE_CHARS);
    if (!line) return;
    byIndex[i] = {
      headline: line,
      on_image: clamp(c?.on_image, ON_IMAGE_CHARS) || clamp(line, ON_IMAGE_CHARS),
    };
  });
  return byIndex;
}

/**
 * Where a long line is cut.
 *
 * ⚠️ A CUT SENTENCE READS WORSE THAN A SHORT ONE. Trimming at a word boundary is
 * not enough on its own: live 2026-08-18 a Lolliday card came back "Lolliday
 * handles florals, balloons, cake, and invitations under one roof in" — the cut
 * landed after a preposition and the line just stops. So trailing function words
 * go too, and the line ends somewhere a person would actually stop.
 */
const DANGLING = new Set([
  "a", "an", "the", "and", "or", "but", "so", "for", "of", "to", "in", "on", "at",
  "by", "with", "from", "into", "under", "over", "your", "our", "their", "its",
  "that", "this", "is", "are", "was", "were", "be", "as", "than", "then",
]);

function clamp(text, max) {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t || t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  const words = (space > max * 0.5 ? cut.slice(0, space) : cut).split(/\s+/);
  while (words.length > 1 && DANGLING.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, ""))) {
    words.pop();
  }
  return words.join(" ").replace(/[,;:\-\s]+$/, "");
}

/**
 * Did the set come back with two cards saying the same thing anyway?
 *
 * ⚠️ THE CHECK EXISTS BECAUSE THE INSTRUCTION IS NOT A GUARANTEE. Asking one call
 * for distinct lines is far better odds than asking four calls independently, but
 * it is still a request. This is what turns it into something observable — the
 * caller logs it, so a regression shows up in the event log rather than in an ad
 * nobody looked at.
 *
 * Compares on distinctive words, not exact strings: "Still building Meta ads by
 * hand?" and "Still building your Meta ads by hand" are the same line.
 */
export function repeatedLines(lines) {
  const norm = (s) => String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["the", "your", "you", "and", "for", "with", "that", "this"].includes(w))
    .sort()
    .join(" ");
  // ⚠️ A SUBSET IS A REPEAT. Exact keys missed the real sets: "Agency results.
  // No agency bill." next to "Agency results. No agency." differ by one word and
  // say one thing. If every distinctive word of one line already appears in
  // another, the shorter one adds nothing and the card is wasted.
  const keys = (lines || []).map((l) => norm(l?.headline ?? l));
  const dupes = [];
  for (let i = 0; i < keys.length; i++) {
    if (!keys[i]) continue;
    for (let j = 0; j < i; j++) {
      if (!keys[j]) continue;
      const a = new Set(keys[j].split(" "));
      const b = new Set(keys[i].split(" "));
      const [small, big] = a.size <= b.size ? [a, b] : [b, a];
      if ([...small].every((w) => big.has(w))) {
        dupes.push([j, i]);
        break;
      }
    }
  }
  return dupes;
}
