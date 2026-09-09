/**
 * The brief we hand an LLM that is asked to ART DIRECT one ad — i.e. to write
 * the image-generation prompt itself, instead of us assembling one from parts.
 *
 * Why this exists: the template path grew to ~194 words of stacked clauses
 * (identity lock, posing, grounding, category, angle, a staging technique picked
 * by `adIndex % 4`, a layout picked by `adIndex % 5`, then the text rules) and
 * said nothing at all about craft. A modulo was choosing whether an ad was a
 * before/after or a lifestyle shot. That is a creative decision, and it belongs
 * to a model that can see the product.
 *
 * What is NOT delegated (see artDirectAd.js): the identity lock and the verbatim
 * text strings stay deterministic. Those are the two things that must not drift.
 *
 * Note the prior art this deliberately does NOT repeat. angleDirection.js records
 * that an earlier version had ONE call see every angle at once and write a scene
 * for each — that anchored, and every ad came back the same flat shot. So this is
 * ONE call PER AD, and the siblings appear only as a short "already taken" list
 * to steer away from, never as scenes to balance against.
 *
 * Pure — no IO, fully unit-testable.
 */

import { formatMoney } from "@/lib/utils/money";
import {
  resolveBusinessType,
  registersForBusinessType,
  registerNamesForBusinessType,
  CRAFT_BY_TYPE,
  ECOMMERCE_REGISTERS,
} from "./businessTypeRegisters";
import {
  AWARENESS_GUIDANCE,
  AWARENESS_CHROME,
  OVERLAY_TREATMENTS,
  OVERLAY_PLACEMENTS,
} from "./frameworks";

const MAX_DESCRIPTION_CHARS = 200;

// A sticker treatment works on "25% OFF" and falls apart on "Designed to live in
// your home." — the layout has to follow the length of the string, not the other
// way round. This is the one thing about type we state as a rule, because it is a
// typographic fact, not a creative preference.
const SHORT_TEXT_WORDS = 4;

function line(label, value) {
  const v = typeof value === "string" ? value.trim() : "";
  return v ? `${label}: ${v}` : null;
}

/**
 * Cents → the way an ad writes a price. Whole units stay whole ("$59"/"€49",
 * never "$59.00") because that is how a price renders in a frame. Null for
 * anything that isn't a real positive amount, so `line()` drops it rather than
 * putting "Price: $0" in front of a model told to show the advertiser's own
 * numbers.
 *
 * ⚠️ THIS PRINTED A DOLLAR SIGN ONTO THE PICTURE. The price here goes into the
 * image brief and is rendered into the frame, so a German advertiser's €49
 * product shipped an ad reading "$59"-style dollars — a deliverable they could
 * not use. `currency` comes from ctx.market.
 */
function formatPrice(cents, currency = "USD") {
  if (!Number.isFinite(cents) || cents <= 0) return null;
  return formatMoney(cents, currency, { precision: "auto" });
}

// Brand colors come out of the scraper shaped { primary: [{hex}], secondary: [{hex}] }
// but a plain array of hex strings shows up too. Flatten either into hex strings.
export function hexes(colors) {
  return splitPalette(colors).all;
}

/** Roles that name the surface a page sits on rather than a brand accent. */
const GROUND_ROLES = new Set(["neutral", "ground", "background", "surface"]);

/**
 * The palette, split by what each colour is FOR.
 *
 * ⚠️ THE ROLE SURVIVED TWO LAYERS AND DIED HERE. brand_colors is stored as
 * `{ primary: [...], secondary: [...], neutral: [...] }` and normalizeColors keeps
 * the role on every entry — then this function walked the objects, pushed the hex,
 * and returned an unordered list. The art director was handed "Colors: #F4A798,
 * #795DA5" with nothing to say which was an accent and which was a ground.
 *
 * Two saturated hexes and no ground reads as "the brand IS these two colours", so
 * that is what got painted: live 2026-08-19, a white-site SaaS brand shipped one ad
 * on a full-frame violet field and another edge to edge in salmon. The rule saying
 * accents carry the type and the ground is free was already in the brief; it had
 * nothing to point at.
 */
