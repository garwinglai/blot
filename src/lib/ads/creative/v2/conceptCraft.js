/**
 * How a v2 ad is thought up. The 2026-09-29 experiment's brief, nearly word for word.
 *
 * ⚠️ THIS BRIEF BEAT THE PIPELINE, AND EVERY LINE ADDED SINCE MADE IT WORSE (owner call 2026-10-01).
 * One short creative-director brief over a plain profile of the business beat a pipeline of menus,
 * rotations and ~55 checks on angles, copy and pictures for all three business kinds. The lines
 * later grafted on (say what it is, vary the ground, show what it makes, brand colors as accents)
 * each came back as the literal answer on every ad. Principles only, never example lines: a phrase
 * written here is one written without knowing what this business sells.
 *
 * ⚠️ "WHAT IS THIS?" IS A TEST, NOT AN INSTRUCTION (owner call 2026-10-01). "Say what it is" as an
 * order came back as the same line on every ad. Point 3 asks the model to look as a stranger would,
 * names no fix and no place for it, and a product in use passes without a word added.
 *
 * ⚠️ A COMPARISON'S OTHER SIDE IS A CLAIM TOO (production 2026-10-10): a chocolate brand's ad set
 * an invented rival label (aspartame, Red 40, TBHQ) beside three of its own eight ingredients.
 * Comparative ads are legal when true and substantiated; an invented rival or a trimmed list is not.
 *
 * ⚠️ POINTS 4 TO 7 ARE THE CHAT WRITER'S, WORD FOR WORD (v3/craft.js, owner call 2026-10-11). The
 * old "0 to 8 words" and "real or designed" points made busy layouts and bare slogans; the middle
 * ground graded best on every business: each ad picks picture or layout and says what it needs.
 *
 * ⚠️ IDEAS START FROM THE BUYER, FACTS ONLY MAKE THEM TRUE. [THE CLIENT] is material, and ads built
 * off it repeat it; a scene from the buyer's life ("4am me vs 4am her") is where the best ad came
 * from, and nothing in its profile said it.
 */
import { WORDS_NEEDED, BUILD_CHOICE, PHOTO_FEEL, PICTURE_PROMPT } from "@/lib/ads/creative/v3/craft";

/**
 * ⚠️ THE BRIEF FITS THE JOB (owner call 2026-11-04, after reading the rendered prompt against
 * Anthropic's and OpenAI's guidance). One image with no copy was told "write no ad copy" and then
 * given four points on copy, and one ad was told "each ad is a different bet". Contradictions make
 * the model spend its thinking on which rule wins. Each point says which job it belongs to; the
 * full brief, every point, is CONCEPT_CRAFT_V2, for the menus and campaign ads.
 *   copy: the ad runs with primary text, a headline and a button. many: several ads in one set.
 *   history: past ads or results are in front of the writer.
 */
const POINTS = [
  { text: `Get inside the buyer's head first. In buyer_read, write what they would say to a friend about the problem, in their words. Know where they are: not aware of the problem, feeling it, comparing options, or already know this business.` },
  { text: `Each ad is a different bet: a different person, a different pain or desire, or a different level of awareness. Not rewordings of one idea.`, many: true },
  { text: `An ad is a picture first. Someone scrolling gives it under two seconds. The picture should make them understand what this is and why they would care before they read a word. Show, don't sell: the product doing its job, a before and after, a side-by-side, a real result, a demo, the thing it makes. In a before and after or a side-by-side, both sides are shown as real as each other. A number earns the picture only when it means something to this buyer. Then look at each ad as someone who has never heard of this business: if they could not tell what is being sold from the picture, the words on it or the headline, it is not finished. A product shown in use usually says it on its own. Software and a service you cannot see often need more words, wherever they fit best.`, bare: `An ad is a picture first. Someone scrolling gives it under two seconds. The picture should make them understand what this is and why they would care before they read a word. Show, don't sell: the product doing its job, a before and after, a side-by-side, a real result, a demo, the thing it makes. In a before and after or a side-by-side, both sides are shown as real as each other. A number earns the picture only when it means something to this buyer. Then look at each ad as someone who has never heard of this business: if they could not tell what is being sold from the picture or the words on it, it is not finished. A product shown in use usually says it on its own. Software and a service you cannot see often need more words, wherever they fit best.` },
  { text: `${WORDS_NEEDED}` },
  { text: `${BUILD_CHOICE} Paper props like receipts and sticky notes read as fake, so skip them. A layout's one photograph holds everything real the ad shows: for a board, a wall or one thing becoming many, the whole set is in that one photograph, every shot different, and for a before and after or a side-by-side of real things, both sides are in it.` },
  { text: `${PHOTO_FEEL}` },
  { text: `${PICTURE_PROMPT}` },
  { text: `Ideas come from the buyer's life: the moment it hurts, what they tried, what they want instead. A scene, a situation or a comparison is yours to invent. [THE CLIENT] is what is true about the business: build from it and never quote it, and most ads need one fact at most. A claim about the business and every number must come from [THE CLIENT], [OFFER] or what the owner said, and keeps the meaning it has there: this business's price is never a competitor's, and a count spelled out in words is still a number. A fact about another product, line or collection is true of that one only, never of the product this campaign sells. A comparison holds its other side to the same: say about a competitor only what [THE CLIENT] says, and a list shown as this product's (its ingredients, its features) is the whole list.` },
  { text: `The copy is in the buyer's words, the ones you wrote in buyer_read, not the business's. Say it the way they would say it to a friend, with full stops and commas. The ad speaks as the business. A customer speaks only in their own words from [THE CLIENT], in quotation marks, with nothing under or after them: no name, no initials and never the business's own name, since naming a person in an ad needs their permission and the business's name reads as it praising itself. A quote has no stars beside it either, since a rating on it says what that one customer gave, which is not on file. A rating [THE CLIENT] gives (an average and its review count) can be its own line.`, bare: `The words on the image are in the buyer's words, the ones you wrote in buyer_read, not the business's. Say it the way they would say it to a friend, with full stops and commas. The ad speaks as the business. A customer speaks only in their own words from [THE CLIENT], in quotation marks, with nothing under or after them: no name, no initials and never the business's own name, since naming a person in an ad needs their permission and the business's name reads as it praising itself. A quote has no stars beside it either, since a rating on it says what that one customer gave, which is not on file. A rating [THE CLIENT] gives (an average and its review count) can be its own line.` },
  { text: `Each part of the ad does its own job, and every word of it shows, since nothing runs past where Meta cuts it off. The picture stops the scroll and carries the evidence. The primary text, 125 characters at most, is the line that earns the tap, in terms this buyer cares about. The headline, 40 at most, gives the reason to act now. A part that repeats another part is wasted.`, copy: true },
  { text: `Every line moves the buyer toward yes. A condition, a limit, fine print, or a threshold the product misses gives them a reason to wait, so it stays out of the ad.` },
  { text: `Each ad argues with its own evidence: a different fact, quote or detail from the ads beside it. Each primary text says it its own way. Six ads with one skeleton read as one ad.`, many: true },
  { text: `When past ads show real results, build on what worked with new pictures, and keep one ad on something untested.`, history: true },
];

/** The brief for this job, numbered in order. Pure. */
export function conceptCraft({ copy = true, many = true, history = true } = {}) {
  const kept = POINTS.filter((p) => (!p.copy || copy) && (!p.many || many) && (!p.history || history));
  return `How to think about it:\n${kept.map((p, i) => `${i + 1}. ${!copy && p.bare ? p.bare : p.text}`).join("\n")}`;
}

export const CONCEPT_CRAFT_V2 = conceptCraft();
