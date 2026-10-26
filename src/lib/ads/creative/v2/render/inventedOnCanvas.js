/**
 * A number on the finished ad that its own words never had. Pure.
 *
 * ⚠️ THE LAYOUT WRITER CAN ADD WHAT THE CONCEPT NEVER SAID. The concept's words (image line,
 * picture, copy) are held to the business's facts before the owner sees them (checkV2Concepts),
 * so they are the whole list of figures this ad may show. Smoke render 2026-09-30: an Allbirds
 * layout printed "$110" under a shoe that costs $98, a price nothing in the concept named.
 */
import { figuresIn, figureValue, COUNT } from "@/lib/ads/creative/figures";

/** The punctuation that reads as machine-written (checkAdCopy AI_PUNCTUATION). */
const MACHINE_PUNCTUATION = /[—;]/;

/**
 * ⚠️ PLAIN NUMBERS TOO, ON THE CANVAS. figuresIn knows money, percentages and multiples, the shapes
 * a claim takes in copy. A layout invents other shapes: test set 2026-10-01 drew "Est. reach 24k",
 * "7.1 kg CO2e" and "a free 15-min call". A decimal, a k/M count or a number with a time unit is a
 * figure here, and it stands when the same number appears in the ad's own words.
 */
// ⚠️ AND A COUNT OF THINGS (chat round 2 and the regenerate trial, 2026-10-02): "Blot reviewed your
// 3 live campaigns" twice, a count nothing gave it (COUNT, figures.js).
const PLAIN_NUMBER = new RegExp(`${/\b\d+\.\d+\b|\b\d+(?:\.\d+)?\s?[kKmM]\b|\b\d+\+?\s?-?\s?(?:min|mins|minute|minutes|hr|hrs|hour|hours|day|days|week|weeks|month|months)\b/.source}|${COUNT.source}`, "g");
const digits = (s) => (String(s).match(/\d+(?:\.\d+)?/) || [""])[0].replace(/\.0+$/, "");

/** @returns {string[]} faults worded for the layout writer */
export function inventedOnCanvas(shownText, allowedTexts) {
  if (!Array.isArray(allowedTexts)) return [];
  const allowed = new Set(figuresIn(...allowedTexts).map(figureValue));
  const allowedNumbers = new Set((allowedTexts.join(" ").match(/\d+(?:\.\d+)?/g) || []).map(digits));
  const plain = (String(shownText || "").match(PLAIN_NUMBER) || []).filter((n) => !allowedNumbers.has(digits(n)));
  const invented = [...new Set([...figuresIn(shownText).filter((f) => !allowed.has(figureValue(f))), ...plain])];
  return invented.length
    ? [`the ad shows ${invented.map((f) => `"${f}"`).join(", ")}, a number this ad was never given; take it out, since every figure it shows has to come from the words and picture above`]
    : [];
}

/**
 * An em dash or semicolon anywhere on the finished ad. Pure.
 *
 * ⚠️ THE COPY CHECK NEVER SEES WORDS THE LAYOUT WRITER ADDS. Harness build 2026-09-30: a chat
 * bubble the concept never wrote said "Sorry — your budget's too small", and nothing read it.
 * @returns {string[]} faults worded for the layout writer
 */
export function punctuationOnCanvas(shownText) {
  // A dash alone on its line is a drawn bullet or rule, not punctuation (round 9's comparison list).
  const lines = String(shownText || "").split(/\n+/).map((l) => l.trim()).filter((l) => MACHINE_PUNCTUATION.test(l) && /[A-Za-z0-9]/.test(l));
  return lines.length
    ? [`"${lines[0].slice(0, 80)}" uses an em dash or a semicolon, which reads as machine-written; use a comma or a full stop instead`]
    : [];
}

/**
 * Meta's own post frame drawn into the picture. Pure.
 *
 * ⚠️ THE IMAGE IS ONLY THE PICTURE INSIDE THE POST. Test set 2026-10-01: six layouts drew a page
 * header with "Sponsored", a caption and a like bar around the ad, which Meta already draws, so the
 * ad showed a post inside a post and cropped its own logo.
 */
export function postFrameOnCanvas(shownText) {
  return /\bSponsored\b|\bPaid partnership\b/i.test(String(shownText || ""))
    ? ["the ad draws Meta's own post frame (\"Sponsored\"); the image is only the picture inside the post, so leave the page name, caption and button to Meta"]
    : [];
}

