/**
 * Words that name what lettering IS rather than what it LOOKS LIKE, and which an
 * image model letters into the frame as themselves.
 *
 * ## ⚠️ A SHIPPED AD READ "Ellegible headline with a coffee butrmu tare."
 *
 * The art director brief asked, of type that is texture rather than content, for
 * "the scene says it reads as illegible, and it stays that way." The scene written
 * for ad 1 on 2026-09-10 duly contained "a short illegible headline above it", and
 * the image model drew the word. In an ad for an ads product.
 *
 * This is the same failure the art-director file already documents four times over:
 * asking for a "Progress bar" drew the words "Progress bar", asking for a "Campaign
 * name" drew the form label. An image model cannot tell a word describing an area
 * from a word to letter into it, so the brief now describes the mark instead of
 * naming the state — and this is the net under that, in the detect → re-direct once
 * → deterministic fix shape the mark and figure chains already use.
 *
 * ⚠️ QUOTED SPANS ARE SKIPPED. The scene quotes every string it wants rendered, so
 * a brand genuinely selling proofreading software may legitimately ask for the word
 * "illegible" ON the frame. Inside quotes it is content and stays; outside quotes it
 * is a description of a state and gets drawn by accident.
 */

const TEXT_STATE_WORDS = [
  "illegible", "unreadable", "indecipherable", "unintelligible",
  "placeholder", "lorem ipsum", "dummy text", "greeked", "gibberish",
];

const TEXT_STATE_RE = new RegExp(`\\b(${TEXT_STATE_WORDS.join("|")})\\b`, "gi");

/** Straight and curly double quotes both delimit a string the scene wants rendered. */
const QUOTE_CHARS = new Set(['"', "“", "”"]);

/**
 * Character ranges inside quotes, so the scanner can ignore them.
 * An unclosed final quote is treated as running to the end of the string, which
 * fails safe: content is left alone rather than rewritten.
 */
function quotedRanges(text) {
  const ranges = [];
  let open = null;
  for (let i = 0; i < text.length; i += 1) {
    if (!QUOTE_CHARS.has(text[i])) continue;
    if (open === null) open = i;
    else { ranges.push([open, i]); open = null; }
  }
  if (open !== null) ranges.push([open, text.length]);
  return ranges;
}

const inAnyRange = (ranges, i) => ranges.some(([a, b]) => i >= a && i <= b);

/** True when the scene names a text state outside of a quoted string. */
export function namesTextState(scene) {
  const text = typeof scene === "string" ? scene : "";
  if (!text) return false;
  const ranges = quotedRanges(text);
  TEXT_STATE_RE.lastIndex = 0;
  let m = TEXT_STATE_RE.exec(text);
  while (m) {
    if (!inAnyRange(ranges, m.index)) return true;
    m = TEXT_STATE_RE.exec(text);
  }
  return false;
}

/**
 * The clause appended once the offending words are gone. Positive and concrete,
 * because a prohibition is the thing that got drawn in the first place.
 */
export const TEXT_STATE_CORRECTION =
  " Any line of type not meant to be read is drawn as an even grey rule the width of "
  + "that line, with no letterforms in it.";

/**
 * Remove the state words and say what to draw instead.
 *
 * ⚠️ IT DELETES AN ADJECTIVE RATHER THAN REWRITING A PHRASE. "a short illegible
 * headline above it" becomes "a short headline above it", which is still a valid
 * noun phrase. Substituting a descriptive phrase in place would need real grammar
 * and would break on the cases it did not anticipate. Deleting a modifier cannot.
 */
export function stripTextState(scene) {
  const text = typeof scene === "string" ? scene : "";
  if (!text || !namesTextState(text)) return text;

  const ranges = quotedRanges(text);
  let out = "";
  let last = 0;
  TEXT_STATE_RE.lastIndex = 0;
  let m = TEXT_STATE_RE.exec(text);
  while (m) {
    if (!inAnyRange(ranges, m.index)) {
      out += text.slice(last, m.index);
      last = m.index + m[0].length;
    }
    m = TEXT_STATE_RE.exec(text);
  }
  out += text.slice(last);

  /**
   * Deleting a word mid-sentence leaves debris, and the order here matters. A word
   * removed from the middle of a list ("blurred, illegible, stacked") leaves a
   * stranded comma with a space either side, so the space is closed up first and the
   * doubled comma collapsed second. Reversing the two leaves "blurred,, stacked".
   */
  const cleaned = out
    .replace(/\s+([,.;])/g, "$1")   // "blurred, , stacked" -> "blurred,, stacked"
    .replace(/([,;])[\s,;]*\1/g, "$1") // "blurred,, stacked" -> "blurred, stacked"
    .replace(/\s{2,}/g, " ")
    .trim();
  return `${cleaned}${TEXT_STATE_CORRECTION}`;
}
