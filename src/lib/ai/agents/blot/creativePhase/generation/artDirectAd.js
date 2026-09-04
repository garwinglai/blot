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
// One definition of "whose mark is in this frame", shared with the template
// fallback — which had none, and invented a logo when the art director failed.
import { FRAME_EXCLUSIONS } from "@/lib/ads/creative/brandIdentityTail";
import { resolveBusinessType, subjectVocabularyFor } from "./businessTypeRegisters";
import { figuresInPrompt } from "./renderCreativeChecked";
import { markOnLosingHalf, moveMarkToProductHalf } from "@/lib/ads/creative/markOnLosingHalf";

const TIMEOUT_MS = 30000;
const MAX_PRODUCT_IMAGES = 2;

// One field. The art director's job is to write a prompt, not to fill in a form —
// every extra required field is another thing it optimizes for instead of the shot.
export const artDirectionSchema = z.object({
  // Generous on purpose. A tight cap here does not produce a shorter prompt, it
  // fails the WHOLE object and loses the ad — which is exactly what happened when
  // the brief grew to include the brand palette, the register menu and a CTA.
  image_prompt: z
    .string()
    .min(40)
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
    .max(1200)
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
  direction_summary: z
    .string()
    .max(240)
    .optional()
    .describe(
      "This shot in one short line, naming the composition, the setting, the text treatment AND "
      + "where that text sits, so the NEXT ad can avoid repeating any of them. E.g. \"overhead "
      + 'flat-lay on pale tile, blunt stat floating low" or "before/after split in a hallway, '
      + 'split labels on each side, no bar".',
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
    .max(300)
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
  cta = null,
  brand = null,
  siblingDirections = [],
  userScene = null,
  cardScene = null,
  cardArgument = null,
  replacingDirection = null,
  assignedRegister = null,
  peerRegisters = [],
  productImageUrls = [],
  // The advertiser's own mark: { name, hasArtwork }. Passed straight to the brief so the
  // art director composes a place for it, rather than having it stapled on afterwards.
  brandMark = null,
  // "square" (default) | "vertical" — a video ad's seed frame is 9:16.
  frameShape = "square",
  allowPersonIdentity = true,
  allowTestimonial = true,
  reviewProof = null,
  // The advertiser's currency, for any price rendered into the frame.
  currency = "USD",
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
    const brief = buildArtDirectorPrompt({
      product, business, angle, offer, headline, callouts, cta, brand,
      siblingDirections, userScene, cardScene, cardArgument, replacingDirection, assignedRegister,
      peerRegisters,
      hasProductPhoto: hasReference,
      brandMark,
      currency,
      frameShape,
      allowPersonIdentity,
      allowTestimonial,
      reviewProof,
    });

    const content = [{ type: "text", text: brief }];
    for (const url of (productImageUrls || []).filter(Boolean).slice(0, MAX_PRODUCT_IMAGES)) {
      content.push({ type: "image", image: url });
    }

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

    let written = typeof object?.image_prompt === "string" ? object.image_prompt.trim() : "";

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
    const allowedFigures = figuresInPrompt(
      headline, cta, ...(callouts || []),
      typeof offer === "string" ? offer : JSON.stringify(offer || ""),
      JSON.stringify(product || ""), JSON.stringify(business || ""),
    );
    const inventedIn = (text) => figuresInPrompt(text).filter((f) => !allowedFigures.includes(f));

    let invented = inventedIn(written);
    if (written && invented.length) {
      console.warn(`[artDirectAd] invented figure(s) ${invented.join(", ")} — re-directing once`);
      try {
        const retry = await Promise.race([
          generateObjectWithFallback("chat", {
            schema: artDirectionSchema,
            messages: [{
              role: "user",
              content: [...content, {
                type: "text",
                // Positive, and it never repeats the offending number: naming it
                // would hand it straight back. Says what the interface DOES show,
                // matching the art-director rule's own phrasing.
                text: "Write the shot again. Every figure in the frame is one of the advertiser's own "
                  + "facts given above. Where those facts carry no number, the interface carries its "
                  + "meaning in words and shapes instead: a status pill, a step name, a bar filled "
                  + "part-way, a chart whose bars carry the meaning by their height.",
              }],
            }],
            temperature: 0.9,
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("art_director_timeout")), TIMEOUT_MS)),
        ]);
        const second = typeof retry?.object?.image_prompt === "string" ? retry.object.image_prompt.trim() : "";
        if (second && inventedIn(second).length === 0) {
          written = second;
          invented = [];
        }
      } catch (err) {
        console.warn("[artDirectAd] figure re-direction failed:", err?.message);
      }
    }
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
    if (markOnLosingHalf(written, assignedRegister)) {
      console.warn("[artDirectAd] mark landed on the old way's half — re-directing once");
      try {
        const retry = await Promise.race([
          generateObjectWithFallback("chat", {
            schema: artDirectionSchema,
            messages: [{
              role: "user",
              content: [...content, {
                type: "text",
                // Positive and specific: says where the mark GOES, never where it went.
                // Naming the wrong corner is how the last two versions of this rule
                // handed the mistake straight back.
                text: "Write the shot again. The old way is the LEFT half and the product is the "
                  + "RIGHT half. The advertiser's mark and name sit on the right half, so the ad "
                  + "signs the side it is arguing for.",
              }],
            }],
            temperature: 0.9,
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("art_director_timeout")), TIMEOUT_MS)),
        ]);
        const second = typeof retry?.object?.image_prompt === "string" ? retry.object.image_prompt.trim() : "";
        if (second && !markOnLosingHalf(second, assignedRegister)) written = second;
      } catch (err) {
        console.warn("[artDirectAd] mark re-direction failed:", err?.message);
      }
    }
    // Survived the retry, or the retry never ran. Moving it is safe where rewriting a
    // figure was not: only the clause naming the mark changes, and there is exactly
    // one other side for it to go to.
    if (markOnLosingHalf(written, assignedRegister)) {
      written = moveMarkToProductHalf(written);
      console.warn("[artDirectAd] moved the mark onto the product's half after retry");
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
    if (cta && !mentions(written, cta)) missing.push(`a rounded pill button reading "${cta}"`);
    if (missing.length) {
      parts.push(`Include ${missing.join(" and ")}, placed where it fits the composition.`);
    }
    if (headline || cta || (callouts || []).length) parts.push(VERBATIM);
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
      summary: (object?.direction_summary || "").trim() || null,
      // The shot, for a video ad. Null for a still, which has nothing to move.
      motion: (object?.motion || "").trim() || null,
    };
  } catch (err) {
    console.warn("[artDirectAd] failed, falling back to template:", err?.message);
    return null;
  }
}
