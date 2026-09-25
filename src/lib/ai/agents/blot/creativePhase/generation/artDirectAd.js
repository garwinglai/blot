/**
 * artDirectAd — ONE LLM call that writes the image prompt for ONE ad.
 *
 * Replaces the assembled template (identity lock + grounding + a staging
 * technique chosen by `adIndex % 4` + a layout chosen by `adIndex % 5` + text
 * rules, ~194 words of stacked clauses that never once said what good looks
 * like). A model that can SEE the product decides the shot instead.
 *
 * Two things are deliberately NOT delegated, because they are the two that must
 * never drift:
 *
 *   1. THE IDENTITY LOCK — prepended, always. Image-to-image will happily
 *      redraw a striped mat into a different striped mat. This one sentence is
 *      what keeps the real product on screen.
 *   2. THE TEXT STRINGS — verified, and re-appended if the model paraphrased
 *      them. "25% OFF" rendering as "25% Off Sale" is a broken ad, not a
 *      stylistic variation.
 *
 * Everything else — composition, setting, light, palette, framing, where the
 * headline sits — is the model's call.
 *
 * Returns { prompt } or null. A null means the caller falls back to the template
 * path, so a failed or slow call degrades to today's behavior rather than to no
 * ad at all.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildArtDirectorPrompt } from "./buildArtDirectorPrompt";
import { FRAME_DIVISIONS } from "./frameworks";
// One definition of "whose mark is in this frame", shared with the template
// fallback — which had none, and invented a logo when the art director failed.
import { FRAME_EXCLUSIONS } from "@/lib/ads/creative/brandIdentityTail";
import { resolveBusinessType, subjectVocabularyFor } from "./businessTypeRegisters";
import { figuresInPrompt } from "./renderCreativeChecked";
import { markOnLosingHalf, moveMarkToProductHalf } from "@/lib/ads/creative/markOnLosingHalf";
import { namesTextState, stripTextState } from "@/lib/ads/creative/textStateWords";
import { FINISH_IDS } from "@/lib/ads/creative/finish";

const TIMEOUT_MS = 30000;
const MAX_PRODUCT_IMAGES = 2;

// One field. The art director's job is to write a prompt, not to fill in a form —
// every extra required field is another thing it optimizes for instead of the shot.

/**
 * ⚠️⚠️ NO LENGTH CEILING AND NO ENUM LIVES IN THIS SCHEMA ANY MORE. READ THIS BEFORE
 * ADDING ONE BACK.
 *
 * This file had already recorded the lesson three separate times — on `evidence` ("a
 * hard cap does not produce a shorter answer, it fails the whole object and loses the
 * ad with it"), on `image_prompt`, and on `type_setting` ("this file has twice lost a
 * whole ad to a schema constraint that tripped") — and each time the response was to
 * RAISE the ceiling rather than remove it. A raised ceiling is still a cliff.
 *
 * Live 2026-09-11, conversation fe21f5f8: the third of three shots came back
 * `draft_failed`, the owner was told "Ad 3 failed to draft", and the campaign stalled
 * there. The router already does everything a retry can do — it repairs malformed JSON,
 * and on a schema miss it advances to the NEXT model in the chain for a genuine second
 * opinion — and artDirectAd retries the whole call on top of that. None of it helps,
 * because every attempt is sent the same impossible-to-satisfy contract.
 *
 * ⚠️ THE DIVISION: THE SCHEMA GETS STRUCTURE, CODE ENFORCES POLICY. "Is this a string"
 * is structure and belongs here. "Is it under 400 characters" and "is it one of five
 * known ids" are policy, and policy enforced in a schema turns a slightly-wrong answer
 * into NO answer. Enforced in code, one character over is a trim and an off-menu value
 * is a null — the ad still ships, written by the same model, with none of its judgment
 * replaced.
 *
 * ⚠️ AND A TEMPLATE FALLBACK IS NOT THE FIX. It was considered and rejected: the
 * template carries no palette and no brand, so the third ad would be visibly dumber
 * than the first two. The answer is to stop losing the model's real output, not to
 * paper over the loss with a worse one. The targets still live in each `.describe()`,
 * where they steer the writing instead of failing it.
 */
const LIMITS = {
  evidence: 400,
  image_prompt: 1200,
  direction_summary: 240,
  looks_like: 200,
  type_setting: 60,
  motion: 300,
};

/** Trim to the stated ceiling at a word boundary. Never fails, never returns "". */
/**
 * The owner's line, cut where a sentence ends rather than where the budget runs out.
 *
 * ⚠️ A DANGLING FRAGMENT IS WORSE THAN A SHORT ONE, and this is the field the owner reads
 * while approving. Live 2026-09-22, three of four ads described themselves as "...a
 * retargeting audience partway through, a monthly spend figure," and "With the "$3,000/mo"
 * struck through next" — every one of them stopped mid-clause on the 200-character cut.
 * Falls back to the word-boundary clamp when there is no sentence end to reach for, so a
 * single long sentence still comes back rather than vanishing.
 */
function clampSentence(value, limit) {
  const whole = clamp(value, limit);
  if (!whole || /[.!?]$/.test(whole)) return whole;
  const lastStop = Math.max(whole.lastIndexOf(". "), whole.lastIndexOf("! "), whole.lastIndexOf("? "));
  if (lastStop > limit * 0.5) return whole.slice(0, lastStop + 1).trim();
  /**
   * ⚠️ SAY THAT IT WAS CUT. One long sentence with no stop inside it leaves nowhere to cut
   * cleanly, and the owner then reads a description that simply stops — live 2026-09-22 one
   * ended at "the other" and looked like the whole thought. An ellipsis is not a fix for the
   * run-on (the field's own budget is, above), it is the difference between a short
   * description and a broken one.
   */
  return `${whole.replace(/[,;:]$/, "")}\u2026`;
}

/** The menu entry an answer means, however it was worded. Pure. */
function matchDivision(said) {
  const text = String(said || "").toLowerCase();
  if (!text.trim()) return null;
  const exact = FRAME_DIVISIONS.find((d) => d.toLowerCase() === text.trim());
  if (exact) return exact;
  // Every division opens with the words that distinguish it, so the first few carry it.
  return FRAME_DIVISIONS.find((d) => text.includes(d.toLowerCase().split(" — ")[0].slice(0, 26))) || null;
}

function clamp(value, limit) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) return null;
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * The finish it named, if it named one on the menu.
 *
 * Off-menu records nothing, which is exactly what the enum's own comment said should
 * happen ("an unrecognised value simply does not record") — it just said it in a place
 * that lost the whole ad instead.
 */
function knownFinish(value) {
  const s = typeof value === "string" ? value.trim().toLowerCase() : "";
  return FINISH_IDS.includes(s) ? s : null;
}

