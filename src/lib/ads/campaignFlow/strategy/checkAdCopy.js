/**
 * The checks on words that will run, as sentences Blot can act on. Pure.
 *
 * Two entry points, because the words are written in two places now: the hook when the
 * concepts are put up (`checkHooks`), and the rest of the copy when the strategy is
 * written at the build (`checkAdCopy`). Each is about something the owner cannot see or
 * would not think to check: a cut-off line, an ad that never says what it sells, a number
 * nothing about the business says, a word they banned. None of them judges whether the
 * copy is good; that is Blot's call and the owner's.
 *
 * These moved here from the old ads step (propose_ad_angles), each with the live failure
 * that earned it, summarised on the function.
 */
import { adLabel } from "@/lib/ads/creative/adNumbering";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { figuresIn, figureValue, countsIn, measuresIn, MEASURE } from "@/lib/ads/creative/figures";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { borrowedProof } from "@/lib/ads/creative/v2/borrowedProof";

const COPY_FIELDS = [["hook", "hook"], ["primary_text", "primary text"], ["headline", "headline"], ["description", "description"]];

/**
 * Every word a reader can see on a v2 ad, the words drawn inside its picture included. The image
 * model draws what the prompt quotes, so a number there reaches the feed as surely as one in the
 * headline (dogfood 2026-09-30: "Suggested $20/day shift" shipped inside a depicted screen).
 */
const VISIBLE_FIELDS = [...COPY_FIELDS, ["drawn", "words drawn in the picture"]];

/** Em dashes and semicolons read as machine-written, and the renderer must never rewrite copy, so they are refused here. */
const AI_PUNCTUATION = /[—;]/;

/**
 * The words quoted inside an image prompt, the ones the image model draws. Pure.
 *
 * ⚠️ ONLY THE QUOTED WORDS. The rest of the prompt describes the picture, and its dashes are never
 * drawn. But test set 2026-10-01: "'Day 12 — cabinets in'" was quoted, drawn exactly, and the canvas
 * check sent it back twice to a writer told to draw those words, so it shipped. An apostrophe
 * ("Meta's") is not a closing quote: a close must be followed by a space, punctuation or the end.
 */
