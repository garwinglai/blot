/**
 * Turning the analyzer's written read into a line someone can scan.
 *
 * ⚠️ `headline` IS NOT A HEADLINE. It is the read's opening PARAGRAPH, lifted by
 * splitRead and capped at 420 characters, which is right where it is used — a
 * verdict line above the body on the Report tab, in prose, with markdown rendered.
 * Handed straight to a notification title and an email subject it produced this:
 *
 *   "Profitable and holding above break-even, but slipping and leaning hard on one
 *    ad. Your cost per purchase is **$24.58** against a $31.90 break-even, ROAS
 *    2.39x — money is being made. The problem is where it comes from: ..."
 *
 * as a single subject line, asterisks and all. A subject line has about fifty
 * characters before a phone truncates it, and nothing renders markdown there.
 *
 * So the first sentence becomes the headline and the rest becomes the body — which
 * is also what the read was already shaped like, since the model is asked to open
 * with the verdict and then explain it.
 */

/** Markdown a plain-text surface would show as literal punctuation. */
export function stripMarkdown(text) {
  return String(text || "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links keep their words, drop the target
    .replace(/(\*\*|__)(.*?)\1/g, "$2") // bold
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, "$1$2") // emphasis, not mid-word
    .replace(/`([^`]*)`/g, "$1") // code ticks
    .replace(/\s*\n\s*/g, " ") // a subject line is one line
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Long enough for a real verdict, short enough to survive a phone's subject line
// and a notification row. Past this we cut at a word rather than mid-number.
const HEADLINE_MAX = 100;

/**
 * Split a written read into a scannable headline and the rest.
 *
 * @param {string} text - the analyzer's `headline` (its opening paragraph)
 * @returns {{ headline: string, rest: string }} rest is "" when there was one sentence
 */
export function splitHeadline(text, { maxChars = HEADLINE_MAX } = {}) {
  const clean = stripMarkdown(text);
  if (!clean) return { headline: "", rest: "" };

  // End of the first sentence. The lookbehind requires whitespace after the stop, so
  // "$24.58" and "2.39x" can't be mistaken for one.
  const match = clean.match(/^(.*?[.!?])(\s+)(.*)$/s);
  let headline = match ? match[1].trim() : clean;
  let rest = match ? match[3].trim() : "";

  // A first sentence longer than the cap has to be cut, and WHERE decides whether the
  // result reads as a headline or as a sentence that ran out of room. A real read
  // opened "Profitable but drifting down, and one ad is the anchor: you're buying
  // purchases at $24.58 against a…" — the cap landing mid-phrase, when the writer had
  // already marked the end of the thought with a colon. So prefer the writer's own
  // clause break, and only fall back to a word cut when there isn't one.
  if (headline.length > maxChars) {
    const clause = clauseBreak(headline, maxChars);
    if (clause) {
      const tail = headline.slice(clause.resumeAt).trim();
      headline = headline.slice(0, clause.at).trim();
      // The tail was mid-sentence, so it starts lowercase. Lift it, or the body reads
      // as a fragment someone forgot to finish.
      rest = `${capitalize(tail)}${rest ? ` ${rest}` : ""}`.trim();
    } else {
      const cut = headline.lastIndexOf(" ", maxChars);
      const at = cut > maxChars / 2 ? cut : maxChars;
      rest = `${headline.slice(at).trim()}${rest ? ` ${rest}` : ""}`.trim();
      headline = `${headline.slice(0, at).trim()}…`;
    }
  }

  return { headline, rest };
}

/**
 * The last clause boundary the writer put in before the cap — a colon, semicolon or
 * dash. Ignored when it lands too early to carry a verdict, since "Profitable:" is
 * not a headline either.
 */
function clauseBreak(text, maxChars) {
  const window = text.slice(0, maxChars);
  const match = [...window.matchAll(/\s*[:;]\s|\s+[—–-]\s+/g)].pop();
  if (!match) return null;
  const at = match.index;
  if (at < maxChars * 0.35) return null;
  return { at, resumeAt: at + match[0].length };
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