export const artDirectionSchema = z.object({
  /**
   * ⚠️⚠️ FIRST KEY, AND THE POSITION IS THE WHOLE MECHANISM. Schema key order decides what
   * a model settles before it commits to anything else, so naming the evidence here means it
   * is chosen BEFORE the scene rather than discovered while writing one.
   *
   * ⚠️ THIS FILE'S OWN HEADER ARGUES AGAINST EXTRA FIELDS ("the art director's job is to
   * write a prompt, not to fill in a form"), and that objection is right about FORM fields —
   * a field that records something is a field the model optimises for instead of the shot.
   * This one is not a record, it is the shot's foundation: every register on the menu is a
   * way to frame evidence, and without naming the evidence the model picks a format and then
   * invents something to put in it. Live 2026-09-08 that produced a stock outdoor-dining
   * photo captioned "Drive more conversions with less effort" inside an ad for an ads tool.
   *
   * ⚠️ REQUIRED, with a generous max and no min. The documented failure here is a TIGHT cap
   * tripping and failing the whole object, which loses the prompt with it — so the ceiling is
   * loose. Optional was the other candidate and this file already records what happens to an
   * optional field: it "comes back empty about as often as not".
   */
  evidence: z
    .string()
    /**
     * ⚠️⚠️ 400, WAS 200 — AND THE 200 WAS SHIPPING TEMPLATE ADS. Caught 2026-09-08 by running
     * four profiles through this function directly.
     *
     * Real answers run 140-175 characters: "The jacket worn leaving a yoga studio mid-morning,
     * mat bag over one shoulder, stepping into cold open air" is 166. So 200 left almost no
     * headroom, and the moment the describe below started asking for a THING rather than a
     * category the answers grew and went over. Three of four profiles then failed with "No
     * object generated: response did not match schema", took the one retry, failed again, and
     * fell through to the TEMPLATE — which carries no palette and no brand, and is visibly a
     * worse ad. In production that is a single console.warn nobody is watching.
     *
     * This is the lesson already written on image_prompt directly below, re-learned one field
     * over: a hard cap does not produce a shorter answer, it fails the whole object and loses
     * the ad with it. The target belongs in the describe, where it steers; the ceiling exists
     * only to stop something pathological.
     */
    .describe(
      "FIRST, in a few words: the ONE concrete thing this advertiser could put in front of a "
      + "buyer that argues harder than any sentence — something real they make, do, or hand "
      + "over. When the product MAKES something, the made thing is usually it. The shot is "
      + "then built around this. "
      // ⚠️ NAME THE THING, NOT ITS CATEGORY — added 2026-09-08 from a live log. Asked for the
      // evidence, the model answered "A finished AI-generated product ad creative displayed on
      // a phone screen", which names a KIND of artefact and nothing that could be photographed.
      // The scene then had no subject for the picture inside the phone, so the render drew an
      // empty coloured rectangle where it belonged. Naming a category is how you end up
      // art-directing a container.
      + "Name the THING, not the kind of thing: \"the ad it made for a coffee roaster, bag on a "
      + "kitchen counter\" rather than \"a finished ad creative\". If it could not be "
      + "photographed as it stands, it is still a category and needs one more turn of the "
      + "screw. "
      + "E.g. \"the jacket worn on a freezing street outside a studio\", \"the repaired pipe "
      + "under the sink\", \"the run completed, route and time on screen\".",
    ),
  /**
   * ⚠️ DECIDED BEFORE THE PROMPT IS WRITTEN, which is the whole reason it sits above
   * `image_prompt`: schema key order decides what the model commits to first, and a
   * composition chosen after the scene is a caption on a decision already made.
   *
   * ⚠️ AND IT IS WHY A TEXT-ONLY AD IS NO LONGER POSSIBLE. Every division on the menu puts
   * a picture somewhere, so "type on a flat field" is not among the things offered. Live
   * 2026-09-23 one ad of two came back as a violet field carrying nothing but a headline.
   *
   * ⚠️ A STRING AND NOT AN ENUM, DELIBERATELY. A z.enum here fails the WHOLE object when
   * the model paraphrases one of six long sentences by a word — and a failed object is a
   * lost ad, which is the scar the image_prompt ceiling below already carries. The menu
   * lives in the description and the answer is matched back to it in code, falling back to
   * the division this ad was assigned. Structure without brittleness.
   *
   * ⚠️ AND OPTIONAL, FOR THE SAME REASON ONE STEP FURTHER. A required-but-nullable key still
   * fails the whole object when a model simply does not emit it, and the only thing lost by
   * an absent `frame` is a confirmation: the brief already ASSIGNS this ad a division, so the
   * fallback below lands on the same answer the model was told to use. Trading a lost ad for
   * a lost confirmation is not a trade.
   */
  frame: z.string().nullable().optional().describe(
    `How this frame is divided between the picture and the type. One of: ${FRAME_DIVISIONS.join(" / ")}. `
    + "The picture is the larger half of that bargain wherever the division allows it.",
  ),
  // Generous on purpose. A tight cap here does not produce a shorter prompt, it
  // fails the WHOLE object and loses the ad — which is exactly what happened when
  // the brief grew to include the brand palette, the register menu and a CTA.
  image_prompt: z
    .string()
    // ⚠️ 1200, WAS 3000 — 2026-08-15. Nothing anywhere had ever told this pass how long
    // to write: the brief gave no target and the ceiling sat at 3,000 characters, so
    // scenes came back at ~412 words. Google's own templates for this model family run
    // 35-55, and length is the documented failure mode for image prompts — every extra
    // sentence competes with the one that matters, which is why single rules kept not
    // landing however precisely they were worded.
    //
    // 1200 chars is roughly 200 words: still double the stated target, because a HARD
    // cap that trips fails the whole object and loses the prompt with it (the lesson
    // already recorded on direction_summary below). The target is stated in the brief
    // and in this description, where it steers rather than truncates.
    .describe(
      "The complete image-generation prompt for this ad, as ONE paragraph of concrete visual "
      + "description. Aim for 60-90 words: name the subject, the composition, the ground, the "
      + "light and where the text sits, then stop. An image model weighs every sentence "
      + "equally, so a short prompt is a sharper one.",
    ),
  // The sibling hint. Slicing the first N characters of the prompt was not enough
  // to push ad 2 away from ad 1 — both came back as "dog on the pad on a hardwood
  // floor, banner on top". A named direction is a much sharper thing to steer
  // away from than a truncated paragraph.
  // Optional and generously bounded on purpose: this is a steering hint, and a
  // tight max here failed the WHOLE object (losing the prompt too) when the model
  // wrote 95 characters instead of 90.
  /**
   * ⚠️ THE OWNER'S LINE, AND IT IS A DIFFERENT JOB FROM direction_summary. That one is
   * written for the NEXT ad to avoid repeating this one, so it is designer shorthand by
   * design — "blunt stat floating low", "no bar" — and asking it to serve both readers
   * got exactly what a field with two masters gets: it kept serving the first. Live
   * 2026-09-22, after the description was widened to ask for plain words: "headline split
   * into two sizes along the top band", "violet pills", "upper-left", "two-thirds".
   *
   * This is what the owner reads while they approve the ad, with the prompt folded away
   * behind it. Same call as the prompt, so it cannot describe a different picture.
   *
   * ⚠️ THE FILE'S OWN OBJECTION TO EXTRA FIELDS APPLIES TO FORM FIELDS — things the model
   * records instead of doing the work. This is output for a human, the same as the prompt
   * is output for an image model, and it is the only reason the prompt can be hidden.
   */
  looks_like: z
    .string()
    .optional()
    .describe(
      "This picture in one plain sentence, written to the ADVERTISER, so they can see it in "
      + "their head before it exists. Say what is in the frame and what it is doing. "
      // ⚠️ THE BUDGET, STATED, BECAUSE THE CUT IS UGLY WHEN IT IS NOT. Live 2026-09-22 this
      // came back as one 250-character sentence with no stop inside it, so the clamp had
      // nowhere to cut and the owner read a description that ended at "the other".
      + "Under about 30 words, and finish the sentence. "
      // ⚠️ SAME CALL IS NOT SAME CONTENT. Live 2026-09-22 the prompt was a flat violet field
      // with two lines of type and this sentence promised "a white card showing a blurred
      // ad image, a spend amount and a small amber warning label". The owner reads THIS.
      + "Describe the picture you just wrote in image_prompt and nothing else: every thing "
      + "you name here has to be in that frame, or the advertiser approves a picture that "
      + "was never going to be made. "
      + "NO hex codes, NO layout words (flush left, upper third, two-thirds, band, pill, "
      + "flat-lay), NO type or design terms. If your sentence would sound strange read aloud "
      + "to someone who has never made an ad, rewrite it. "
      + 'E.g. "A close-up of your app open on a phone, with the headline above it" or '
      + '"Your product on a kitchen counter in morning light, one short line of text beside it".',
    ),
  direction_summary: z
    .string()
    .optional()
    .describe(
      "This shot in one short line, naming the composition, the setting, the text treatment AND "
      + "where that text sits, so the NEXT ad can avoid repeating any of them. E.g. \"overhead "
      + 'flat-lay on pale tile, blunt stat floating low" or "before/after split in a hallway, '
      + 'split labels on each side, no bar".',
    ),
  /**
   * ⚠️ WHICH LIGHT IT CHOSE. Optional enum, and both halves of that are deliberate.
   *
   * OPTIONAL because a required field that trips loses the whole object and the prompt with
   * it — the lesson `evidence` re-taught this file the same day, when a 200-character cap
   * sent three of four profiles to the template. An omitted finish costs a record; a failed
   * object costs the ad.
   *
   * ENUM because there is no length to overflow and a free string would drift into prose
   * nothing downstream could match. An unrecognised value simply does not record.
   *
   * The scene is already written to whichever light it picked, so this does not steer the
   * render — it makes the choice READABLE. An unrecorded decision is one nobody can grade,
   * which is exactly the position the evidence log was added to end.
   */
  finish: z
    .string()
    .optional()
    .describe(
      "Which of the lighting and styling options from [HOW THIS ONE IS LIT] this shot is "
      + "written to. Name the one you actually used.",
    ),
  /**
   * ⚠️ HOW THE WORDS ARE SET, and the same argument as `finish` one field up: a decision
   * nobody records is a decision nobody can grade.
   *
   * Measured across 214 ads before this menu existed: two treatments carried almost
   * everything (a pill 135 times, highlight blocks 91) while all caps appeared twice and
   * condensed lettering never. That distribution was only findable because the CONTAINER
   * words happen to survive into the scene text; the SETTING often does not, so without
   * this field the same measurement could not be repeated.
   *
   * ⚠️ A PLAIN STRING, NOT AN ENUM — the one place it deliberately differs from `finish`.
   * The five finish ids are single words with no punctuation. These ten are phrases
   * carrying commas ("caps, wide and heavy"), and this file has twice lost a whole ad to a
   * schema constraint that tripped. An unrecognised value here records something slightly
   * off; a failed object loses the prompt.
   */
  type_setting: z
    .string()
    .optional()
    .describe(
      "Which setting from [HOW THE WORDS ARE SET] this scene uses. Name the one you actually "
      + "wrote to.",
    ),
  /**
   * ⚠️ THE SHOT, for a video ad only — and it exists because reusing image_prompt as the
   * shot does not work.
   *
   * Live 2026-08-12: the plan side sent the art director's image prompt to the video model
   * as its shot. That prompt is a still described in loving detail — lighting, materials,
   * camera angle, palette — and says nothing about what MOVES. What came back was exactly
   * that: a beautiful static scene with a slow camera pull, and the dog the scene called for
   * never appeared. The model had no action to perform, so it performed a camera move.
   *
   * An art director writes stills. A clip needs a shot, so it is asked for one directly,
   * action first, in the fewest words that can carry it.
   */
  motion: z
    .string()
    .optional()
    .describe(
      "VIDEO ADS ONLY (you are told when the frame is vertical). The ONE CONTINUOUS ACTION "
      + "this five-second clip shows, action FIRST and in the present tense: \"a dog steps "
      + "onto the pad and settles down\", \"a hand lifts the pad off the floor and drops it "
      + "into the open drum\", \"water is poured on and beads across the surface\". Name the "
      + "subject that moves and what it does — not the lighting, not the palette, not the "
      + "composition, which the image prompt already covers. ONE action in ONE place: a video "
      + "model interpolates rather than cuts, so a second beat somewhere else becomes a "
      + "morph. The product must still be fully in frame when the action finishes.",
    ),
});