export function splitPalette(colors) {
  const accents = [];
  const ground = [];
  const take = (v, role) => {
    if (!v) return;
    const bucket = GROUND_ROLES.has(String(role || "").toLowerCase()) ? ground : accents;
    if (typeof v === "string" && /^#?[0-9a-f]{3,8}$/i.test(v.trim())) bucket.push(v.trim());
    else if (typeof v === "object") {
      // An entry keeps its own role when it has one — normalizeColors stamps it —
      // and otherwise inherits the key it was filed under.
      if (typeof v.hex === "string") {
        const own = GROUND_ROLES.has(String(v.role || "").toLowerCase()) ? ground : bucket;
        own.push(v.hex.trim());
      } else Object.entries(v).forEach(([k, val]) => take(val, role || k));
    }
  };
  (Array.isArray(colors) ? colors : [colors]).forEach((c) => take(c, c?.role));
  const dedupe = (list) => [...new Set(list)];
  return {
    accents: dedupe(accents).slice(0, 4),
    ground: dedupe(ground).slice(0, 2),
    all: dedupe([...accents, ...ground]).slice(0, 4),
  };
}

// How the picture DRAMATIZES the claim. This is the menu version of what used to
// be AD_TECHNIQUES — a rotation keyed on adIndex, which was crude but guaranteed
// every set contained an ad that argued something. Handing the choice to the model
// without this menu, it defaulted to the laziest shot that satisfies "graphic and
// high contrast": the product alone on a coloured sweep, no scene, no argument.
//
// Scene-based options come FIRST on purpose. The list is read as a ranking whether
// or not it is meant as one, and the packshot belongs at the bottom.
// The ecommerce menu, re-exported under its historical name. It used to be a
// SECOND, byte-identical copy of ECOMMERCE_REGISTERS living here — which is exactly
// the drift businessTypeRegisters was created to prevent, and it is how the
// business-typed menu ended up being overridden by a hardcoded ecommerce rotation.
// One list, one home.
export const REGISTERS = ECOMMERCE_REGISTERS;

// The register names alone, for surfacing to the USER when Blot asks how they
// want an ad redrawn. Kinds of shot are the vocabulary of the redraw, and until
// this was exported the only way to learn it was to already know it: the ask
// said "a different setting, a mood", which never hints that "make it a
// before/after" is a thing you can say.
//
// Derived from the same list the art director reads, so the menu a user is
// offered can never drift from the menu the model picks from. The packshot is
// dropped: it is the deliberate exception down there, not something to suggest.
/**
 * Which register this ad leads with, rotated by its position in the set.
 *
 * The set-level spread was guidance and nothing else ("a set should spread across
 * several"), so four ads for one product converged on whichever register read
 * most obvious and came back as four versions of the same shot. Sibling summaries
 * can't fix that alone: the boxes generate concurrently, so ad 2's brief is
 * written before ad 1 has produced anything to avoid.
 *
 * A rotation is deterministic and free. It is a STARTING POINT, not the lock the
 * old adIndex % 4 template was — forcing a register is how every ad became a
 * studio packshot. The packshot is excluded for the same reason it sits last in
 * the menu.
 *
 * ⚠️ businessType is NOT optional in practice. The rotation must draw from the same
 * menu the brief shows the model, or the ad is told to start from a shot that isn't
 * on its list — which is what made every SaaS set come back as "person overwhelmed
 * at a desk" then "before/after split", the first two ECOMMERCE registers, no
 * matter what the angle was. It defaults to ecommerce only so an old caller
 * degrades to previous behavior instead of crashing.
 */
export function registerForAdIndex(adIndex, businessType = "ecommerce", opts) {
  // ⚠️ opts carries allowPersonIdentity. The rotation MUST filter the same way the
  // menu does: assign a register the brief no longer lists and the ad is told to
  // start from a shot that is not on its list — the exact failure that made every
  // SaaS set come back as the first two ECOMMERCE registers.
  const names = registerNamesForBusinessType(businessType, opts);
  const i = Number.isInteger(adIndex) ? Math.abs(adIndex) : 0;
  return names[i % names.length];
}

export const REGISTER_NAMES = registerNamesForBusinessType("ecommerce");

/**
 * @param {Object} args
 * @param {Object} [args.product]   — { title, description }
 * @param {Object} [args.business]  — { industry, audience }
 * @param {Object} [args.angle]     — { label, hook, buyer_reason }
 * @param {string|null} [args.offer]
 * @param {string|null} [args.headline]  — on-image text, if this ad carries any
 * @param {string[]} [args.callouts]     — short benefit labels, if any
 * @param {string[]} [args.siblingDirections] — one-line summaries of the other ads
 * @param {string|null} [args.userScene] — the user's OWN art direction, verbatim.
 *        Present on the chat path when they asked for something specific ("on a
 *        marble counter at sunset"). It is a lock, not a suggestion.
 * @param {string|null} [args.replacingDirection] — a description of the shot this
 *        redraw is REPLACING. The single strongest anti-repetition signal there
 *        is: without it a redraw re-runs an identical brief and lands on the
 *        same idea every time.
 * @param {string|null} [args.cardScene] — this card's ROLE in a carousel story
 *        (card 1 stops the scroll, card 2 shows the problem, ...). Every card in
 *        a carousel shares one angle and one product, so without it the whole
 *        set gets an identical brief and comes back as five takes of one shot.
 * @returns {string}
 */
export function buildArtDirectorPrompt({
  product = null,
  // Which currency the price on this ad is in. From ctx.market.
  currency = "USD",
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
  /**
   * ⚠️ THE SHAPE OF THE FRAME. "square" (default), "portrait" or "vertical" — see
   * frameShapeFor in lib/ads/creative/aspectRatio, which maps the render's ratio onto
   * these three words.
   *
   * This brief said "ONE square Meta feed ad" unconditionally, but a VIDEO ad's seed
   * frame is generated at 9:16 — so on the campaign path the art director was composing
   * for a square and the render handed back a tall frame. Seen live: the drafted scene
   * literally said "the square frame" and "Square-format photorealistic scene" while the
   * clip came out 716x1284, which leaves the subject floating with dead wall above and
   * dead floor below.
   *
   * Defaults to square so every existing image caller is untouched.
   */
  frameShape = "square",
  // Whether a real product photo goes to the image model with this prompt.
  // Defaults true so every existing caller keeps the behavior it has today.
  hasProductPhoto = true,
  // ⚠️ THE ADVERTISER'S OWN MARK. `hasArtwork` true means the real logo file is going to
  // the image model as the LAST reference; false means the name gets set as plain type.
  // An INPUT, not an append: the text budget below declares itself the complete set of
  // words in the frame, so a mark bolted on afterwards is a rule arguing with a rule.
  brandMark = null,
  /**
   * ⚠️ Whether a shot may claim a human IS this business. False when the advertiser
   * has no photo of a real person and has not agreed we may generate one — see
   * lib/ads/creative/resolvePeopleSource. It removes those registers from the MENU
   * rather than adding a rule about them, because the rule already existed as prose
   * ("never invent a founder") and was compressed away.
   */
  allowPersonIdentity = true,
  allowTestimonial = true,
  reviewProof = null,
} = {}) {
  // Awareness decides what the picture has to accomplish before it can sell
  // anything: a reader who doesn't know the problem exists cannot be closed by a
  // price. It is the single most useful fact here, so it goes in as guidance
  // rather than a bare label.
  const stage = angle?.awareness || angle?.awareness_level || null;
  const facts = [
    // WHAT IS BEING ADVERTISED, always — the single most important fact and, until
    // now, the one most likely to be missing. `product` is derived from the seed
    // PHOTO upstream, so a business with nothing to photograph passed product:null
    // and these two lines vanished: the art director knew only "Technology & SaaS"
    // and an angle label. That is why productless ads could not say what they were
    // selling — a guarantee ad said "6-month money-back guarantee" four different
    // ways and never once said the company's name or what it does. A reader who has
    // never heard of this business has to learn what it IS from the picture.
    line("Advertiser", business?.name),
    line("Product", product?.title),
    line("What it is", (product?.description || "").slice(0, MAX_DESCRIPTION_CHARS)),
    // THE ONE FIGURE WE ALWAYS HAVE. The rule below says to show the advertiser's own
    // numbers and nothing else, which is empty advice if none ever arrives — and until
    // today none did: ctx.product carried price_cents and this brief never asked for it.
    // A pricing card that reads the real $59 is the whole point of preferring real ones.
    line("Price", formatPrice(product?.price_cents, currency)),
    line("Category", business?.industry),
    line("Who buys it", business?.audience),
    line("This ad's angle", angle?.label),
    line("The hook the copy leads with", angle?.hook),
    line("Why this buyer acts", angle?.buyer_reason),
    stage ? `Reader already knows: ${stage} — ${AWARENESS_GUIDANCE[stage] || ""}` : null,
    line("Live offer", offer),
  ].filter(Boolean);

  const text = [];
  if (headline) text.push(`  headline: "${headline}"`);
  callouts.filter(Boolean).slice(0, 2).forEach((c) => text.push(`  callout: "${c}"`));
  if (cta) text.push(`  button: "${cta}"`);

  // With a photo, the model sees the product and the prompt only has to direct
  // the shot. Without one, the same prompt is ALL the image model will ever get,
  // so the brief has to say what the subject is as well as how it is shot.
  // Everything below this line (angle, awareness, offer, text, brand, what siblings
  // took) is identical either way: those are what make an ad an ad, and they do not
  // depend on a photograph existing.
  //
  // ⚠️ The productless opening used to end with "Do NOT invent and centre a product
  // you have never seen (a box, a bottle, a device, a fake app screen)" — and for
  // software that last item is a flat contradiction of [THE MEDIUM] below, which asks
  // for exactly one panel of interface. Same failure as every other appended
  // prohibition in this pipeline, just earlier in the file. What the frame should
  // contain is [THE MEDIUM]'s job for every business type; this paragraph only has to
  // explain that no pixels are coming and where the subject comes from.
  // Vertical is a different composition, not a crop of a square one: the subject sits in
  // the middle band because Reels UI covers the top 14% and bottom 35%.
  // ⚠️ Asking for the field in the SCHEMA is not asking for it in the BRIEF. An optional
  // field the brief never mentions comes back empty about as often as not, and an empty
  // `motion` is precisely the failure this exists to fix: the clip performs a camera move
  // because it was given no action to perform.
  const motionAsk = frameShape === "vertical"
    ? "\n\nTHIS IS A VIDEO AD, so fill in `motion` as well as the image prompt: the ONE "
      + "continuous action the five-second clip shows, action first, naming the subject that "
      + "moves and what it does. The image prompt describes the FRAME; `motion` describes what "
      + "HAPPENS in it. A clip where nothing happens is the commonest way a video ad fails — a "
      + "beautiful static scene with a slow camera drift sells nothing."
    : "";
  const frameLine = frameShape === "vertical"
    ? "ONE VERTICAL 9:16 Meta Reels ad. Compose for a tall frame — the subject fills the "
      + "middle band, with nothing important in the top 14% or bottom 35% where the app's "
      // ⚠️ NO "do not describe a square" here, however tempting. A named prohibition
      // summons the thing in these prompts — the same failure as every other appended
      // negative in this file. Stating the tall composition positively is the whole job.
      + "own interface sits. Fill the height: floor-to-ceiling depth, the subject large."
    : frameShape === "portrait"
      ? "ONE PORTRAIT 4:5 Meta feed ad. Compose for a frame taller than it is wide — the "
        + "subject fills the height and the type sits in the band above or below it, both "
        + "large. Use the extra height: a standing figure head to foot, a tall product "
        + "front on, a room with depth from floor to ceiling."
      : "ONE square Meta feed ad.";

  const opening = hasProductPhoto
    ? "You are an art director for direct-response social ads. Write the image-generation "
      + `prompt for ${frameLine} You can see the real product photo attached — `
      + "that photo IS the product and will be fed to the image model alongside your prompt."
    // ⚠️ THE SUBJECT IS [THE MEDIUM]'S CALL. This used to offer "the person, the moment,
    // the place, the before-and-after" FIRST and only then defer to [THE MEDIUM], so for
    // software the art director wrote a person at a cluttered desk and demoted the
    // interface to a laptop screen too small to read — the ad argued nothing and showed
    // nothing. Listing a situation first reads as permission to make it the subject.
    // The situation is the SETTING the subject sits in; it is not an alternative to it.
    : "You are an art director for direct-response social ads. Write the image-generation "
      + `prompt for ${frameLine} There is NO product photo — your prompt is the `
      + "only thing the image model will receive, so it must describe the whole frame: the "
      + "subject, the setting, the light, the composition. [THE MEDIUM] below names what "
      + "the SUBJECT has to be for this business, and that is not negotiable: build the "
      + "frame around it. The angle's situation — the person, the moment, the place, the "
      + "before-and-after — is the setting you place that subject in and the mood you light "
      + "it with, never a replacement for it. If you find yourself putting a person at the "
      + "centre and the thing being sold in the background, you have it backwards.";

  const parts = [
    opening,
    "",
    "[THE AD]",
    facts.join("\n"),
  ];

  if (text.length) {
    // Length dictates treatment. A sticker carries "25% OFF"; it cannot carry a
    // sentence, which is how "Designed to live in your home." ended up stacked and
    // unreadable in an outlined sticker.
    const headlineWords = headline ? headline.trim().split(/\s+/).length : 0;
    // This used to say a longer headline "needs a banner, a solid block, or a
    // clean lockup", which is why every ad came back as a bar: the brief pass
    // writes phrases, so the rule fired almost every time. Length constrains how
    // the words are SET, not what shape holds them — a phrase reads fine on
    // staggered highlight blocks, a floating plate, or bare on negative space.
    const lengthNote = headlineWords > SHORT_TEXT_WORDS
      // ⚠️ NO LINE COUNT. on_image_text lost its 60-character cap 2026-08-19, so a
      // headline can now be a full sentence with its condition attached, and "two or
      // three lines" would have squeezed exactly the lines the cap used to reject.
      ? "The headline is a full phrase, so give it room and let it break across as many lines "
        + "as it needs. Anything that can hold multiple lines works — staggered highlight blocks, a "
        + "floating plate, a caption, bare type on negative space, a bar. Avoid only the "
        + "treatments built for 1-3 word punches: a burst or a small badge."
      : "The headline is short, so the punchy treatments are all on the table — a burst, a "
        + "stat set enormous, a corner tag — as well as anything above.";
    parts.push(
      "",
      "[TEXT THAT MUST APPEAR IN THE IMAGE — AND NOTHING ELSE]",
      text.join("\n"),
      "Quote each string EXACTLY as written above. Decide where each sits and how it is set, and "
      + "say it precisely.",
      // ⚠️ THE TEXT BUDGET. This list used to be a floor with no ceiling: "text
      // that must appear" with nothing said about text that must not. So the art
      // director added its own. A real guarantee ad came back saying the same thing
      // FOUR times — a "6-MONTH REFUND / NO QUESTIONS ASKED" burst, a card reading
      // "Guarantee Active: 6 Months", the headline "6-month money-back guarantee",
      // and a "START RISK-FREE" button — and in all that type it never once said
      // the company's name or what the product does. Every invented label spends
      // the same scarce attention the headline needs, and a second phrasing of the
      // claim buys nothing.
      "These strings are the COMPLETE set of designed ad text. Do NOT add a badge, burst, sticker, "
      + "banner, caption or label of your own, and above all do not restate the headline's idea in "
      + "a second piece of type — one claim, said once, is what makes it land.",
      // The other half of the same problem: words that are part of the DEPICTED
      // WORLD (a screen, a notebook, a sign) are not free either. They are where the
      // ad can show what the product actually is, which is the job the invented
      // badges were failing to do.
      // ⚠️ THE WIREFRAME-LABEL LEAK. Naming a UI part in the scene gets the NAME
      // drawn: a Blot ad came back with a purple bar under the literal words
      // "Progress bar", which is a wireframe annotation sitting in a paid ad. The
      // model has nothing real to write in a component it was only told the name
      // of, so it writes the name. Same shape as the currency-filler rows above —
      // it renders perfectly and says nothing.
      //
      // ⚠️ AND IT IS THE WHOLE CLASS, NOT THE ONE COMPONENT. The first fix here
      // said "a bar is labelled with what it is measuring rather than the words
      // 'progress bar'". Bars were fixed; the very next run put "Campaign name"
      // — a form-field label — where a campaign's actual name goes. Naming the
      // example taught the example. It is also the exact trap documented in
      // feedback_image_prompts_positive_and_short: printing a prohibited string
      // is one of the surer ways to get it drawn. So this states the principle
      // once, positively, with no failure named.
      "Words that belong to the SCENE — on a screen, a sign, a page — are the one place the reader "
      + "learns what this business actually does, so make them do that job: show the product doing "
      + "the thing the headline claims, in its own words. Keep them to a few short real phrases, "
      + "and never let them echo the headline. Every one is a real value this business would show "
      + "a customer: the campaign's own name, the figure a bar has reached, the audience being "
      + "targeted, the price being charged.",
      // ⚠️ DESCRIBING THE SHAPE OF TEXT IS NOT WRITING IT, AND THE GAP GETS FILLED.
      //
      // A live Blot ad (2026-08-17) asked for "columns of handwritten rows, each a
      // campaign entry with a name, a spend figure, and a status" and, in the same
      // breath, "No other text appears on any surface". Those two sentences cannot
      // both hold: the first commissions a page of lettering and names none of it.
      // The render filled in thirteen strings of its own, spend figures included.
      //
      // It happened to produce a good ad. That is the danger — the same blank cheque
      // buys an invented price or a claim this business cannot make, and no gate
      // downstream can catch it, because a scene carrying no figures has nothing to
      // check against the facts.
      //
      // Stated as what a finished scene looks like, not as a rule about what went
      // wrong: naming the failure is how you get it drawn.
      "Write those words out. Any lettering a reader could make out is quoted in the scene exactly "
      + "as it will appear, so the words in the picture are the ones you chose. Where lettering is "
      + "texture rather than content — a page held at an angle, type too small to read, a screen "
      + "seen from across a room — the scene says it reads as illegible, and it stays that way.",
      lengthNote,
      "",
      "[PICK A TEXT TREATMENT — AND WHERE IT SITS]",
      OVERLAY_TREATMENTS.map((t) => `- ${t}`).join("\n"),
      "Then place it. Placement is a separate choice and it is most of what makes a set feel "
      + "varied:",
      OVERLAY_PLACEMENTS.map((p) => `- ${p}`).join("\n"),
      "Pick the combination that suits this ad's reader and this shot. VARY BOTH ACROSS THE SET — "
      + "a cohort where every ad is a full-width bar across the top looks like a template, and the "
      + "layout stops being a variable you are testing. Check what the other ads already took "
      + "before you choose, and go somewhere else. A full-width bar is ONE option among many, not "
      + "the default.",
      stage && AWARENESS_CHROME[stage] ? `For this ad's reader: ${AWARENESS_CHROME[stage]}` : null,
      cta
        ? "The button is a real call-to-action: draw it as a solid rounded pill with the label "
          + "inside, sized and placed the way a finished ad would."
        : null,
    );
  } else {
    parts.push(
      "",
      "[TEXT]",
      "This ad carries NO text in the image. Do not invent a headline, caption, label, or "
      + "button. The picture has to argue on its own.",
    );
  }

  // ⚠️ WHOSE AD IS THIS. Every generated ad went out unbranded — a scroller could not tell
  // who was advertising, and the only ad that carried the mark was a replication that
  // inherited it from the reference. For a business nobody has heard of, an unsigned ad
  // spends its impression teaching them nothing to come back to.
  //
  // Deliberately SMALL. It is a signature, not an element competing with the argument, and
  // the fastest way to ruin one of these ads is a logo big enough to look like the subject.
  // It also has to be exempted from the text budget above out loud, or that budget ("these
  // strings are the COMPLETE set of designed ad text") reads as forbidding it.
  if (brandMark?.name || brandMark?.hasArtwork) {
    const named = brandMark.name ? ` for ${brandMark.name}` : "";
    parts.push(
      "",
      "[THE ADVERTISER'S MARK — SMALL]",
      brandMark.hasArtwork
        // ⚠️ "it is not the subject, it does not go in the middle, it never competes" —
        // three negations in two sentences, and the scenes came back echoing "a quiet
        // brand signature, not competing with anything". Stated as placement and size,
        // which is all this ever meant.
        ? `The LAST image attached is this advertiser's own logo${named}. Place it small in one `
          + "corner, at the size a brand signs off an ad, reproduced exactly as given. It sits "
          + "quietly in the margin the composition already leaves it, and the shot reads the "
          + "same with or without it."
          // ⚠️ THE SCAR THIS CLOSES. When the logo is the only attachment, a model
          // handed one image treats it as the thing to work from — and this pipeline
          // once rendered the mark AS the product. Saying where the picture comes
          // from (the description) is what separates "the source image" from "the
          // signature", and it is only needed in the one case that is ambiguous.
          + (brandMark.soleImage
            ? " It is the only image attached and it is a signature, nothing more: the picture "
              + "itself is built entirely from the scene described above."
            : "")
        : `Set this advertiser's name${named ? named.replace(" for ", " — ") : ""} small in one `
          + "corner as plain clean type, at the size a brand signs off an ad. A signature: it "
          + "sits in the margin at a fraction of the headline's size, and the claim stays the "
          + "loudest thing in the frame.",
      "This mark is in ADDITION to the text budget above — it does not use up any of those "
      + "strings and it does not count as a caption or a label.",
    );
  }

  // The user's own art direction outranks everything you decide. This is the
  // chat path's whole contract: they asked for a marble counter, they get a
  // marble counter. What they did NOT specify is still yours to design, which is
  // the part the old faithful mode got wrong — it treated "make me an ad" as a
  // scene and rendered it literally.
  const scene = typeof userScene === "string" ? userScene.trim() : "";
  if (scene) {
    parts.push(
      "",
      "[THE USER ASKED FOR THIS — NON-NEGOTIABLE]",
      `"${scene}"`,
      "Everything they named must be in the shot, exactly as they described it. Design only "
      + "what they left open. Never substitute, relocate, or 'improve' something they specified.",
    );
  }

  // A carousel card's job is not the same as the ad's job. Card 1 has to stop the
  // scroll, card 3 might have to show the thing working — same angle, same
  // product, different frame in one story. This is the only thing that separates
  // one card's brief from the next, so it goes in ABOVE the sibling hints: those
  // say what to avoid, this says what to do.
  const card = typeof cardScene === "string" ? cardScene.trim() : "";
  if (card) {
    parts.push(
      "",
      "[THIS CARD'S JOB IN THE CAROUSEL]",
      card,
      // ⚠️ THE ARGUMENT, NOT JUST THE FRAMING. Card jobs used to be camera
      // positions — wide, close, wide — and a camera move is not an argument, so
      // three cards said one thing three times while looking slightly different.
      // The beat says what this card has to ESTABLISH; the line in the frame is
      // written to that, which is what stops the type repeating across the set.
      ...(typeof cardArgument === "string" && cardArgument.trim()
        ? [
            `What this card's words have to do: ${cardArgument.trim()}`,
            "Any type in this frame argues THIS card's point. It never restates the card before "
            + "it, and it is not the ad's headline repeated.",
          ]
        : []),
      "The cards are read in order, so this one has to earn a swipe to the next. Shoot it as "
      + "its own frame of the story, not as another view of the same setup.",
    );
  }

  if (siblingDirections.length) {
    parts.push(
      "",
      "[ALREADY TAKEN BY OTHER ADS IN THIS SET]",
      siblingDirections.map((s) => `- ${s}`).join("\n"),
      "Go somewhere visibly different. Different composition, different setting, different "
      + "energy — not a restyling of the same shot.",
    );
  }

  // The version being REPLACED. Without it a redraw is not a second idea, it is
  // the same idea generated twice: nothing in the brief changes between runs, so
  // the model lands on whichever register reads most obvious for the angle and
  // lands there again, and again. Three redraws in a row came back as the same
  // before/after split.
  const prior = typeof replacingDirection === "string" ? replacingDirection.trim() : "";
  if (prior) {
    parts.push(
      "",
      "[THE VERSION YOU ARE REPLACING]",
      prior,
      "They asked for a redraw, which means this shot did not land. Do NOT produce a variation of "
      + "it. Change the register, not just the props: if that one was a before/after, this one is "
      + "not. Anything they explicitly asked to keep still holds.",
    );
  }

  // The menu is chosen by WHAT THIS COMPANY SELLS. One list — the ecommerce one —
  // used to steer every ad, and every entry in it assumes a physical object you
  // can photograph. A SaaS ad handed that menu has nowhere to go, so it resolved
  // the only way it could: a person looking stressed at a laptop, every time,
  // regardless of the angle. That made the angle work pointless.
  //
  // ⚠️ RESOLVED HERE, ABOVE THE PALETTE BLOCK, because the palette block needs it
  // too: gradients are allowed for software and nowhere else (see below). Both
  // inputs are plain arguments, so this is a pure move with no ordering risk.
  const businessType = resolveBusinessType({
    industry: business?.industry,
    description: business?.description,
    hasProductPhoto,
  });

  // The brand's OWN look, straight from the brand kit. Without this the model
  // invents a palette per ad, which is how a sand-and-clay brand ended up with
  // beige-room ads that share no colour with each other or with the site.
  const { accents: palette, ground: brandGround } = splitPalette(brand?.colors);
  const brandLines = [
    /**
     * ⚠️ A HEX CODE IS A STRING, AND A TEXT-RENDERING MODEL WILL TYPESET IT.
     * Measured 2026-08-15 on Blot's own account: a "Budget Leak Report" card came
     * back with the pill labels "#795DA5", "#795DA5", "#795DA5" — the secondary
     * brand colour, printed three times as visible copy in a paid ad. The validity
     * gate passed it clean, correctly: the glyphs are perfect. It is the same
     * defect family as the currency filler and the "Progress bar" caption.
     *
     * The route is a layer boundary. The palette is precise here because the
     * accent has to be one of the brand's actual values (see the furniture rule
     * below) — but the art director copies its brief into the scene prose, and
     * whatever reaches the image model is drawn, not interpreted. So the hexes
     * stay for the director, who reads them as a specification, and the director
     * is told to hand the renderer WORDS. Precision at the top, language at the
     * bottom, which is what the two models are each good at.
     */
    palette.length
      // ⚠️ NAMED BY ROLE, NOT LISTED. "Colors: #F4A798, #795DA5" reads as "the brand
      // is these two colours" and gets painted edge to edge. What each one is FOR is
      // the whole difference between a palette and a specification.
      //
      // ⚠️⚠️ AND "THESE CARRY THE BRAND" WAS STILL READ AS "PAINT WITH THESE". Live
      // 2026-08-19, with #FAFAFA recorded as the ground 34 minutes before the build,
      // both drafted shots opened "edge-to-edge flat field in deep muted violet
      // (#795DA5) fills the entire square frame" and set the type in the white. The
      // two lines were being read as a pair and the pair came out inverted: accent
      // as the field, ground as the lettering. So the accent's JOBS are named here,
      // the same ones the brand-kit editor shows the owner under each swatch.
      ? `Accent colours: ${palette.join(", ")}\nThese are accents, not fields — they belong `
        + `on the type, a plate or pill behind it, a button, a rule, one object. Painting the `
        + `whole frame in one is what makes an ad look like a colour swatch instead of a `
        + `campaign.\nIn the scene you write, name these colours in plain words — "deep `
        + `charcoal", "muted violet" — so the picture is painted in them rather than `
        + `annotated with them.`
      : null,
    // The brand's OWN surface. Present, the ground stops being a guess: this is what
    // a reader sees behind the content on the advertiser's site, so an ad built on it
    // looks like the same company without spending an accent to prove it.
    // ⚠️ IT IS A SURFACE *AND* A TYPE COLOUR, and saying only the first forbids the
    // best-looking thing in the set. The rule above binds every brand-carrying
    // element to one of these colours — with two accents and nothing else, the only
    // legal headline was one accent set on the other, which is how an ad ended up
    // coral type on a full violet field. The good ad in the same set broke that rule
    // to do the obvious thing: white type on a coral plate. With the brand's own
    // surface recorded, that combination is expressible instead of a departure.
    // ⚠️ THE DEFAULT SURFACE, not one option among several. This line used to close
    // "it is a good ground for this ad and not the only one: the choice below is still
    // yours" — permission with no default, sitting under an accent line that claimed
    // to carry the brand. The model resolved the pair the only way it read: flood with
    // the accent, letter in the ground. Stating which one the ad SITS ON is what makes
    // the accent an accent. Still not a lock — a shot the scene genuinely needs on a
    // dark or coloured field is a real choice, just no longer the effortless one.
    brandGround.length
      ? `Ground the brand's own pages sit on: ${brandGround.join(", ")}\nThis is the surface `
        + `this ad sits on unless the shot genuinely needs another, and it is also what type `
        + `takes when it sits ON an accent — white words on a coloured pill are this pair `
        + `working normally. An ad built on it looks like the same company without spending `
        + `an accent to prove it.`
      : null,
    line("Typography", (brand?.typography || []).filter((t) => t && t !== "styles").join(", ")),
    line("Photography style", brand?.photography_style),
    line("Visual style", (brand?.visual_style_tags || []).join(", ")),
  ].filter(Boolean);
  if (brandLines.length) {
    parts.push(
      "",
      "[THE BRAND'S OWN LOOK — USE IT, DON'T INVENT ONE]",
      brandLines.join("\n"),
      // ⚠️⚠️ THE FURNITURE RULE WAS TRUE AND TOO VAGUE TO HOLD. It named four things
      // ("banner, block, sticker, badge, button") and every ad found a fifth. Dogfooded
      // 2026-08-14 on a grey-and-lilac kit: the ads came back with navy headline plates,
      // teal status pills and an amber annotation arrow — every one of them furniture,
      // not one of them the brand's. The model was not disobeying so much as reading
      // "interface chrome" and "callout" as scene, because the list did not mention them.
      // So the list is now exhaustive about what counts, and the accent is required to
      // be one of the named hexes rather than merely "drawn from" them.
      //
      // Why it matters beyond looks: the ad and the landing page are one journey. A
      // reader who clicks a navy-and-teal ad and lands on a grey-and-lilac page has to
      // ask whether they are in the right place, and that hesitation is paid for at
      // full price.
      // ⚠️ POSITIVE PHRASING, and I had to learn it twice in one sitting. The first
      // version of this line closed with "do not reach for a default accent (navy,
      // teal, amber, electric blue)" — and the very next ad came back with a navy
      // headline plate over electric-blue progress bars. Same lesson the SaaS craft
      // line already carries: a named exclusion is a named thing, and the image model
      // draws it. Name the hexes to USE and stop there.
      // ⚠️⚠️ THE PALETTE BINDS THE BRAND, NOT THE WHOLE PICTURE — narrowed 2026-08-17,
      // owner's call, and the reasoning matters because the old rule looked correct.
      //
      // It bound "EVERY coloured element you draw", freeing only the PHOTOGRAPHED
      // world — a wall, a desk, daylight, concrete. That split works for a business
      // with something to photograph and does nothing at all for one without. A SaaS
      // ad has no wall and no desk: big type, an interface panel, a before/after
      // split are all DRAWN, so the exemption never applied and two colours had to
      // cover every pixel. Dogfooded across six Blot ads on 2026-08-17 with a kit of
      // #2A2A2E and #795DA5: five came back charcoal-and-violet and nothing else. The
      // sixth had life, and only because it was photographic — paper, concrete,
      // raking light — which the old rule happened to exempt.
      //
      // The brand kit holds exactly two colours (primary + secondary, by design), so
      // "every drawn element" and "two colours" together are a washed-out ad, not a
      // consistent one. Real brand guidelines never worked that way: they own the
      // type, the marks and the buttons, and leave the art direction free.
      //
      // ⚠️ AND THIS IS A NARROWER BINDING, NOT A LOOSER ONE — which is what keeps it
      // out of the failure at the top of this block. The brand elements are now
      // REQUIRED to be exact rather than merely drawn from a list, and the freedom is
      // granted to the surfaces behind them, where a wrong colour costs nothing.
      // ⚠️ THE ENUMERATION STAYS, IT JUST CHANGED JOBS. It used to be the list of
      // everything the palette owned; it is now the list of what CARRIES the brand.
      // Keeping it named is not padding — the four-item version ("banner, block,
      // sticker, badge, button") was true and too short, and every ad found a fifth
      // thing and called it scene. Dropping the list entirely would hand pills,
      // progress bars and interface chrome to the free half, which is exactly the
      // off-brand drift this block was written to stop.
      "These colors carry the BRAND, and every brand-carrying element is exactly one of them: the "
      + "type, the headline plates and highlight blocks it sits on, the logo, buttons and CTAs, "
      + "badges, tags, callouts, arrows, rings, underlines and borders. Write the hex into the "
      + "scene for each, so the render has the exact value rather than an approximation. The type "
      + "must match this typography.",
      /**
       * ⚠️ A STATUS COLOUR IS INFORMATION, NOT DECORATION, and this block used to own it.
       * Progress bars, status pills and interface chrome were listed as brand-carrying,
       * "exactly one of" two accents — so live 2026-08-19 an ad drew a diagnostic card
       * reading "Budget Efficiency: Low" with the pill in brand lavender and the bar in
       * brand violet. Nothing is misrendered and the ad says nothing: a reader cannot
       * tell a healthy campaign from a leaking one, which is the entire argument of
       * that ad. Owner's read: "the progress bar could be light green and the
       * efficiency pill could be light error that matches."
       *
       * Every real design system separates semantic colour from brand colour for this
       * reason — good, warning and critical have to be legible at a glance and none of
       * them is a brand hue. Scoped tightly to elements whose JOB is to report state,
       * so it is not a licence to repaint the ad: the brand still owns the type, the
       * marks and the buttons, which is what a brand guideline actually owns.
       */
      // ⚠️ NO HUES NAMED, DELIBERATELY. The first cut spelled out which colour each state
      // takes, and this file already knows where that ends: a rule that names colours
      // gets them drawn somewhere else in the frame. The model knows the conventions —
      // what it needed was permission and the reason, not a lookup table.
      "STATE IS THE EXCEPTION, and it is yours to choose. Anything whose job is to report a "
      + "condition — a status pill, a progress or usage bar, a health indicator, a tick or a "
      + "cross, a success or warning marker — takes the colour that condition already MEANS to a "
      + "reader, not a brand colour, softened to sit beside the brand palette rather than fight "
      + "it. A bar reads at the level it is actually at. Drawn in the brand's own accent a "
      + "warning tells the reader nothing, and on an ad whose whole argument is that something "
      + "is wrong, that is the argument lost.",
      "The rest of an interface in the shot — bubbles, cards, rows, panels, dividers, fields — "
      + "is yours too. White, off-white, a soft tint or a glassy surface all work; choose what "
      + "makes the screen look real and lets the brand elements on it stand out.",
      "Everything the brand does NOT carry is your call, and you are expected to use it: the "
      + "ground the ad sits on, fields and surfaces, depth and shadow, texture, and the quieter "
      + "supporting tones that let the brand elements land. Choose them for THIS angle. They "
      + "support the brand colours and never compete with the accent or stand in as a second one "
      + "— the reader should still be able to say which colours belong to this advertiser.",
      "The world the shot happens in — a wall, a desk, daylight, a room, skin, wood, concrete — "
      + "is real, and photography is never bound by the palette. Photography style describes how "
      + "this brand shoots its PRODUCT, not what an ad is allowed to show: a brand that shoots on "
      + "white can still run a scene, and usually should.",
      // ⚠️ GRADIENTS: SOFTWARE ONLY, AND ON GROUNDS ONLY.
      //
      // Software is the one category whose real design language uses them — a field
      // that deepens, a lit surface behind an interface. It is also the category with
      // nothing to photograph, so without this a SaaS ad has no way to build depth at
      // all and falls back to flat colour on flat colour. That is what six Blot ads
      // looked like on 2026-08-17.
      //
      // The house rule against purposeless gradients is right and is not being
      // overturned: it is about DECORATION — a sweep standing in for an idea, or a
      // wash behind type that makes the type harder to read. Depth in a ground is not
      // that. Type, plates and marks stay flat, which is also what keeps the brand
      // exact and legible at thumbnail size, so the two rules do not collide.
      ...(businessType === "saas" || businessType === "app"
        ? [
            "Grounds and surfaces may carry a gradient where the shot needs depth — a field that "
            + "deepens, a lit surface behind an interface. It stays within this brand's colours "
            + "and their close neighbours. Type, plates, buttons and marks stay flat and exact, so "
            + "they hold at thumbnail size.",
          ]
        : []),
      "Someone who sees this ad and then opens this advertiser's website should recognise the "
      + "same brand without thinking about it. That recognition is the point of the palette.",
      // ⚠️ THIS BLOCK AND THE CRAFT LINE WERE ARGUING, AND THE PALETTE LOST.
      // [HOW TO WRITE IT] below demands "strong contrast, readable at thumbnail
      // size" and the render tail repeats it. A soft brand kit cannot satisfy both
      // readings at once, and the model resolved it by inventing a colour that
      // could: a grey-and-lilac kit (#7D8791, #BBA8CF) produced three ads whose
      // furniture came back electric blue, electric blue and teal — three ads, three
      // palettes, none of them the brand's. That is the exact failure this block
      // exists to prevent, reintroduced by the rule sitting downstream of it.
      // Printing the assembled brief is what made it visible; neither rule looks
      // wrong on its own.
      //
      // ⚠️ THE FIX WAS RIGHT, ITS PRESCRIPTION WAS NOT — narrowed 2026-08-14, owner's
      // call. This line used to finish: "Set them against black, white, or a
      // near-black ground; use the deepest of them as a field with the lightest as
      // the type on it." It did stop the invented colours, and then it became the
      // only thing the art director ever did. Dogfooded on that same grey-and-lilac
      // kit, which is Blot's own: every ad in a three-ad set opened on a near-black
      // ground — "deep slate-navy", "dark charcoal, almost black", "a dark-charcoal
      // dashboard surface" — because two soft mid-tones cannot BE a field, so the
      // escape hatch was the only reachable answer and it got taken every time.
      //
      // What has to hold is the CONSTRAINT (no colour that is not this brand's) and
      // the OUTCOME (it separates at thumbnail size). A near-black ground is one way
      // to get there, not the way, and naming it turned a judgement into a default.
      // The model has the brand, the business and the angle in front of it already;
      // choosing a ground is exactly the kind of call it should be making.
      // ⚠️ THIS LINE WAS THE OTHER HALF OF THE TWO-COLOUR TRAP. It read "Contrast
      // comes from how these colours are PAIRED, never from introducing a new one",
      // which is sound when the palette owns the whole frame and impossible when the
      // palette is two mid-tones. With the ground now free, contrast has somewhere to
      // come from, and the sentence that forced it back into the pair is gone. What
      // survives is the OUTCOME the line was really protecting: separates at thumbnail
      // size, recognisably this advertiser, and not the same opening shot every time.
      "Choose the ground this ad sits on and which colour carries the type for THIS advertiser and "
      + "THIS angle, rather than reaching for the same answer every time — two ads for one "
      + "business should not open on the same field. Whatever you pick has to do two things: "
      + "separate cleanly at thumbnail size, and leave a reader able to tell the ad came from this "
      + "advertiser rather than any other in the feed.",
    );
  }

  /**
   * ⚠️ SUPPLY THE QUOTE, DON'T ASK FOR ONE. The same lesson buildReplicationInstruction
   * learned the expensive way: a block the model is told to write but never given
   * content for gets invented, fluently. "Set a real customer quote" with no quote
   * in the prompt is that instruction exactly, and the thing it would invent is a
   * false endorsement.
   *
   * So the register is only on the menu when this exists (see resolveReviewProof),
   * and when it is on the menu the words are right here, verbatim. Nothing is
   * paraphrased or shortened — a reworded quote is no longer what the customer
   * said, which is the only property the format has.
   */
  if (allowTestimonial && reviewProof?.quote) {
    parts.push(
      "",
      "[A REAL CUSTOMER SAID THIS]",
      `"${reviewProof.quote}"`
      + (reviewProof.attribution ? `\n— ${reviewProof.attribution}` : "")
      + (reviewProof.rating ? `\n${reviewProof.rating} out of 5` : ""),
      "If you build the customer's own words, set this text EXACTLY as it appears above. It is "
      + "the only wording available for that shot, and it counts as designed ad text.",
    );
  }

  parts.push(
    "",
    "[PICK HOW THE PICTURE ARGUES]",
    registersForBusinessType(businessType, { allowPersonIdentity, allowTestimonial })
      .map((r) => `- ${r}`).join("\n"),
    // ⚠️ THE MENU IS WHAT USUALLY WORKS, NOT THE WHOLE SPACE. Every entry here was
    // written from research into what performs, which is worth a lot and is not the
    // same as a boundary. Read as a closed list — which is how a numbered menu plus
    // an assigned slot reads — it caps this at recombining nine known shots, and the
    // job is the strongest picture for THIS angle and THIS business. Two other rules
    // that were quietly deciding the subject (a craft line requiring "an actual
    // screen, laptop or phone", and an unconditional "the screen IS the subject"
    // crop) have been scoped back for the same reason: they left nowhere else to go.
    "This is the menu of shots that usually work here, not the limit of what you may do. If the "
    + "strongest picture for this angle is not on it, make that one instead — you have what this "
    + "business does, what it sells, who it is for and what this angle has to prove, and that is "
    + "enough to decide the subject yourself.",
    assignedRegister
      ? `This ad's slot in the set is "${assignedRegister}", so start there. It is a starting point, `
        + "not an order: if this angle is genuinely better argued another way, take the other way and "
        + "make it count."
      : null,
    // The rotation alone was not enough. It guarantees different LABELS, not
    // different PICTURES: dogfooding a four-ad set, the ad assigned "problem
    // moment" staged it as the old pad beside the new one, and the ad assigned
    // "before / after" staged the same split. Two registers, one photograph.
    // Every ad's slot is known before any of them generate, so each one can be
    // told what the others are taking rather than guessing.
    peerRegisters.length
      ? `The OTHER ads in this set are taking: ${peerRegisters.map((r) => `"${r}"`).join(", ")}. `
        + "Stay out of their territory. That means the finished PICTURE, not just the label — a "
        + "problem moment staged as the old thing beside the new one IS a before/after, whatever "
        + "you call it. If your slot's most obvious staging collides with one of theirs, take a "
        + "different staging."
      : null,
    "Choose the one that sells THIS angle hardest, and let the reader's awareness decide: someone "
    + "who doesn't know the problem exists needs to SEE the problem, so a problem moment or a "
    + "before/after does real work there. Someone comparing options needs proof — a demo. Someone "
    + "ready to buy just needs the product shown well. A set should spread across several; the same "
    + "staging three times is a wasted test.",
  );

  // ⚠️ THE CRAFT FLOOR BELONGS HERE, NOT ON THE FINISHED PROMPT.
  //
  // It used to be appended to whatever this call returned, and an appended rule
  // cannot govern a scene that is already written. Two real ads prove it. Told
  // afterwards to "show ONE area of the interface, holding only a few real words",
  // a scene that had already asked for a legible dashboard with a chart, three stat
  // tiles and a notification came back exactly as the scene described. Told
  // afterwards "no brand name belonging to any company other than this advertiser",
  // a scene that had already said "a clean Meta ads automation dashboard" came back
  // with the Meta wordmark in the ad. The scene is specific and comes first, so the
  // scene wins — every time.
  //
  // Stating the medium BEFORE the scene is written is what makes it real: the art
  // director writes a shot that already satisfies it, and the final prompt has
  // nothing left to contradict.
  parts.push(
    "",
    "[THE MEDIUM — WRITE THE SHOT TO THIS]",
    CRAFT_BY_TYPE[businessType] || CRAFT_BY_TYPE.ecommerce,
    // ⚠️ INCIDENTAL SURFACES CARRY NO WORDS. Small background lettering is where the model
    // misspells: an appliance panel came back "WRSH CORPLETE", and a styled living room came
    // back with garbled book spines on the credenza. Scoping this to SCREENS was the first
    // fix and it was too narrow — the failure is any surface the model chooses to letter, so
    // this names the three things allowed to carry words and blanks the rest. Blank is also
    // what these read as at a glance, so it costs the shot nothing. Stated as what to draw:
    // naming the misspelling is what invites it.
    "Words in the frame belong to three things only: the headline, the advertised product's "
    + "own label, and the advertiser's mark. Every other surface that could carry lettering "
    + "is drawn blank, textured, or turned away — a book spine is a band of colour, an "
    + "appliance panel is dark, packaging on a shelf is plain, wall art is abstract. That is "
    + "what they look like at a glance anyway.",
    // ⚠️ A GUESSED DOMAIN IS A WRONG DOMAIN. Dogfooded 2026-08-14: an ad for a
    // business at blot.dev shipped with "blot.ai" set in the corner. The model was
    // never given a web address, so it built one out of the name and the category,
    // and a plausible-looking URL is the one error a reader will never catch for
    // you. The mark is the NAME. Nothing here needs a URL, so nothing draws one.
    "No web address, domain, @handle or QR code anywhere in the frame. The advertiser's mark "
    + "is its NAME set as type or its logo, never a URL — the link is carried by the ad unit, "
    + "not the picture.",
    // ⚠️ CROP IN. The registers already say "cropped close" and it still came back as a
    // laptop sitting small on a desk with the interface unreadable at feed size — the ad
    // showed a computer rather than the thing being sold. "Close" is a preference; a
    // fraction of the frame is a spec, so this states the fraction.
    // ⚠️ THE SIZE RULE IS RIGHT; THE CROP LICENCE WAS NOT. This closed with
    // "Cropping THROUGH the edge of the device is good — it buys size for the part
    // that carries the argument", and the art director applied it to the ARGUMENT
    // rather than the hardware. Dogfooded 2026-08-13 across a three-ad set and all
    // three scenes came back echoing it: "the sides cropped through so the screen
    // bleeds edge to edge", "cropped tight so its edges bleed off three sides — the
    // card is the world", "the bezel crops off-frame on the right and bottom". The
    // ads that produced have dashboard rows running out of frame with the figure
    // clipped at the boundary, and a card sheared off three sides that reads as a
    // fragment rather than a product. Compare the same brief run before this line
    // existed: "the screen filling roughly the lower two-thirds of the square
    // frame" — contained, legible, and the ad the owner remembers as good.
    //
    // So keep the fraction, which is the half that fixed "screen too small", and
    // bound the crop by what it is allowed to cut: hardware yes, words never.
    // Stated as what to draw, per this file's doctrine — "don't crop the text"
    // names the failure and invites it.
    // ⚠️⚠️ CONDITIONAL, AND IT WAS NOT. This opened "Frame it TIGHT: the screen, panel
    // or card IS the subject and fills at least half the frame" and went into every
    // SaaS and app brief unconditionally. That is not a crop rule, it is a casting
    // decision: an ad that had chosen to argue with an outcome, a diagram, or type
    // alone was still told a screen was its subject and filling half its frame, so a
    // screen went in. Together with the craft line's old "an actual screen, laptop or
    // phone", it meant a laptop appeared in every software ad this repo produced,
    // whatever the angle. Dogfooded across four sets on 2026-08-14: every one.
    //
    // The rule itself is good and is why "screen too small to read" stopped happening.
    // It just has to fire when there IS a screen, not decide that there is one.
    ...(businessType === "saas" || businessType === "app"
      // ⚠️ "A whole device sitting in a room, or a screen small enough that its text turns
      // to texture, is a picture of a computer rather than an ad" — a correct diagnosis
      // written as two things to avoid, and the scenes echoed it back as "No device body
      // is visible", "no room or desk". The size spec is the half that works, so lead with
      // it and drop the counter-example.
      ? ["IF this shot shows an interface, frame it TIGHT: the screen, panel or card fills at "
        + "least half the frame, close enough that its words are readable on a phone. The "
        + "device's own body and bezel may run off the edge to buy that size. Every WORD in the "
        + "shot — the headline, the interface's own text, the mark — sits complete inside the "
        + "frame with clear space around it, and the panel carrying them reads as a whole object. "
        // ⚠️ THE HARDWARE IS A PROP, AND IT IS NOT APPLE'S. Dogfooded 2026-08-13: three
        // campaign ads opened their scene with the words "A MacBook laptop", and the ad
        // that shipped had "MacBook Pro" legible on the bezel — another company's
        // trademark, rendered as a product shot, in an ad about to take real budget.
        // The render tail already forbids other companies' marks IN the frame; that
        // never bound the art director's choice of SUBJECT, which is where this came
        // from. Naming the generic thing to draw is what fixes it — a prohibition here
        // would just put the brand in the model's head.
        + "Any computer or phone in the frame is a plain unbranded one — a neutral slab of "
        + "aluminium or glass with a blank lid and a blank bezel, described by its material "
        + "and finish rather than by any maker. Showing no device at all is also a good "
        + "answer, and often the better one: the hardware is a prop, never the product."]
      : []),
    // ⚠️⚠️ TWO FAILURES, ONE CAUSE: INVENTED INTERFACE CONTENT.
    //
    // Dogfooded 2026-08-11. An ad came back with "ROAS 4.1x, Spend $1,240, Revenue
    // $5,084" on the screen — numbers nobody supplied, presented as this product's real
    // results. That is an unsubstantiated performance claim in a paid ad, which is a
    // Meta policy problem and a lie about the advertiser's own customers, not a
    // styling nit. The same ad also rendered "Comi-on campaign" twice: image models
    // garble invented strings, and every extra string is another chance to produce
    // gibberish that makes the whole ad unrunnable. Both get smaller the same way.
    //
    // ⚠️ REVERSED 2026-08-13 — owner's call, on the evidence. The 2026-08-11 version
    // allowed an unsupplied figure ("you may show an illustrative one, kept modest and
    // believable"), reasoning that a dashboard with plausible numbers is a normal
    // software-ad convention and every figure is editable before launch.
    //
    // Dogfooding it produced a money-back ad whose panel read "$4,840 recovered" — a
    // specific performance figure for a business that has never run an ad, invented by
    // us and sent to the image model under "Render each quoted string exactly as
    // written". Note the art director did NOT misbehave: modest, believable, and
    // unsupplied is precisely what it was asked for. A permission was being used, not a
    // rule broken, so the permission is what had to go.
    //
    // The owner's new line: no fabricated numbers unless the user asked for a number.
    // Anything they said — a price, a guarantee window, an offer — is above in the facts
    // and stays fair game; what is gone is inventing one when nothing was given.
    //
    // Stated as what to DRAW, per this file's doctrine: a real screenshot with the
    // numbers left out is still a real screenshot, and label-only chrome renders more
    // reliably anyway. Naming the failure ("don't invent numbers") would put numbers in
    // the model's head.
    //
    // The STRING CAP stays, and it is the half that fixed the actual defect: the ad that
    // rendered "Comi-on campaign" twice had six invented strings competing for the
    // model's spelling budget.
    // ⚠️ THIS RULE FAILED IN BOTH DIRECTIONS AT ONCE — 2026-08-15. It closed with "the
    // interface shows its labels and states WITHOUT ANY", and the art director converted
    // that straight into a scene reading "No figures, no percentages" — putting the word
    // percentage in front of an image model that cannot process the "no". Meanwhile a
    // guarantee ad in the same batch still rendered "94%". So the negative phrasing both
    // summoned the thing and failed to prevent it, which is the whole case for stating
    // the rule as a list of what the interface DOES carry.
    "Every word visible inside the depicted interface is one that belongs there: a label, a "
    + "status, a step name. Figures follow one rule — the numbers in the frame are the "
    + "advertiser's own, from the facts above: a price, a guarantee window, the terms of the "
    + "live offer. Those are true and worth showing. Where the facts above carry no number, "
    + "the interface speaks in words and shapes instead, which is what a real screenshot looks "
    + "like with the customer's data left out and renders more sharply besides: a status pill "
    + "reading \"Active\", a step name, a progress row filled part-way, a chart whose bars carry "
    + "the meaning by their height. Keep the whole interface to at most FOUR short strings — "
    + "fewer strings render sharper, and one misspelled word in the picture makes the ad "
    + "unusable.",
  );

  parts.push(
    "",
    "[HOW TO WRITE IT]",
    // ⚠️ Both of these used to land their point on a NEGATIVE example — "a product on a
    // coloured background proves nothing", "a frame that would work for any company has
    // not done its job". Correct advice, and the art director mirrors the register: it
    // was being shown that the way to specify a picture is to describe what is wrong with
    // another one. Stated as the test the shot must pass instead.
    "- THE PICTURE MAKES THE ARGUMENT. The angle is a claim; the shot is its evidence. Someone "
    + "who reads none of the words should still get the point, so build the frame around the "
    + "thing that proves the claim and let that be the subject.",
    "- THE READER HAS NEVER HEARD OF THIS ADVERTISER. The shot has to leave them knowing what "
    + "this is and what it does, on top of the promise it makes. Aim for a frame only THIS "
    + "company could run — something specific to what it sells is what gets you there.",
    "- Decide the shot: what is in frame, how it is composed, the setting, the light, the palette.",
    "- This is a paid ad competing in a feed, not an interiors editorial. Confident and graphic: "
    + "deliberate colour, strong contrast, readable at thumbnail size. Restraint is not the goal; "
    + "clarity is.",
    "- Put in whatever the argument needs — a room, a person, a pet, the thing it replaces, a mess "
    + "it prevents. Every element should be doing a job, but an empty frame is not the fix for a "
    + "cluttered one.",
    "- Say what the product IS doing in the scene. It can be posed any way the shot needs.",
    // ⚠️⚠️ LENGTH IS THE DOCUMENTED FAILURE MODE FOR IMAGE PROMPTS, and nothing in this
    // brief had ever mentioned it. No target here, a 3,000-character ceiling in the
    // schema, and the scenes came back at ~412 words. Google's published templates for
    // this model family — product photography, accurate text in images, minimalist
    // composition — all run 35-55 words.
    //
    // Why it matters more than it sounds: an image model has no way to rank the
    // sentences it is given, so the one that carries the ad ("the headline is legible at
    // thumbnail size") competes on equal terms with thirty describing the lighting. That
    // is the most likely reason single precise rules kept failing to land here however
    // carefully they were phrased — they were not being disobeyed, they were being
    // diluted. 60-90 words is the target because these ads carry more than Google's
    // examples do (a headline, a button, a mark, a palette), not because longer is safer.
    "- WRITE IT SHORT: ONE paragraph, 60-90 words, and every sentence doing work. Name the "
    + "subject, the composition, the ground, the light, and where the text sits — then stop. "
    + "Straight into the scene, no headings, no preamble, no explaining your choices. An image "
    + "model weighs every sentence you give it equally, so each one you add makes the others "
    + "count for less. A short prompt is a sharper prompt, and the parts you leave open are the "
    + "parts it renders best.",
    // ⚠️⚠️ THE ONE INSTRUCTION THIS BRIEF NEVER GAVE, and the reason every scene came back
    // carrying prohibitions. Everything else here is addressed to YOU, a model that
    // handles a negation fine. The scene you write is addressed to a DIFFERENT model
    // that does not — and nothing above ever said so, so the art director mirrored the
    // register it was written in and passed the problem downstream in good faith.
    //
    // Measured 2026-08-15: this brief carries 62 negations across 2,819 words, and the
    // scenes came back with 4-9 apiece. Real examples, all faithfully echoed: "no
    // photography, pure vector-designed composition", "no charts, no device, no person",
    // "leave that spot clean". The last one is a scene telling an image model about a
    // thing that should not be there, which is how it gets there.
    "- THE SCENE YOU WRITE GOES STRAIGHT TO AN IMAGE MODEL, and that model draws every noun "
    + "it reads. It has no way to process a negation: \"no logo\" is read as \"logo\", \"an "
    + "empty corner with no text\" puts text in the corner. So describe ONLY what is present "
    + "in the frame. Where you want something absent, write what occupies that space instead "
    + "— \"the corner is clean grey wall\", \"the surface is bare concrete\", \"flat matte "
    + "colour, hard-edged and graphic\". Read your finished paragraph back and check every "
    + "sentence describes something a camera could see.",
    "- Describe the SHOT, not the product's own design. Its colours, pattern, materials and "
    + "label are already carried by the photo, and re-describing them makes the model redraw "
    + "them wrong.",
    // ⚠️ THE SHARPEST VERSION OF THE APPENDED-RULE FAILURE. A prohibition added to
    // the finished prompt did nothing: the scene said "a clean Meta ads automation
    // dashboard" and the ad came back carrying the Meta wordmark — another company's
    // trademark in paid advertising, a Meta policy problem, and a rival promoted on
    // the owner's budget. The rule has to bind the WRITING, and it has to name the
    // trap, because describing the platform a tool plugs into is the single most
    // natural thing to write for software.
    // ⚠️ The trap is real and the phrasing was the problem: this named three competitor
    // products as examples, and the art director echoed the shape into scenes reading "no
    // readable brand names or logos anywhere". Give it the vocabulary to USE instead —
    // that is what actually stops "a Meta ads dashboard" being written, and it leaves
    // nothing for the scene to prohibit downstream.
    "- EVERY SURFACE IN THE FRAME BELONGS TO THIS ADVERTISER. Software plugs into other "
    + "companies, and naming one in the scene puts its real wordmark in a paid ad — so write "
    + "the surface in this product's own terms: \"the product's own campaign panel\", \"its "
    + "results view\", \"an order list\", \"a message thread\", with the chrome in this "
    + "advertiser's colours. Every person, mark and product in the shot is this advertiser's "
    + "own or an anonymous one.",
  );

  // Last, so it is the freshest instruction in the brief — the same reason the crop tail
  // sits at the end.
  if (motionAsk) parts.push(motionAsk);

  return parts.filter((p) => p !== null).join("\n");
}