/**
 * A placeholder, or a star rating the ad was never given. Pure.
 *
 * ⚠️ A GAP IS SHOWN AS A GAP. Test set 2026-10-01: told every number must come from the ad, a
 * layout drew an agency's fee as "$X / month", and another set five stars over a real quote that
 * carried no rating. Stars stand only when the ad's own words already speak of them.
 */
const PLACEHOLDER = /\$X\b|\bX{2,}\b|\bTBD\b|lorem ipsum|\[(?:[A-Z]|name|price|number|logo)\]|[•●]{3,}/i; // "[N]" left unfilled; "$ •••,•••", a price masked out (round 16)
export function placeholderOnCanvas(shownText, allowedTexts) {
  const shown = String(shownText || "");
  const out = [];
  const hit = shown.match(PLACEHOLDER);
  if (hit) out.push(`"${hit[0]}" is a placeholder; leave out what this ad was not given instead of standing in for it`);
  const rated = Array.isArray(allowedTexts) && /★|\bstars?\b/i.test(allowedTexts.join(" "));
  if (/★/.test(shown) && Array.isArray(allowedTexts) && !rated) out.push("the ad shows a star rating it was never given; take the stars out");
  return out;
}

/**
 * A price shown with a unit the ad was never given. Pure.
 *
 * ⚠️ THE NUMBER CAN BE TRUE AND THE PRICE FALSE. Test set round 9 (2026-10-01): a layout set
 * "Flat $1,800 / month" for a one-off shoot day. The figure check passed it, since $1,800 is real.
 * A price followed by a period (a month, a year, a week, a day, an hour) stands only when the ad's
 * own words pair that price with that period.
 */
const PER = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(?:\/\s*|per\s+|a\s+|an\s+|every\s+)(month|mo|year|yr|week|wk|day|hour|hr)\b/gi;
const UNIT = { mo: "month", yr: "year", wk: "week", hr: "hour" };
const pricePeriods = (text) => new Set([...String(text || "").matchAll(PER)].map((m) => `${m[1].replace(/,/g, "")}|${UNIT[m[2].toLowerCase()] || m[2].toLowerCase()}`));
export function priceUnitOnCanvas(shownText, allowedTexts) {
  if (!Array.isArray(allowedTexts)) return [];
  const allowed = pricePeriods(allowedTexts.join("\n"));
  const wrong = [...pricePeriods(shownText)].filter((p) => !allowed.has(p));
  return wrong.length
    ? [`the ad shows $${wrong[0].split("|")[0]} per ${wrong[0].split("|")[1]}, a period this price was never given; show the price the way the ad's own words state it`]
    : [];
}

/**
 * Words set as a customer quote that no customer said, or a quote credited to someone. Pure.
 *
 * ⚠️ THE COPY'S QUOTE CHECK NEVER SEES THE PICTURE. Test set round 10 (2026-10-01): the copy quoted
 * a review exactly, while the image set a rewording under a large quote mark, and another credited a
 * paraphrase to "a founder on Blot". A run in quote marks, or the lines after a quote mark standing
 * alone, must sit word for word inside a real quote (shortened with "..." at most).
 * Null quotes means the caller had no list, so nothing is checked.
 */
