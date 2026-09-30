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
import { figuresIn, figureValue } from "@/lib/ads/creative/figures";
import { distinctiveTerms, carriesWhatItIs } from "../angles/saysWhatItIs";
import { MAX_IMAGE_WORDS } from "@/lib/ads/creative/v2/designSchema";
import { isV2 } from "@/lib/ads/creative/v2/flag";

const COPY_FIELDS = [["hook", "hook"], ["primary_text", "primary text"], ["headline", "headline"], ["description", "description"]];

/**
 * Every word a reader can see on a v2 ad, the words drawn inside its picture included. The layout
 * writer draws what `design.picture` says, so a number there reaches the feed as surely as one in
 * the headline (dogfood 2026-09-30: "Suggested $20/day shift" shipped inside a depicted screen).
 * Not for punctuation: the picture is a brief to a designer, and its dashes are never set as type.
 */
const VISIBLE_FIELDS = [...COPY_FIELDS, ["picture", "picture"]];

/** Em dashes and semicolons read as machine-written, and the renderer must never rewrite copy, so they are refused here. */
const AI_PUNCTUATION = /[—;]/;

function machinePunctuation(items, name) {
  return items.flatMap((item, i) => {
    const fields = COPY_FIELDS.filter(([k]) => AI_PUNCTUATION.test(String(item[k] || ""))).map(([, label]) => label);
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
 * A number in the copy that nothing about this business says. The art director later reads
 * the hook's figures as the advertiser's own facts and letters them into the picture, so an
 * invented one here is never questioned again (live 2026-09-24: "the last agency quote you
 * got was $3,000 a month"). Not `economics`: our benchmarks are not their facts.
 */
function inventedFigures(items, research, { offer = null, typed = "" }, name, fields = COPY_FIELDS) {
  const s = research?.sections || {};
  const offerText = typeof offer === "string" ? offer : "";
  const theirs = new Set(figuresIn(JSON.stringify(s.product ?? ""), JSON.stringify(s.brand ?? ""), JSON.stringify(s.page ?? ""), offerText, typed).map(figureValue));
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

/** A cold reader who cannot tell what is being sold bought nothing (live 2026-09-22, a whole set that never said what Blot is). */
function namesTheProduct(ads, research) {
  const name = research?.sections?.brand?.business?.name || research?.sections?.product?.title;
  if (!name || name.length < 2) return [];
  const said = (text) => String(text || "").toLowerCase().includes(String(name).toLowerCase());
  return ads.flatMap((ad, i) => (said(ad.primary_text) || said(ad.headline) ? [] : [
    `${adLabel(i)} never names ${name}. Its reader is cold and this is the only thing they will see: say what ${name} is and what it does for them, in the primary text or the headline.`,
  ]));
}

/** On a feed the picture and the headline are all a stranger is guaranteed to read, so the headline names the thing itself. */
function headlineSaysWhatItIs(ads, research) {
  const terms = distinctiveTerms(research);
  if (!terms.size) return [];
  return ads.flatMap((ad, i) => (carriesWhatItIs(ad.headline, terms) ? [] : [
    `${adLabel(i)}'s headline ("${ad.headline}") does not say what is being sold. Name the thing itself in the headline, in the words this business uses for it, not the category everybody could claim.`,
  ]));
}

/** `display_max`, not `api_max`: the ad ships either way, and the number that matters is where a person stops reading. */
function checkLengths(ads) {
  return ["primary_text", "headline", "description"].flatMap((field) => {
    const bad = ads.map((ad, i) => ((ad[field] || "").length > META_LIMITS[field].display_max ? `${adLabel(i)} (${ad[field].length})` : null)).filter(Boolean);
    if (!bad.length) return [];
    const label = COPY_FIELDS.find(([k]) => k === field)[1];
    return [`The ${label} on ${bad.join(", ")} is longer than the ${META_LIMITS[field].display_max} characters Meta shows before cutting it off. Rewrite each one to land the whole point inside that.`];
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

const wordCount = (text) => String(text || "").trim().split(/\s+/).filter(Boolean).length;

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
export function checkV2Concepts(concepts, research, { offer = null, typed = "" } = {}) {
  const name = (i) => concepts[i].id || `Concept ${i + 1}`;
  const items = concepts.map((c) => ({ hook: c.hook, headline: c.draft?.headline, primary_text: c.draft?.primary_text, picture: c.design?.picture }));
  const tooMany = items.flatMap((item, i) => (wordCount(item.hook) <= MAX_IMAGE_WORDS ? [] : [
    `${name(i)} puts ${wordCount(item.hook)} words on the picture. Keep it to ${MAX_IMAGE_WORDS} or fewer and let the headline and primary text carry the rest.`,
  ]));
  return [
    ...tooMany, ...machinePunctuation(items, name),
    ...usesBannedWords(items, research, name, VISIBLE_FIELDS), ...inventedFigures(items, research, { offer, typed }, name, VISIBLE_FIELDS),
  ];
}

/** The whole ad as it will run, named by position (Ad 1). */
export function checkAdCopy(ads, research, { offer = null, typed = "" } = {}) {
  // A v2 set was written whole at the concept step and the owner picked it on that basis, so it is
  // held to the facts only: what Meta cuts off, a banned word, a machine dash, an invented number.
  if (ads.some(isV2)) {
    const seen = ads.map((ad) => ({ ...ad, picture: ad.design?.picture }));
    return [
      ...checkLengths(ads), ...machinePunctuation(ads, adLabel),
      ...usesBannedWords(seen, research, adLabel, VISIBLE_FIELDS), ...inventedFigures(seen, research, { offer, typed }, adLabel, VISIBLE_FIELDS),
    ];
  }
  return [
    ...checkLengths(ads), ...namesTheProduct(ads, research), ...headlineSaysWhatItIs(ads, research),
    ...machinePunctuation(ads, adLabel), ...usesBannedWords(ads, research, adLabel), ...inventedFigures(ads, research, { offer, typed }, adLabel),
  ];
}