// Prepended, never delegated. Identity is what image-to-image gets wrong.
//
// The NOUN and the lock come from what the business sells, because "the product
// ... same design, colors, materials, pattern, and label" is ecommerce grammar
// and it is wrong everywhere else. Dogfooded 2026-08-13: a floral design service
// got a scene opening "Keep the product shown in the provided image exactly as it
// is — same design, colors, materials, pattern, and label", about a photograph of
// their own arrangement. An arrangement has no label. A dashboard has no
// materials. The model then spends its highest-weight sentence guarding
// attributes that do not exist on the thing in the picture.
//
// ⚠️ This string was a SECOND copy of the lock. buildReplicationInstruction.js
// already resolved it per business type (subjectVocabularyFor), and only that
// copy got fixed — so the replication path spoke correctly while this path, the
// one every art-directed ad goes through, kept saying "product" and "label".
// One vocabulary, one source.
function identityLock(businessType) {
  const { noun, lock } = subjectVocabularyFor(businessType);
  return `Keep ${noun} shown in the provided image exactly as it is — ${lock}. `
    + "Do not redesign it. It can be posed however the shot needs.";
}

/**
 * Remove the lock from a saved prompt.
 *
 * Lives here, beside the builder, because the two must agree: a redraw feeds the
 * PREVIOUS prompt back as anti-repetition context, and the lock is identical on
 * every ad, so leaving it in eats the budget with no information about this shot.
 * The stripper used to hard-code the ecommerce sentence, which meant the moment
 * the lock learned to say "this business's own work" the strip would have
 * silently stopped matching. Every variant opens the same way and runs the same
 * three sentences, so match the shape rather than the words.
 */