export function quotedInPicture(picture) {
  const re = /(?:^|[\s:(,])['"“‘]([^"”’]*?)['"”’](?=[\s,.;:)!?]|$)/g;
  return [...String(picture || "").matchAll(re)].map((m) => m[1]).join("\n");
}

function machinePunctuation(items, name) {
  return items.flatMap((item, i) => {
    // The argument names the ad in the owner's editor, so it is copy too (live test 2026-10-05: "— it recommends").
    const fields = [...COPY_FIELDS, ["angle", "argument"], ["drawn", "words inside the picture"]]
      .filter(([k]) => AI_PUNCTUATION.test(String(item[k] || ""))).map(([, label]) => label);
    return fields.length
      ? [`${name(i)}'s ${fields.join(" and ")} uses an em dash or a semicolon. Ad copy reads as written by a machine with either one in it: use a full stop, a comma, or two sentences.`]
      : [];
  });
}

/** `voice.words_to_avoid` is the owner's instruction, not a fact. Whole words only, so "slower" survives a ban on "slow". */
function usesBannedWords(items, research, name, fields = COPY_FIELDS) {
  const banned = (research?.sections?.brand?.voice?.words_to_avoid || []).filter((w) => typeof w === "string" && w.trim().length > 2);
  if (!banned.length) return [];
  return items.flatMap((item, i) => {
    const copy = fields.map(([k]) => item[k]).filter(Boolean).join(" ");
    const hits = banned.filter((w) => new RegExp(`\\b${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(copy));
    return hits.length ? [`${name(i)} uses ${hits.map((w) => `"${w}"`).join(", ")}, which the owner listed under words to avoid. Say it another way.`] : [];
  });
}

/**
 * Copy written as a customer nobody quoted. Pure.
 *
 * ⚠️ THE BRIEF SAYS IT AND THE MODEL STILL DOES IT. Test set rounds 5, 6 and 8 (2026-10-01): an
 * Allbirds ad opened "By noon my old sneakers feel like an oven. These don't.", a testimonial no
 * customer gave, in the business's own ad. "I", "my" and "me" outside quotation marks are that voice;
 * the business's "we" and the reader's "you" are not, and a real quote sits inside its marks.
 */
const FIRST_PERSON = /\b(?:I|I'm|I've|I'd|I'll|[Mm]y|[Mm]e|[Mm]ine)\b/;
const outsideQuotes = (text) => String(text || "").replace(/["“][^"”]*["”]/g, " ");
function speaksAsCustomer(items, name) {
  return items.flatMap((item, i) => {
    // The copy only. The words on the image are often the buyer's own moment ("Build me a campaign"
    // typed into a drawn chat, round 13), which is a scene, not the ad speaking as a customer.
    const hit = ["primary_text", "headline", "description"].map((k) => outsideQuotes(item[k]).match(FIRST_PERSON)?.[0]).find(Boolean);
    return hit
      ? [`${name(i)} says "${hit}" as a customer would, outside any quote. The ad speaks as the business; a customer speaks only in their own words from [THE CLIENT], in quotation marks.`]
      : [];
  });
}

/**
 * A quotation that is not, word for word, something the business's record holds. Pure.
 *
 * ⚠️ A QUOTE IS EVIDENCE, SO IT IS CHECKED LIKE A NUMBER. Test set round 9 (2026-10-01): a Blot ad
 * stitched two halves of a real review into one line, added "on Blot" and dropped "slow at first",
 * then presented it as the customer's words. Each part of a quote (split at an ellipsis) must
 * appear in the facts or in what the owner typed. Short marks ("Sponsored", a scare quote) are left
 * alone, and a business with no facts on file is not checked, since there is nothing to hold it to.
 */
const words = (t) => String(t || "").toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9$%'.]+/g, " ").replace(/\s+/g, " ").trim();
function misquoted(items, research, typed, name) {
  const facts = research?.sections?.facts;
  if (!facts?.count) return [];
  const record = words([...Object.values(facts).filter(Array.isArray).flat(), typed].join(" \n "));
  return items.flatMap((item, i) => {
    const quotes = ["primary_text", "headline", "description"].flatMap((k) => [...String(item?.[k] || "").matchAll(/["“]([^"”]{12,})["”]/g)].map((m) => m[1]));
    const bad = quotes.find((q) => q.split(/\.\.\.|…/).map(words).filter((part) => part.split(" ").length >= 3).some((part) => !record.includes(part.replace(/[.]+$/, ""))));
    return bad
      ? [`${name(i)} quotes "${bad.slice(0, 70)}", which is not word for word what a customer said. Quote their exact words from [THE CLIENT], shortened only with "...", or say it without quotation marks.`]
      : [];
  });
}

/**
 * A count per period that nothing on file says ("6 vertical videos a day"). Pure.
 *
 * ⚠️ THE NUMBER IS TRUE AND THE RATE IS NOT. Test set round 11 (2026-10-01): Northgate delivers 6
 * videos per shoot, and a description said "6 vertical videos a day". The figure check passed it,
 * since 6 is real. A count tied to a day, week, month, year or hour stands only when the record
 * ties the same count to the same period. Prices are left to the canvas price check.
 */
const RATE = /(?<![$\d.,])(\d[\d,]*)\s+(?:[a-z-]+\s+){0,3}?(?:a|an|per|every|each)\s+(day|week|month|year|hour)\b/gi;
const rates = (text) => new Set([...String(text || "").matchAll(RATE)].map((m) => `${m[1].replace(/,/g, "")}|${m[2].toLowerCase()}`));
function inventedRate(items, research, { offer = null, typed = "" }, name, fields = COPY_FIELDS) {
  const s = research?.sections || {};
  const record = rates([JSON.stringify(s.facts ?? ""), JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), typeof offer === "string" ? offer : "", typed].join("\n"));
  return items.flatMap((item, i) => {
    const bad = [...rates(fields.map(([k]) => item?.[k] || "").join("\n"))].find((r) => !record.has(r));
    return bad
      ? [`${name(i)} says ${bad.split("|")[0]} per ${bad.split("|")[1]}, a rate nothing about this business gives. Say it the way [THE CLIENT] does, or leave the period out.`]
      : [];
  });
}

/**
 * A customer's words used in the copy without quotation marks. Pure.
 *
 * ⚠️ A REVIEW PASSED OFF AS THE AD'S OWN VOICE (round 11): "Our last contractor disappeared for two
 * weeks." opened a Harbor ad, a customer's sentence with the marks taken off. Five words in a row
 * from a customer quote, outside quotation marks, are that sentence.
 */
const bare = (t) => words(t).replace(/\./g, " ").replace(/\s+/g, " ").trim();
function unmarkedQuote(items, research, name) {
  const quotes = (research?.sections?.facts?.customer_words || []).map(bare);
  const shingles = new Set(quotes.flatMap((q) => { const w = q.split(" "); return w.slice(0, -4).map((_, i) => w.slice(i, i + 5).join(" ")); }));
  if (!shingles.size) return [];
  return items.flatMap((item, i) => {
    const w = bare(["primary_text", "headline", "description", "hook"].map((k) => outsideQuotes(item?.[k])).join(" ")).split(" ");
    const hit = w.slice(0, -4).some((_, j) => shingles.has(w.slice(j, j + 5).join(" ")));
    return hit
      ? [`${name(i)} uses a customer's words without quotation marks, so the ad speaks as that customer. Put their exact words in quotes, or say it as the business.`]
      : [];
  });
}

/**
 * A count of things the business never gave ("your 3 live campaigns"), in the words on the image or
 * drawn in the picture, which the image model then draws as a fact. So the idea is held to the facts
 * here. Pure.
 */
export function inventedCounts(items, research, typed, name) {
  const s = research?.sections || {};
  const theirs = new Set(`${JSON.stringify(s)} ${typed || ""}`.match(/\d+/g) || []);
  return items.flatMap((item, i) => {
    const counts = [...new Set(countsIn(item?.hook, item?.drawn))].filter((c) => !theirs.has(String(parseInt(c, 10))));
    return counts.length
      ? [`${name(i)} shows ${counts.map((c) => `"${c}"`).join(", ")}, a count nothing about this business gives. Show it without the number, or use one it has.`]
      : [];
  });
}

/**
 * A measurement the business never gave ("0.0 kg CO₂e", "4 oz. per shoe"), anywhere in the ad.
 * Kept only when its facts give the same number in the same unit (live test 2026-10-02). Pure.
 */
export function inventedMeasures(items, research, typed, name) {
  const theirs = new Set(measuresIn(JSON.stringify(research?.sections || {}), typed || ""));
  return items.flatMap((item, i) => {
    const said = [item?.hook, item?.drawn, item?.headline, item?.primary_text, item?.description].flatMap((t) => String(t || "").match(MEASURE) || []);
    const made = [...new Set(said)].filter((m) => !theirs.has(measuresIn(m)[0]));
    return made.length
      ? [`${name(i)} gives ${made.map((m) => `"${m}"`).join(", ")}, a measurement nothing about this business gives. This buyer can check it, so make the point without it, or use one the business has.`]
      : [];
  });
}

/**
 * A count written out in words that nothing on file says ("one crew vs five subcontractors"). Pure.
 *
 * ⚠️ THE FIGURE CHECK READS DIGITS ONLY (round 15): "five subcontractors" was an invented count. Five
 * to twenty in words are read as numbers and must appear, as a word or a digit, in the record. One to
 * four are left alone (owner call 2026-10-06): "three steps", "four roles" are how people talk, and
 * they were most of what this check sent back.
 */
const SPELLED = { five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const SPELLED_RE = new RegExp(`\\b(${Object.keys(SPELLED).join("|")})\\b`, "gi");
function spelledFigures(items, research, { offer = null, typed = "" }, name, fields = COPY_FIELDS) {
  const s = research?.sections || {};
  const recordText = [JSON.stringify(s.facts ?? ""), JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), typeof offer === "string" ? offer : "", typed].join(" ");
  const known = new Set([...(recordText.match(/\d+/g) || []).map(Number), ...[...recordText.matchAll(SPELLED_RE)].map((m) => SPELLED[m[1].toLowerCase()])]);
  return items.flatMap((item, i) => {
    const hit = [...fields.map(([k]) => item?.[k] || "").join(" ").matchAll(SPELLED_RE)].find((m) => !known.has(SPELLED[m[1].toLowerCase()]));
    return hit ? [`${name(i)} says "${hit[1]}", a count nothing about this business gives. Use a number it has, or make the point without one.`] : [];
  });
}

/**
 * A spend threshold the product being sold does not reach. Pure.
 *
 * ⚠️ TRUE AND STILL A REASON TO WAIT. Test set 2026-10-01: every Allbirds ad closed on "Free shipping
 * on orders over $100" for a $98 shoe, a real fact that tells this buyer they will pay for shipping.
 * The brief says to leave such lines out and the model never did the sum, so the sum is done here.
 */
const THRESHOLD = /\b(?:over|above|more than|orders of|spend(?:ing)?)\s+\$(\d[\d,]*(?:\.\d+)?)|\$(\d[\d,]*(?:\.\d+)?)\+/gi;
function missedThreshold(items, research, name, fields = COPY_FIELDS) {
  const price = Number(String(research?.sections?.product?.price_display || "").replace(/[^\d.]/g, ""));
  if (!price) return [];
  return items.flatMap((item, i) => {
    const text = fields.map(([k]) => item?.[k] || "").join("\n");
    const over = [...text.matchAll(THRESHOLD)].find((m) => Number((m[1] || m[2]).replace(/,/g, "")) > price);
    return over
      ? [`${name(i)} says "${over[0].trim()}", but this product is ${research.sections.product.price_display}, so a buyer of it does not get that. Leave it out and close on something this buyer does get.`]
      : [];
  });
}

/**
 * A number in the copy that nothing about this business says. The art director later reads
 * the hook's figures as the advertiser's own facts and letters them into the picture, so an
 * invented one here is never questioned again (live 2026-09-24: "the last agency quote you
 * got was $3,000 a month"). Not `economics`: our benchmarks are not their facts.
 */
function inventedFigures(items, research, { offer = null, typed = "" }, name, fields = COPY_FIELDS) {
  const s = research?.sections || {};
  const offerText = typeof offer === "string" ? offer : "";
  const theirs = new Set(figuresIn(JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), JSON.stringify(s.facts ?? ""), JSON.stringify(s.page ?? ""), offerText, typed).map(figureValue));
  const named = [...new Set(figuresIn(JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), offerText))].slice(0, 6);
  return items.flatMap((item, i) => {
    const invented = [...new Set(figuresIn(...fields.map(([k]) => item?.[k])))].filter((f) => !theirs.has(figureValue(f)));
    if (!invented.length) return [];
    return [
      `${name(i)} puts ${invented.map((f) => `"${f}"`).join(", ")} in front of the reader and nothing about this business says that number: `
      + "not the product, not their site, not the offer, not anything they typed here. This buyer knows their own numbers, so an invented one is the line that loses them. "
      + (named.length ? `Use a figure they actually have (${named.join(", ")}) or make the point without one.` : "Make the point without a figure, or ask the owner for the real one."),
    ];
  });
}

/**
 * The hook is set as the largest thing on a 4:5 picture a phone shows about 400px wide.
 * Past about two lines it cannot be read at a glance. Loose on purpose: clarity over brevity.
 */
const HOOK_DRAWABLE_MAX = 90;

function hookFitsThePicture(items, name) {
  return items.flatMap((item, i) => (String(item.hook || "").length <= HOOK_DRAWABLE_MAX ? [] : [
    `${name(i)}'s hook is ${String(item.hook).length} characters and it is set on the picture at the largest size in the frame. `
    + `Past about ${HOOK_DRAWABLE_MAX} it cannot be read at a glance. Keep the whole thought and cut it to its shortest honest form.`,
  ]));
}

/** The angle names the argument; a hook identical to it means one of the two was never written. Exact match only. */
const asWords = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function echoesAngle(items, name) {
  return items.flatMap((item, i) => (asWords(item.angle) && asWords(item.angle) === asWords(item.hook)
    ? [`${name(i)}'s hook is its angle word for word ("${item.hook}"). The angle names the argument and the hook is one way of opening it, so write the hook fresh.`]
    : []));
}

/**
 * `display_max`, not `api_max`: the ad ships either way, and the number that matters is where a person stops reading.
 *
 * ⚠️ EXCEPT PRIMARY TEXT ON V2 (`long`, owner call 2026-10-01). Its 125 is where "See more" cuts in,
 * not a limit, and holding it there squeezed every ad to one line: no proof, no objection, no ask.
 * The v2 brief has the first line earn the tap and the rest say what this buyer needs to decide.
 */
// ⚠️ NEVER TRUNCATED, ON V2 TOO (owner, again 2026-10-01). v2 once let primary text run to
// Meta's 2,200 cap with only its first line visible, so most of every ad sat behind "See more".
function checkLengths(ads, { name = adLabel } = {}) {
  const max = (field) => META_LIMITS[field].display_max;
  return ["primary_text", "headline", "description"].flatMap((field) => {
    const bad = ads.map((ad, i) => ((ad[field] || "").length > max(field) ? `${name(i)} (${ad[field].length})` : null)).filter(Boolean);
    if (!bad.length) return [];
    const label = COPY_FIELDS.find(([k]) => k === field)[1];
    return [`The ${label} on ${bad.join(", ")} is longer than the ${max(field)} characters Meta ${max(field) === META_LIMITS[field].api_max ? "accepts" : "shows before cutting it off"}. Rewrite each one to land the whole point inside that.`];
  });
}

/** The concepts' hooks, named by concept id (3). */
export function checkHooks(concepts, research, { offer = null, typed = "" } = {}) {
  const name = (i) => concepts[i].id || `Concept ${i + 1}`;
  const hooks = concepts.map((c) => ({ angle: c.angle, hook: c.hook }));
  return [
    ...hookFitsThePicture(hooks, name), ...echoesAngle(hooks, name), ...machinePunctuation(hooks, name),
    ...usesBannedWords(hooks, research, name), ...inventedFigures(hooks, research, { offer, typed }, name),
  ];
}


/**
 * A v2 concept (creative/v2), held to facts only: the owner's ceiling on words drawn into the
 * picture, their banned words, the punctuation they ruled out, and no number the business does
 * not have, anywhere a reader can see it. Everything about whether the ads are good or different
 * enough is Blot's judgement, steered by CONCEPT_CRAFT_V2.
 *
 * ⚠️ TASTE CHECKS WERE REMOVED HERE ON 2026-09-30, AND THEY WERE THE SAMENESS. "Never says what it
 * is", "same openings", "one ground", "same picture under an angle" and "no output ad" each sent
 * the whole menu back, and each rewrite satisfied the rule the most literal way: dogfood 1b59f049
 * refused 7 of 10 first-draft concepts as unsaid, and the retries opened "Blot runs / watches /
 * finds your Meta ads". Owner call the same day: light guardrails for edge cases, the model decides.
 */
const conceptItems = (concepts) => concepts.map((c) => ({ hook: c.hook, headline: c.draft?.headline, primary_text: c.draft?.primary_text, description: c.draft?.description, drawn: quotedInPicture(c.design?.image_prompt), angle: c.angle }));

export function checkV2Concepts(concepts, research, { offer = null, typed = "" } = {}) {
  const name = (i) => concepts[i].id || `Concept ${i + 1}`;
  const items = conceptItems(concepts);
  return [
    ...checkLengths(items, { name }), ...machinePunctuation(items, name), ...missedThreshold(items, research, name, VISIBLE_FIELDS), ...speaksAsCustomer(items, name), ...misquoted(items, research, typed, name), ...inventedRate(items, research, { offer, typed }, name, VISIBLE_FIELDS), ...unmarkedQuote(items, research, name), ...spelledFigures(items, research, { offer, typed }, name, VISIBLE_FIELDS),
    ...usesBannedWords(items, research, name, VISIBLE_FIELDS), ...inventedFigures(items, research, { offer, typed }, name, VISIBLE_FIELDS),
    ...inventedCounts(items, research, typed, name), ...borrowedProof(items, research, name), ...inventedMeasures(items, research, typed, name),
  ];
}

/** The whole ad as it will run, named by position (Ad 1). */
/**
 * ⚠️ AN AD THEY RUN AS IT IS IS JUDGED ONLY ON THE COPY BLOT WRITES FOR IT (dogfood 2026-10-30).
 * Its hook is the words already on their picture and its argument is the vision read's, and
 * propose_strategy can rewrite neither, so a dash in the read's argument refused the strategy
 * five times running, 45s of Opus each, until the owner stopped it. A check is only for what the
 * caller can change. Pure.
 */
const theirsAsIs = (ad) => (ad?.creative_source === "owner_asset" ? { ...ad, hook: null, angle: null, picture: null, design: null } : ad);

export function checkAdCopy(given, research, { offer = null, typed = "" } = {}) {
  const ads = (given || []).map(theirsAsIs);
  // A v2 set was written whole at the concept step and the owner picked it on that basis, so it is
  // held to the facts only: what Meta cuts off, a banned word, a machine dash, an invented number.
  if (ads.some(isV2)) {
    const seen = ads.map((ad) => ({ ...ad, drawn: quotedInPicture(ad.design?.image_prompt) }));
    return [
      ...checkLengths(ads), ...machinePunctuation(seen, adLabel), ...missedThreshold(seen, research, adLabel, VISIBLE_FIELDS), ...speaksAsCustomer(seen, adLabel), ...misquoted(seen, research, typed, adLabel), ...inventedRate(seen, research, { offer, typed }, adLabel, VISIBLE_FIELDS), ...unmarkedQuote(seen, research, adLabel), ...spelledFigures(seen, research, { offer, typed }, adLabel, VISIBLE_FIELDS),
      ...usesBannedWords(seen, research, adLabel, VISIBLE_FIELDS), ...inventedFigures(seen, research, { offer, typed }, adLabel, VISIBLE_FIELDS),
    ];
  }
  return [
    ...checkLengths(ads),
    ...machinePunctuation(ads, adLabel), ...usesBannedWords(ads, research, adLabel), ...inventedFigures(ads, research, { offer, typed }, adLabel),
  ];
}
