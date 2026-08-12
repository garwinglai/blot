/**
 * What a synthetic presenter is allowed to SAY.
 *
 * ## The rule, and where it comes from
 *
 * The FTC's Rule on the Use of Consumer Reviews and Testimonials (16 CFR 465, in
 * force 21 Oct 2024) bans testimonials that misrepresent being from someone who
 * does not exist, or who did not actually use the product. The Commission has said
 * there is no AI defence, and has already sent warning letters under it.
 *   https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials
 *
 * An AI presenter is a person who does not exist and has never used anything. So:
 *
 *   A PRESENTER MAY PRESENT. A PRESENTER MAY NOT TESTIFY.
 *
 *   fine   "The Ellie Pad is machine washable — no more tossing disposables."
 *   fine   "Three sizes, and it goes straight in the wash."
 *   NOT    "I've had mine six months and my dog loves it."
 *   NOT    "This changed my life."
 *   NOT    "We tried everything before we found this."
 *
 * A real customer saying any of the second group is fine. This module is only about
 * words put in the mouth of a person we generated.
 *
 * ## Why a matcher and not a model call
 *
 * ⚠️ Because it has to run on the way to the render, every time, cheaply, and
 * because the thing being checked is the LITERAL TEXT that will be spoken aloud.
 * Asking a model "is this a testimonial?" reintroduces the failure this exists to
 * prevent: a judgment that can be talked out of. First-person experience of the
 * product is a surface property of the sentence, so it is read off the sentence.
 *
 * ## Why it does not hard-block
 *
 * Blot never hard-rejects the owner's intent (see feedback: no hard blocks). The
 * finding comes back as a REASON, and the caller's job is to rewrite the line into
 * spokesperson voice and show it again — which is a better ad anyway, because a
 * claim from a demonstrator is checkable and a claim from a fake customer is not.
 */

/**
 * First-person claims of OWNING or USING the thing. The subject has to be the
 * speaker and the experience has to be theirs, which is why these are phrases
 * rather than a bare "I" — a presenter saying "I'll show you how it works" is
 * presenting, not testifying.
 */
const TESTIMONY_PATTERNS = [
  // Possession: "my pad", "I got mine", "mine arrived"
  { re: /\b(?:i|we)\s+(?:got|bought|ordered|received|own|have|use|used|tried|switched to|picked up|grabbed)\b/i, why: "says the speaker bought or used it" },
  { re: /\bmine\b/i, why: "refers to the speaker's own unit" },
  { re: /\bmy\s+(?:order|package|delivery|subscription|results?)\b/i, why: "describes the speaker's own purchase" },
  // Duration of personal use: "for six months now", "been using it"
  { re: /\b(?:i|we)(?:'ve| have)\s+been\s+\w+ing\b/i, why: "claims a stretch of personal use" },
  { re: /\b(?:after|for)\s+\w+\s+(?:weeks?|months?|years?)\s+(?:of\s+)?(?:using|with)\b/i, why: "claims a stretch of personal use" },
  // Personal outcome / recommendation as a user
  { re: /\bchanged my\b/i, why: "claims a personal outcome" },
  { re: /\b(?:i|we)\s+(?:love|swear by|can't live without|recommend|highly recommend)\b/i, why: "gives a personal endorsement" },
  { re: /\bworks? for me\b/i, why: "claims a personal result" },
  { re: /\bmy\s+(?:dog|cat|kid|kids|puppy|pet|home|house|apartment|skin|hair)\b.*\b(?:love|loves|adore|adores)\b/i, why: "claims a personal result" },
  // Explicit customer identity
  { re: /\b(?:as a|i'm a|i am a)\s+(?:customer|subscriber|long-?time\s+\w+)\b/i, why: "claims to be a customer" },
  { re: /\b(?:honest|my)\s+review\b/i, why: "frames the line as a review" },
];

/**
 * Read a presenter script for first-person product experience.
 *
 * @param {string} script — the words that will be spoken aloud
 * @returns {{ok: true} | {ok: false, reasons: string[], matched: string[]}}
 */
export function checkPresenterScript(script) {
  const text = typeof script === "string" ? script : "";
  if (!text.trim()) return { ok: true };

  const reasons = [];
  const matched = [];
  for (const { re, why } of TESTIMONY_PATTERNS) {
    const hit = text.match(re);
    if (!hit) continue;
    matched.push(hit[0]);
    if (!reasons.includes(why)) reasons.push(why);
  }
  if (reasons.length === 0) return { ok: true };
  return { ok: false, reasons, matched };
}

/**
 * The sentence Blot reads back when a script has to be rewritten. Explains the
 * WHY, because "you can't say that" without a reason reads as an arbitrary block —
 * and the owner is the one who has to agree to the rewrite.
 */
export function presenterScriptGuidance({ reasons = [], matched = [] } = {}) {
  const quoted = matched.slice(0, 3).map((m) => `"${m}"`).join(", ");
  return (
    `This script has the presenter speaking as a customer (${reasons.join("; ")}`
    + `${quoted ? `: ${quoted}` : ""}). The presenter is generated, so they have never `
    + "used the product, and a testimonial from someone who does not exist is what the "
    + "FTC's reviews and testimonials rule prohibits. Rewrite the same point in "
    + "spokesperson voice — what the product does, not what it did for them — and show "
    + "the owner the new line. A real customer can say any of this; a generated one cannot."
  );
}