const IDENTITY_LOCK_PATTERN = /^Keep [^.]*shown in the provided image[^.]*\.[^.]*\.[^.]*\.\s*/;

export function stripIdentityLock(prompt) {
  const text = typeof prompt === "string" ? prompt.trim() : "";
  const body = text.replace(IDENTITY_LOCK_PATTERN, "").trim();
  return body || text;
}

// The productless counterpart. With no reference image there is no identity to
// protect, and prepending the lock anyway told the model to preserve "the
// product shown in the provided image" when no image was provided — an
// instruction about nothing, which models resolve by inventing a product and
// then guarding it. The failure is subtle: a concept ad for a SaaS comes back
// centred on a made-up physical box.
//
// So this names the subject instead. It used to spend its second sentence listing
// what not to draw ("do NOT invent a physical product, box, device, or package,
// and do not show a fake app screen") — which both summons those objects and
// contradicts the software craft floor, where showing the interface IS the ad.
// Saying what the subject IS does the same work without either problem.
//
// ⚠️⚠️ AND THEN IT WAS DELETED, because naming the subject HERE is naming it twice.
// This was prepended to the finished scene, so the image model's first and
// highest-weight sentence said the subject is "the person, the moment, the place" —
// while [THE MEDIUM] had already told the art director that for software the subject
// is ONE panel of real interface, cropped close enough to read. The model split the
// difference the only way it could: a person at a cluttered desk with a laptop whose
// screen is too small to read. Dogfooded 2026-08-11 and it is exactly the "every SaaS
// ad is someone stressed at a laptop" complaint, cause found.
//
// The fact that no photo exists is already an INPUT: it picks the business type, which
// picks the registers and the craft line, all of which name a concrete subject. A
// second, vaguer subject rule in the strongest position could only overrule them.
// Per this file's own doctrine below, only RENDER mechanics may be appended.
// See [[feedback_image_prompts_positive_and_short]].

// ⚠️ ONLY WHAT A SCENE CANNOT ABSORB.
//
// This file's job is now narrow: append the handful of instructions that are about
// the RENDER rather than about the picture, and therefore cannot be written into a
// scene description.
//
// Everything about WHAT THE PICTURE CONTAINS moved into buildArtDirectorPrompt, and
// that move is the fix, not a tidy-up. An appended rule cannot govern a scene that
// is already written: told afterwards to show "only a few real words", a scene that
// had already specified a legible dashboard with a chart and three stat tiles came
// back exactly as the scene said; told afterwards to name no other company, a scene
// that had already said "a Meta ads automation dashboard" came back with the Meta
// wordmark in the ad. The specific, earlier text wins. So the medium, the interface
// crop, and the no-other-brands rule are now INPUTS to the art director, which
// writes a shot that already satisfies them.
//
// What stays here is mechanical: framing and output format the art director has no
// say over, plus a one-line trademark backstop kept purely because its downside is
// legal rather than aesthetic.
// ⚠️ THE SHAPE IS IN HERE, AND IT IS APPENDED LAST. This tail was a single constant
// ending "Square 1:1 crop", so a video ad's brief said "Vertical 9:16 frame" in its
// opening line and "Square 1:1 crop" in its closing one — the contradiction sitting in
// the position that tends to win. That is why the campaign clip came back composed for a
// square inside a tall frame, AFTER frameShape had supposedly fixed it. The lesson from
// the image prompts applies unchanged: print the assembled prompt before trusting a rule
// you added at the top, because something at the bottom may already contradict it.
/**
 * ⚠️⚠️ THE TAIL IS EMPTY NOW, AND THAT IS THE FIX — 2026-08-15.
 *
 * It used to close every prompt with "Strong contrast and one clear focal point
 * so it reads as a small square in a busy feed. Text large enough to read on a
 * phone. Square 1:1 crop, no watermark." Measured against what it was actually
 * doing, every clause was either a duplicate or a defect:
 *
 *   "Square 1:1 crop"  — the ratio IS a parameter. generateImage and editImage
 *     both pass aspect_ratio to the model, and Google's image-generation docs say
 *     to set the ratio there rather than in the text. Saying it twice bought
 *     nothing and the word "crop" actively invited one: a baseline run on
 *     2026-08-15 came back with the product panel sheared off the bottom edge.
 *   "no watermark"     — a negative, in the last position, to a model family
 *     whose documentation never mentions negative prompting. This file's own
 *     doctrine is that a named prohibition summons the thing.
 *   "Strong contrast and one clear focal point" / "Text large enough to read on
 *     a phone" — both already stated, positively and in context, in
 *     [HOW TO WRITE IT] in the brief. The art director writes the scene TO them;
 *     repeating them after the scene exists changes nothing.
 *
 * So the tail's whole remit — "only RENDER mechanics may be appended" — turns
 * out to be empty, because the one real render mechanic is a parameter. Kept as
 * a function returning "" rather than deleted so the seam stays visible: if
 * something genuinely un-promptable ever shows up, this is where it goes, and
 * the next person can see that emptiness was a decision rather than an omission.
 */
export const craftTail = () => "";

// How the words are rendered. One sentence per rule, stated as what to do.
//
// This was 87 words that spent most of them re-explaining "exactly once" — a patch
// for the guard below rather than for the image model. The guard now recognises a
// paraphrase (see `mentions`), so the duplicate append that caused headlines to
// print twice does not happen in the first place; "once" stays because it costs two
// words and makes a duplicate harmless if one ever slips through.
//
// The other two clauses survive because each is a real, observed failure: a single
// sentence arrived broken across three stacked pill blocks reading as three
// unrelated fragments, and notebooks/screens came back filled with squiggles.
/**
 * ⚠️ "ONCE ONLY" WAS PRODUCING TWICE — 2026-08-15.
 *
 * This closed with "…fully inside the frame, and once only", and a baseline run
 * came back with the diagnosis ad's four status labels rendered TWICE: once as
 * rotated type down the card, again as pills beside it. Same lesson this file
 * teaches everywhere else, on a line this file wrote: naming duplication is how
 * you get duplication, and the last clause before the image is the loudest one.
 *
 * The clause was also patching the wrong layer. It exists because a duplicate
 * append once printed a headline twice — and `mentions()` below already stops
 * that append from happening, so the guard's guard was the only thing left
 * naming the failure.
 *
 * Stated now as what the frame contains: each string appears where the scene
 * puts it. Nothing here describes an error, so there is no error to summon.
 */