const flat = (t) => String(t || "").toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9$%'.]+/g, " ").replace(/\s+/g, " ").trim();
// A role or a credential the record never gave ("a founder on Blot", "Verified Blot customer"). A
// plain "a real customer" says only what is true of every quote on file, so it stands (round 12).
const CREDIT = /^[—–-]?\s*(?:(?:a|one)\s+(?:happy\s+|real\s+)?(?:founder|client|homeowner|user|owner|buyer|shopper)\b|verified\b)/i;
export function quoteOnCanvas(shownText, quotes) {
  if (!Array.isArray(quotes)) return [];
  const record = flat(quotes.join(" \n "));
  const lines = String(shownText || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const quoted = [...String(shownText || "").matchAll(/["“]([^"”\n]{12,})["”]/g)].map((m) => m[1]);
  lines.forEach((l, i) => { if (/^["“❝]$/.test(l) && lines[i + 1]) quoted.push(lines[i + 1]); });
  const bad = quoted.find((q) => q.split(/\.\.\.|…/).map(flat).filter((p) => p.split(" ").length >= 4).some((p) => !record.includes(p.replace(/[.]+$/, ""))));
  const out = [];
  if (bad) out.push(`"${bad.slice(0, 50)}" is set as a quote, but no customer said it word for word; set a real quote exactly, or drop the quote marks`);
  const credit = lines.find((l) => (CREDIT.test(l) || /\bverified\b/i.test(l)) && l.length < 60);
  if (credit) out.push(`"${credit}" credits a quote to someone; a quote is credited to no one`);
  return out;
}

/**
 * Words the layout set that the idea never asked for, past a handful. Pure.
 *
 * ⚠️ COUNTED, BECAUSE "AT MOST ONE SMALL LINE" WAS NOT KEPT (dogfood 2026-10-02): an owner asked
 * for a title, a chat bubble and an ad, and got those plus a paragraph, three labels, a caption
 * and a second bubble, about 65 words to read. A word not in the idea's own (its line, its picture,
 * the brand name) is the layout's; a few are the chrome a screen needs, more is noise.
 * Null idea means the caller gave none, so nothing is counted.
 */
export const ADDED_WORDS_MAX = 14;
export function addedWordsOnCanvas(shownText, idea) {
  if (typeof idea !== "string") return [];
  const own = new Set(flat(idea).replace(/\./g, " ").split(" ").filter(Boolean));
  const lines = String(shownText || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const added = lines.map((l) => ({ l, extra: flat(l).replace(/\./g, " ").split(" ").filter((w) => w && !own.has(w)) })).filter((x) => x.extra.length);
  const n = added.reduce((sum, x) => sum + x.extra.length, 0);
  if (n <= ADDED_WORDS_MAX) return [];
  const worst = [...added].sort((a, b) => b.extra.length - a.extra.length).slice(0, 3).map((x) => `"${x.l.slice(0, 40)}"`);
  return [`${n} words on the ad are the layout's own, not the idea's (${worst.join(", ")}); every word gets read, so keep the idea's words, the logo and at most one short line`];
}

/**
 * The ad's own words missing from the canvas. Live test 2026-10-02: an idea offered with "Too small
 * for every agency." on the image was drawn as a quote card with no line at all, because its picture
 * described another quote and the layout drew the picture. A pick is drawn as offered, so words the
 * owner was shown go back to the layout when they are not on it. Order and line breaks are free. Pure.
 */
// ⚠️ A SPEAKER OR STEP LABEL IS THE IDEA'S STRUCTURE, NOT WORDS TO SET (dogfood 2026-10-26): "You:",
// "Blot:", "Then:" opening a line of a chat idea were demanded word for word, and "Then:" was printed
// on the ad. The layout shows who speaks with the chat itself. A label opens the words or follows a
// sentence end, a quote mark or a slash, and is at most three words.
const LABEL = /(^|[\n.!?"“”'/|]\s*)[A-Za-z][A-Za-z']*(?: [A-Za-z][A-Za-z']*){0,2}:(?=\s)/g;
// A quote mark on a word ('Your) is not part of it: the check read "'your" and never found it.
const tokens = (t) => flat(t).replace(/\./g, " ").split(" ").map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean);
export function missingWordsOnCanvas(shownText, words) {
  const want = tokens(String(words || "").replace(LABEL, "$1"));
  if (!want.length) return [];
  const shown = new Set(tokens(shownText));
  const missing = want.filter((w) => !shown.has(w));
  return missing.length ? [`The ad's own words, "${String(words).trim()}", are not on it (missing: ${missing.slice(0, 6).join(", ")}). Set them exactly as written; they are the line the owner picked`] : [];
}

/**
 * The brand's name set as text three times or more (live test 2026-10-02: "Blot" in a pill, the
 * headline, a line under it and a chat header, besides the logo). The logo is an image, so it is
 * not counted. Twice can be right (a headline and a depicted app's header). Pure.
 */
export function brandRepeatedOnCanvas(shownText, brandName) {
  const name = flat(brandName);
  if (!name) return [];
  const times = (` ${flat(shownText).replace(/\./g, " ")} `.split(` ${name} `).length - 1);
  return times >= 3 ? [`The brand's name is set ${times} times on the ad, besides the logo. Say it at most once in the words; the logo already says who this is`] : [];
}

/**
 * The logo placed more than once (2026-10-03: once as the sign-off and once squeezed into a chat
 * avatar, where the wide wordmark spilled out of the circle onto the name). The overlap check
 * measures one logo, so a second one is never looked at. Read off the layout's HTML. Pure.
 */
export function logoPlacedTwice(html) {
  const times = (String(html || "").match(/LOGO_URL/g) || []).length;
  return times > 1 ? [`The logo is placed ${times} times. Place it once, as the sign-off; a depicted app's avatar is a plain circle in the brand's color`] : [];
}