const VERBATIM =
  "Set each quoted string exactly as written, spelled correctly, and fully inside the frame, in "
  + "the one place the scene gives it. A headline that wraps stays one block of type. Any other "
  + "writing in the frame is real words.";

/**
 * VERBATIM's opposite number, and the half that never existed.
 *
 * The brief already has a [TEXT] block for a wordless ad, so the art director knows. What
 * was missing is a line on the RENDER prompt, and the render prompt is where the damage was
 * done: the identity lock is prepended after the art director is finished, and on a SaaS
 * account it opened "keep an interface ... its own text ... exactly as shown". Live
 * 2026-08-18 that produced a full storefront — nav bar, headline, button, colour swatches —
 * on an ad the owner had twice asked to carry no text. The scene said nothing about text
 * either way, so nothing contradicted the lock.
 *
 * ⚠️ POSITIVE, and it names an OCCUPANT rather than an absence. "No text anywhere" is read
 * as "text" by a model with no negative prompting (see feedback_image_prompts_positive_and_short),
 * and this line's whole job is to sit next to a sentence that already said the word.
 */
const TEXTLESS =
  "A plain photograph: every surface in the frame is bare, and the picture carries the ad on "
  + "what it shows.";

// A BACKSTOP, not the mechanism. The real rule lives in the brief, where it can stop
// the art director writing "a Meta ads dashboard" in the first place — which is what
// actually put another company's wordmark in a finished ad. This line survives only
// because the downside is a trademark in paid advertising rather than a worse
// picture, so it is worth one sentence of insurance even knowing an appended
// prohibition is the weaker half of the fix.
/**
 * ⚠️ FLIPPED POSITIVE, NOT DELETED — 2026-08-15.
 *
 * This read "No brand name or logo belonging to any company other than this
 * advertiser." Worth keeping in some form: the downside is a trademark in paid
 * advertising rather than an ugly picture. But as written it was a prohibition
 * that NAMES other companies' logos, sitting in the final position, aimed at a
 * model that does not take negatives — the precise construction this file warns
 * about in four other places.
 *
 * The mechanism that actually works is upstream, in [HOW TO WRITE IT], where the
 * rule binds the art director's WRITING and stops "a Meta ads dashboard" being
 * composed in the first place. That is what kept the Meta wordmark out. This line
 * is the backstop, so it says the same thing as a fact about the frame: every
 * mark in it is this advertiser's. Same protection, nothing named to draw.
 */
/**
 * Has the model already worked this string into its own prompt?
 *
 * ⚠️ A pure normalised-substring test is NOT enough, and getting this wrong is what
 * printed headlines twice. The model paraphrases — it writes "Launch in sixty
 * seconds" for "Launch in 60 seconds", or re-orders a clause — the substring match
 * misses, the caller appends the headline a second time, and an image model handed a
 * string twice draws it twice.
 *
 * So: exact containment first (cheap, catches the common case), then a token-coverage
 * fallback. If nearly every word of the needle is somewhere in the prompt, the model
 * has plainly addressed it and re-stating it would be the bug.
 */
const COVERAGE_THRESHOLD = 0.7;

function mentions(haystack, needle) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const hay = norm(haystack);
  const need = norm(needle);
  if (!need) return true;
  if (hay.includes(need)) return true;
  const hayWords = new Set(hay.split(" "));
  const needWords = need.split(" ").filter(Boolean);
  if (!needWords.length) return true;
  const hits = needWords.filter((w) => hayWords.has(w)).length;
  return hits / needWords.length >= COVERAGE_THRESHOLD;
}

/**
 * @param {Object} args
 * @param {string[]} [args.productImageUrls] — the seed photo(s), for vision
 * @param {string|null} [args.headline] — on-image text this ad must carry
 * @param {string[]} [args.callouts]
 * @returns {Promise<{prompt: string}|null>}
 */
export async function artDirectAd({
  product = null,
  business = null,
  angle = null,
  offer = null,
  headline = null,
  callouts = [],
  // ⚠️ WAS `cta`, RENAMED 2026-09-09. A drawn pill in a static image is an interactive
  // element that does not work, which Meta's Nonexistent Functionality policy prohibits,
  // and Meta renders the ad's real call-to-action beneath the picture anyway from
  // `call_to_action_type` — a different field on a different object, untouched here.
  // These words state the fact that removes the last objection instead: the trial length,
  // the card not required, what comes off the price.
  reassurance = null,
  brand = null,
  siblingDirections = [],
  userScene = null,
  cardScene = null,
  cardArgument = null,
  replacingDirection = null,
  replacingFaults = [],
  supportingLine = null,
  assignedDivision = null,
  assignedRegister = null,
  peerRegisters = [],
  productImageUrls = [],
  // A picture whose LOOK the owner wants moved toward. Never an identity lock.
  styleReferenceUrl = null,
  /**
   * ⚠️ A FINISHED PICTURE OF THE OWNER'S THAT GOES ON A SCREEN IN THE FRAME.
   *
   * Distinct from both neighbours and that is the whole reason it exists. A product image is
   * identity-locked as the subject of the ad; a style reference never reaches the image model.
   * This one DOES reach the model, as real pixels, with a stated role of "what the screen is
   * showing" — so an owner can put their own creative on a phone without it being mistaken for
   * the product. See the brief's [A PICTURE OF THE OWNER'S TO PUT ON A SCREEN] block.
   *
   * ⚠️ It deliberately does NOT set hasProductPhoto. That flag decides the opening paragraph,
   * the identity lock, AND the business-type fallback for an advertiser with no industry text
   * — so letting a screen picture flip it would turn a software account into an ecommerce one
   * and hand it the wrong shot menu.
   */
  screenImageUrl = null,
  // The advertiser's own mark: { name, hasArtwork }. Passed straight to the brief so the
  // art director composes a place for it, rather than having it stapled on afterwards.
  brandMark = null,
  // "square" (default) | "vertical" — a video ad's seed frame is 9:16.
  frameShape = "square",
  allowPersonIdentity = true,
  allowTestimonial = true,
  // Whether a shot may assert a credential. Resolved from owner-stated proof points; see
  // the note on buildArtDirectorPrompt's own parameter for why its absence was a bug.
  allowProof = true,
  // The credentials themselves, verbatim, from printableProof(). Supplied rather than
  // requested — the same contract reviewProof has.
  proofPoints = [],
  reviewProof = null,
  // The advertiser's currency, for any price rendered into the frame.
  currency = "USD",
  // ⚠️ `finish` IS GONE as an input — 2026-09-08. It carried the user's explicit pick from
  // the Creative Studio, and that surface is deleted, so every caller passed null. The art
  // director now picks from a menu in the brief and names it back in `finish` below.
  // Position in the set. Rotates the finish's STARTING POINT and the register, so a cohort
  // comes back neither lit identically nor staged identically.
  adIndex = 0,
}) {
  try {
    const hasReference = (productImageUrls || []).filter(Boolean).length > 0;
    // Same inputs buildArtDirectorPrompt resolves it from, so the lock and the
    // register menu can never disagree about what this business sells.
    const businessType = resolveBusinessType({
      industry: business?.industry,
      description: business?.description,
      hasProductPhoto: hasReference,
    });
    /**
     * ⚠️ RESOLVED BEFORE THE BRIEF, BECAUSE THE BRIEF NAMES THEM.
     *
     * This used to be computed after the call, purely to check the finished scene. So the
     * art director was asked for "the figure a bar has reached" with no idea which figures
     * existed, invented one because there were none, and paid a full re-direct call to be
     * told so. Naming them up front is the same move THE MEDIUM block makes, and for the
     * same reason: a shot written to a constraint satisfies it, a shot corrected afterwards
     * argues with it.
     *
     * The list is unchanged, and the checker below still reads this exact one — there is one
     * definition of what this advertiser is allowed to say, used to ask and to verify.
     */
    const allowedFigures = figuresInPrompt(
      headline, reassurance, ...(callouts || []),
      typeof offer === "string" ? offer : JSON.stringify(offer || ""),
      JSON.stringify(product || ""), JSON.stringify(business || ""),
      // Verbatim, owner-stated, and already gated upstream by hasUsableProof.
      ...(Array.isArray(proofPoints) ? proofPoints : [])
        .map((p) => (typeof p === "string" ? p : p?.claim))
        .filter((c) => typeof c === "string" && c.trim()),
      // The customer's own words, plus whatever attribution and rating came with them.
      reviewProof?.quote || "",
      reviewProof?.attribution || "",
      reviewProof?.rating != null ? String(reviewProof.rating) : "",
    );

    const brief = buildArtDirectorPrompt({
      product, business, angle, offer, headline, callouts, reassurance, brand,
      siblingDirections, userScene, cardScene, cardArgument, replacingDirection, replacingFaults, supportingLine, assignedDivision, assignedRegister,
      peerRegisters,
      availableFigures: allowedFigures,
      hasProductPhoto: hasReference,
      hasScreenImage: Boolean(screenImageUrl),
      hasStyleReference: Boolean(styleReferenceUrl),
      brandMark,
      currency,
      frameShape,
      allowPersonIdentity,
      allowTestimonial,
      allowProof,
      proofPoints,
      reviewProof,
      adIndex,
    });

    const content = [{ type: "text", text: brief }];
    for (const url of (productImageUrls || []).filter(Boolean).slice(0, MAX_PRODUCT_IMAGES)) {
      content.push({ type: "image", image: url });
    }
    // ⚠️ BEFORE THE STYLE REFERENCE, because that one owns the "LAST image" ordinal. This
    // block claims its picture by ROLE instead, so it only has to stay out of the one slot
    // the brief names. Both are pushed after the product images either way.
    if (screenImageUrl) content.push({ type: "image", image: screenImageUrl });
    // ⚠️ LAST, because the brief calls it "the LAST image provided". Ordering IS the
    // contract here — put it anywhere else and the model reads the product as the
    // reference and the reference as the product.
    if (styleReferenceUrl) content.push({ type: "image", image: styleReferenceUrl });
    // ⚠️ ONE RETRY, BECAUSE FALLING BACK IS EXPENSIVE IN A WAY THAT DOES NOT LOOK
    // LIKE AN ERROR. A failure here does not lose the ad — it silently produces a
    // TEMPLATE ad, which is a different-looking ad, and in a carousel that lands
    // as one card that does not match its siblings. Measured 2026-08-17: two
    // consecutive four-card builds each had exactly one card fall through, so at
    // four concurrent calls this is routine rather than rare.
    //
    // The retry is for the CALL failing (timeout, transient provider error), which
    // is distinct from the invented-figure re-direction further down: that one
    // re-prompts a successful answer, this one just asks again.
    const askOnce = async () => {
      const call = generateObjectWithFallback("chat", {
        schema: artDirectionSchema,
        messages: [{ role: "user", content }],
        temperature: 0.9,
      });
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("art_director_timeout")), TIMEOUT_MS),
      );
      return Promise.race([call, timeout]);
    };
    let object;
    try {
      ({ object } = await askOnce());
    } catch (err) {
      console.warn(`[artDirectAd] ${err?.message || "call failed"} — asking once more`);
      ({ object } = await askOnce());
    }

    // Policy, applied where a violation costs a trim instead of the whole ad. See LIMITS.
    let written = clamp(object?.image_prompt, LIMITS.image_prompt) || "";

    /**
     * ⚠️ THE EVIDENCE IS THE ONE DECISION NOTHING DOWNSTREAM CAN SHOW YOU.
     *
     * It is returned to the caller, but no caller persists it and no surface reads it back —
     * so while dogfooding, the only way to tell a well-chosen evidence from a lazy one is to
     * squint at the finished picture and guess. That is exactly the position this repo keeps
     * ending up in: a decision made, an outcome visible, and no way to connect the two.
     *
     * One line, on the server, next to the register it was chosen against. Cheap, and it makes
     * the step gradeable while it is new. Log rather than warn: nothing is wrong here.
     */
    if (object?.evidence) {
      console.log(
        `[artDirectAd] ad ${adIndex} evidence: ${String(object.evidence).trim()}`
        + (assignedRegister ? ` (slot: ${assignedRegister})` : "")
        + (object?.finish ? ` (finish: ${object.finish})` : " (finish: unnamed)")
        + (object?.type_setting ? ` (type: ${object.type_setting})` : ""),
      );
    }

    /**
     * ⚠️ THE FIGURE IS INVENTED HERE, NOT BY THE IMAGE MODEL. Live 2026-08-17 a Blot
     * ad rendered a dashboard row reading "CPR: $18.40 ↑". The stored prompt contained
     * that string verbatim — the art director wrote it and the image model rendered
     * exactly what it was told. Checking the finished picture against its own prompt
     * can never catch this: the number is in both.
     *
     * The prompt rule has been rewritten three times (after "ROAS 4.1x / Spend
     * $1,240", after "$4,840 recovered", after it summoned "No figures, no
     * percentages" into a scene) and still misses about one in three interface
     * shots. An unsubstantiated performance figure is a Meta policy problem and a
     * false claim about the advertiser's own results, so it gets checked rather
     * than asked for again.
     *
     * Legitimate figures are the ones the FACTS carried — a price, a guarantee
     * window, an offer term, anything already in the headline or a callout. A
     * figure that appears in the scene and nowhere in the facts was made up.
     */
    /**
     * ⚠️⚠️ THE TWO SOURCES OF TRUE FIGURES WERE MISSING FROM THIS LIST — fixed 2026-09-08.
     *
     * The brief hands the art director a customer's verbatim quote and, now, the owner's
     * verbatim proof points. Both routinely carry numbers, and numbers are the whole reason
     * either format works: "Lost 11 lbs in 6 weeks" converts and "amazing product" does not;
     * "5,450+ businesses" is the ad and "lots of businesses" is nothing.
     *
     * Neither was in `allowedFigures`. So the art director did exactly as instructed, set the
     * quote word for word, and the stripper below classified the customer's own number as
     * invented and cut it out — turning a real testimonial into a vaguer one and, where the
     * figure sat inside quotation marks, deleting the whole clause. The gate meant to stop
     * fabricated claims was corrupting the only claims that were actually substantiated.
     */
    // `allowedFigures` is resolved above, before the brief, because the brief NAMES it.
    const inventedIn = (text) => figuresInPrompt(text).filter((f) => !allowedFigures.includes(f));

    /**
     * ⚠️ ONE RE-DIRECT CARRIES EVERY CORRECTION, BECAUSE THREE COST THREE CALLS.
     *
     * The figure, the mark and the text-state checks each used to detect, re-prompt and
     * re-check on their own, so a shot that tripped all three paid for three full art
     * director calls — the whole brief and every image re-sent each time, to add one
     * sentence. With `draftCreatives` running two attempts per ad on top, worst case was
     * eight calls for ONE picture.
     *
     * Measured on the 2026-09-23 dogfood: 14 Sonnet calls at ~9.3k input tokens each to
     * draft 3 ads, $0.48, with the same input token counts recurring pair for pair. The
     * corrections do not conflict — they name different parts of the frame — so they are
     * asked for together and the answer is taken when it is strictly better.
     *
     * The deterministic repairs below are unchanged and still run on whatever survives.
     * They are the net; this is only the ask.
     */
    const CORRECTIONS = {
      // Positive, and it never repeats the offending number: naming it would hand it
      // straight back. Says what the interface DOES show, matching the art-director
      // rule's own phrasing.
      figures: "Every figure in the frame is one of the advertiser's own facts given above. "
        + "Where those facts carry no number, the interface carries its meaning in words and "
        + "shapes instead: a status pill, a step name, a bar filled part-way, a chart whose "
        + "bars carry the meaning by their height.",
      // Positive and specific: says where the mark GOES, never where it went. Naming the
      // wrong corner is how the last two versions of this rule handed the mistake back.
      mark: "The old way is the LEFT half and the product is the RIGHT half. The advertiser's "
        + "mark and name sit on the right half, so the ad signs the side it is arguing for.",
      // Positive and concrete. Naming the banned word here would put it back into the
      // context that produced it.
      textState: "Where a line of type is not meant to be read, describe the MARK rather than "
        + "the state: an even grey rule the width of that line, a soft band of tone, a field of "
        + "fine texture. Every word you do quote is a word that gets drawn.",
    };

    const faultsOf = (text) => [
      inventedIn(text).length ? "figures" : null,
      markOnLosingHalf(text, assignedRegister) ? "mark" : null,
      namesTextState(text) ? "textState" : null,
    ].filter(Boolean);

    let faults = written ? faultsOf(written) : [];
    if (written && faults.length) {
      console.warn(`[artDirectAd] re-directing once for: ${faults.join(", ")}`);
      try {
        const retry = await Promise.race([
          generateObjectWithFallback("chat", {
            schema: artDirectionSchema,
            messages: [{
              role: "user",
              content: [...content, {
                type: "text",
                text: `Write the shot again. ${faults.map((f) => CORRECTIONS[f]).join(" ")}`,
              }],
            }],
            temperature: 0.9,
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("art_director_timeout")), TIMEOUT_MS)),
        ]);
        const second = typeof retry?.object?.image_prompt === "string" ? retry.object.image_prompt.trim() : "";
        // ⚠️ STRICTLY BETTER, OR KEEP THE FIRST. Each chain used to accept the second
        // answer whenever ITS OWN fault was gone, which let a retry that fixed the mark
        // and invented a figure through. Fewer faults, and no kind that was not already
        // there.
        if (second) {
          const secondFaults = faultsOf(second);
          if (secondFaults.length < faults.length && secondFaults.every((f) => faults.includes(f))) {
            written = second;
            faults = secondFaults;
          }
        }
      } catch (err) {
        console.warn("[artDirectAd] re-direction failed:", err?.message);
      }
    }

    let invented = inventedIn(written);
    // ⚠️ STILL WRONG AFTER A RETRY → TAKE THE NUMBER OUT. The label survives and the
    // shot stays intact; "CPR: $18.40" becomes "CPR:", which is exactly what the rule
    // asks for (a real screenshot with the customer's data left out). A slightly bare
    // row is a cosmetic cost. Shipping a figure nobody can stand behind is not.
    if (written && invented.length) {
      // ⚠️ TAKE THE UNIT WITH THE NUMBER. Removing the figure alone leaves whatever
      // qualified it — "$59 / month" becomes "/ month", a dangling unit that reads
      // as a worse defect than the one being repaired, and shipped exactly that on
      // 2026-08-17. A price is almost always followed by its period or its unit, so
      // the removal has to take the phrase, not the token.
      for (const fig of invented) {
        const esc = fig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        written = written.replace(
          new RegExp(`${esc}\\s*(?:\\/\\s*\\w+|per\\s+\\w+|a\\s+month|each|\\/mo\\b)?`, "gi"),
          "",
        );
      }
      // ⚠️ ONLY A CLOSING QUOTE LOSES ITS SPACE. Collapsing whitespace before any
      // quote also welds `reading "Learning"` into `reading"Learning"`, mangling
      // every quoted UI string in the scene rather than the one row being repaired.
      // A closing quote is the one not followed by an alphanumeric.
      written = written
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\s+"(?![A-Za-z0-9])/g, '"')
        .replace(/\s+([,.])/g, "$1")
        .trim();
      // ⚠️⚠️ AN EMPTIED QUOTE IS A BLANK CHEQUE, AND THE MODEL CASHES IT.
      //
      // Stripping the figure out of `a cost line reading "$4.10"` leaves `a cost
      // line reading ""` — a labelled slot with nothing in it. That is not a
      // repaired scene, it is an instruction to invent, and the render takes it:
      // dogfooded 2026-08-17, this exact scene came back showing "$2,150" and
      // "300% ROAS", performance claims for a product that has never run an ad.
      // The strip meant to remove one unsupported number and instead commissioned
      // two worse ones.
      //
      // So an emptied quote takes its whole clause with it. The clause is the run
      // of words back to the previous comma or sentence start — "a cost line
      // reading" is meaningless without its value, and the surrounding scene reads
      // perfectly well one row shorter.
      written = written
        .replace(/(?:^|,)\s*[^,.]*?""/g, (m) => (m.startsWith(",") ? "," : ""))
        .replace(/,\s*,/g, ",")
        .replace(/,\s*([.])/g, "$1")
        .replace(/\s{2,}/g, " ")
        .replace(/^\s*,\s*/, "")
        .trim();
      console.warn(`[artDirectAd] stripped invented figure(s) after retry: ${invented.join(", ")}`);
    }

    /**
     * ⚠️⚠️ THE MARK ON THE OLD WAY'S HALF, AND THIS IS THE THIRD FIX FOR IT.
     *
     * A before/after frame argues by contrast, so which half the advertiser's mark
     * stands on IS the argument. Put it on the losing half and the ad says the
     * advertiser is the old way. The register has carried that rule in words since
     * 2026-08-17 ("the advertiser's name and mark belong to the product's half
     * alone") and on 2026-08-19 the scene still closed "Blot logo small in the
     * bottom-left corner" under a half headed "By hand". The render obeyed.
     *
     * No validity gate can catch it: every glyph is perfect and the composition is
     * handsome. It is the CLAIM that is backwards, which also makes it the failure a
     * human reviewer is likeliest to approve. Same family as the invented founder.
     *
     * Enforced here in the same detect → re-direct once → correct shape the figure
     * chain above uses, and the correction is deterministic because a mark has only
     * two sides it can be on.
     */
    // Survived the retry, or the retry never ran. Moving it is safe where rewriting a
    // figure was not: only the clause naming the mark changes, and there is exactly
    // one other side for it to go to.
    if (markOnLosingHalf(written, assignedRegister)) {
      written = moveMarkToProductHalf(written);
      console.warn("[artDirectAd] moved the mark onto the product's half after retry");
    }
    /**
     * ⚠️ A SCENE THAT NAMES A TEXT STATE GETS THE STATE LETTERED INTO THE FRAME.
     *
     * The brief asked for type that is texture rather than content to be described
     * as reading "illegible". The scene for ad 1 on 2026-09-10 said "a short
     * illegible headline above it" and the render came back carrying the literal
     * words "Ellegible headline with a coffee butrmu tare." — a shipped ad, for an
     * ads product. Same family as "Progress bar" and "Campaign name" before it: the
     * model cannot tell a word describing an area from a word to letter into it.
     *
     * The brief now describes the mark instead of naming the state, and this is the
     * net under that, in the same detect → re-direct once → deterministic fix shape
     * the mark chain above uses. Quoted strings are skipped, so a brand that
     * genuinely wants the word on the frame still gets it.
     */
    // Survived the retry, or the retry never ran. Safe to do deterministically: it
    // deletes a modifier and appends what to draw, so the phrase stays grammatical.
    if (namesTextState(written)) {
      written = stripTextState(written);
      console.warn("[artDirectAd] stripped the text-state word after retry");
    }
    // Distinct from the catch below: the call SUCCEEDED and came back empty.
    // Both end in the template, so without saying which, the two are
    // indistinguishable after the fact.
    if (!written) {
      console.warn("[artDirectAd] returned an empty prompt, falling back to template");
      return null;
    }

    // The identity lock is prepended ONLY when a real reference image is going to the
    // model, because that is the one case with something to protect. With no photo
    // there is nothing to lock and nothing to say: the scene already names its own
    // subject, chosen under [THE MEDIUM]. Adding a second subject rule here is what
    // buried the interface behind a person at a desk.
    const parts = hasReference ? [identityLock(businessType), written] : [written];

    // Guard, not a rewrite: only speak up about text the model actually dropped.
    const missing = [];
    if (headline && !mentions(written, headline)) missing.push(`the headline "${headline}"`);
    for (const c of (callouts || []).filter(Boolean).slice(0, 2)) {
      if (!mentions(written, c)) missing.push(`a small callout label reading "${c}"`);
    }
    // ⚠️ THE REPAIR LINE ITSELF USED TO SAY "a rounded pill button reading ..." — so the
    // one path that fires when the model DROPPED the words put the dead button back.
    if (reassurance && !mentions(written, reassurance)) {
      missing.push(`a small line of fine print reading "${reassurance}"`);
    }
    if (missing.length) {
      parts.push(`Include ${missing.join(" and ")}, placed where it fits the composition.`);
    }
    if (headline || reassurance || (callouts || []).length) parts.push(VERBATIM);
    else parts.push(TEXTLESS);

    // Applies to every ad, text or not: a competitor logo can turn up in a
    // wordless frame just as easily.
    parts.push(FRAME_EXCLUSIONS);

    // Framing and output format only. The MEDIUM (photographic vs designed, how much
    // interface, how close) is stated in the brief above instead, so the scene is
    // written to it rather than being argued with afterwards.
    parts.push(craftTail(frameShape));
    return {
      prompt: parts.join(" "),
      summary: clamp(object?.direction_summary, LIMITS.direction_summary),
      // The owner's plain-language line. See `looks_like`.
      looksLike: clampSentence(object?.looks_like, LIMITS.looks_like),
      // The shot, for a video ad. Null for a still, which has nothing to move.
      motion: clamp(object?.motion, LIMITS.motion),
      /**
       * ⚠️ MATCHED BACK TO THE MENU, never taken as written. The field is a string so a
       * paraphrase cannot fail the whole object and lose the ad; this is where the
       * paraphrase is turned back into one of the six. An answer nothing matches falls to
       * the division this ad was assigned, which always names a picture — so there is no
       * path here that ends in a frame with nothing in it.
       */
      frame: matchDivision(object?.frame) || assignedDivision || FRAME_DIVISIONS[0],
      // ⚠️ RETURNED SO THE DECISION IS INSPECTABLE. The whole point of naming the evidence is
      // that it is a decision rather than an accident, and a decision nobody can read is one
      // nobody can grade. Callers may ignore it; what matters is that it is not swallowed.
      evidence: clamp(object?.evidence, LIMITS.evidence),
      // Which light it chose. Null when it named none or named something off-menu — the scene
      // is still written to whatever it used, so this records the decision rather than
      // steering the render.
      finish: knownFinish(object?.finish),
      typeSetting: clamp(object?.type_setting, LIMITS.type_setting),
    };
  } catch (err) {
    console.warn("[artDirectAd] failed, falling back to template:", err?.message);
    return null;
  }
}
