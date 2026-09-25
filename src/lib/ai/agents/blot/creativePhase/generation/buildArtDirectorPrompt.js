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
  spreadByFamily,
  CRAFT_BY_TYPE,
  compositionFor,
  ECOMMERCE_REGISTERS,
} from "./businessTypeRegisters";
import {
  AWARENESS_GUIDANCE,
  AWARENESS_CHROME,
  OVERLAY_TREATMENTS,
  OVERLAY_PLACEMENTS,
  FRAME_DIVISIONS,
} from "./frameworks";
import { resolveFinish, renderFinishMenu } from "@/lib/ads/creative/finish";
import { renderTypeMenu } from "@/lib/ads/creative/typeMenu";
import {
  rotatableShotsForAwareness,
  partitionShotsByAwareness,
} from "@/lib/ads/creative/awarenessShots";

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
 *
 * ⚠️ AWARENESS NARROWS THE ROTATION, and this is the one place it is allowed to.
 * The MENU still lists every shot (a stretch shot is marked, never removed — see
 * awarenessShots), but there is no reason to START an ad from a shot its reader is
 * wrong for. Rotating a most-aware price shot into a cold set was never a decision
 * anyone made; it was a modulo that had never heard of the reader.
 */
export function registerForAdIndex(adIndex, businessType = "ecommerce", opts) {
  // ⚠️ opts carries allowPersonIdentity. The rotation MUST filter the same way the
  // menu does: assign a register the brief no longer lists and the ad is told to
  // start from a shot that is not on its list — the exact failure that made every
  // SaaS set come back as the first two ECOMMERCE registers.
  const names = registerNamesForBusinessType(businessType, opts);
  // Falls back to the full menu when nothing fits, so this can only ever reorder
  // the rotation, never empty it.
  // ⚠️ SPREAD ACROSS KINDS, NOT JUST NAMES. Three different dashboards are the same shot,
  // and the SaaS lists are ordered screens-first — see spreadByFamily.
  const pool = spreadByFamily(rotatableShotsForAwareness(names, opts?.awareness));
  const i = Number.isInteger(adIndex) ? Math.abs(adIndex) : 0;
  return pool[i % pool.length];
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
  /**
   * ⚠️ THIS WAS `cta` AND IT DREW A DEAD BUTTON — renamed 2026-09-09.
   *
   * Meta's Nonexistent Functionality policy prohibits an ad image depicting an
   * interactive element that does not work, and a rounded pill reading "Start Free"
   * in a static picture is exactly that: a finger lands on it and nothing happens.
   * Meta already renders the ad's REAL call-to-action beneath the picture from
   * `call_to_action_type` — an entirely separate field this rename does not touch —
   * so the drawn pill was never the ask arriving, it was a second fake copy of it.
   *
   * ⚠️ THE NAME IS THE FIX, not the description under it. A field called `cta` gets a
   * button drawn however carefully the prose around it is worded; this file has
   * relearned that with "Progress bar" and every other named container. The words low
   * in the frame now have a JOB rather than a shape: state the fact that removes the
   * last objection — the trial length, the card not required, what comes off the price.
   */
  reassurance = null,
  brand = null,
  siblingDirections = [],
  userScene = null,
  /**
   * ⚠️ AN ATTACHED PICTURE THAT GOES **ON A SCREEN** IN THE FRAME, not one that IS the frame.
   *
   * The third role an attached image can play here, and the one there was no slot for. The
   * existing two are exhaustive and neither fits: a product image is identity-locked as the
   * SUBJECT ("keep the product shown in the provided image exactly as it is"), and a style
   * reference never reaches the image model at all — only this model's description of it does.
   * So an owner who wanted their own finished creative shown on a phone had nowhere to put it.
   * generate_ad's own schema says as much out loud: "NEVER pass ... an existing ad's creative
   * here: whatever is in this list is treated as the product itself and gets rendered as the
   * product."
   *
   * ⚠️ NAMED BY ROLE, NOT BY ORDINAL, deliberately. The attachment list varies (nought to two
   * product photos, this, then the logo), so any ordinal written here is one that goes stale
   * the moment a caller attaches a different number of things. The logo block next to this one
   * already proves the role-based form works, and a model can tell a finished ad from a
   * wordmark by looking at it. The logo keeps "LAST", which is the one ordinal in the file.
   */
  hasScreenImage = false,
  hasStyleReference = false,
  cardScene = null,
  cardArgument = null,
  replacingDirection = null,
  replacingFaults = [],
  supportingLine = null,
  assignedDivision = null,
  assignedRegister = null,
  // The advertiser's own figures, from figuresIn over the facts. Named in the brief BEFORE
  // the scene is written so the shot is composed around the numbers that exist, rather than
  // around invented ones that are stripped afterwards. See the block that renders it.
  availableFigures = [],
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
  /**
   * ⚠️⚠️ THE GATE THAT WAS COMPUTED AND THROWN AWAY — closed 2026-09-08.
   *
   * `allowProof` has existed since the proof inventory shipped. runBlot and
   * proposeAdScenes both resolve it from owner-stated proof points, and both fed it only
   * to `shotMenu` (the list Blot reads in chat) and to `carouselBeats`. This function had
   * no such parameter, so its own call to registersForBusinessType left it defaulted to
   * true and `proof on the wall` sat on EVERY software brief — including the overwhelming
   * majority of accounts that have nothing on file.
   *
   * Two failures came out of that, and they compound. The register says "Set ONLY the
   * proof points given to you, word for word" while nothing in the brief gave it any:
   * that is the supply-the-quote-don't-ask-for-one trap, which this file already
   * documents on the testimonial block twenty lines below. The model then writes a
   * credential, and artDirectAd's invented-figure stripper deletes it — sometimes taking
   * the whole clause, which is how a proof-led SaaS ad came back as an empty field.
   */
  allowProof = true,
  /**
   * The proof points themselves, owner-stated and verbatim — from printableProof().
   *
   * ⚠️ SUPPLIED, NEVER REQUESTED, exactly like reviewProof below. A block the model is
   * told to write and never given content for gets invented, fluently, and a fabricated
   * customer count in a paid ad is the invented review in a new costume. The register is
   * on the menu only when this is non-empty, and when it is on the menu the words are in
   * the prompt.
   */
  proofPoints = [],
  reviewProof = null,
  /**
   * ⚠️ THE `finish` PARAMETER IS GONE — 2026-09-08. It carried the USER's explicit pick
   * from the Creative Studio, and that surface has been deleted, so every caller passed
   * null and the override branch in resolveFinish was unreachable. How the picture is lit
   * is now a menu the art director picks from; see renderFinishMenu.
   *
   * The axis itself is untouched and still matters for the reason it was built: without
   * it the only lighting instruction on the ecommerce path is CRAFT_BY_TYPE's
   * "professionally lit", which accelerates the image model's own prior toward the
   * produced, cinematic look every ad was coming back with.
   */
  // Position in the set. Rotates the finish's STARTING POINT so a cohort does not come
  // back lit identically, and is separate from the register rotation's index only because
  // callers that art-direct a single ad have no set.
  adIndex = 0,
} = {}) {
  // Awareness decides what the picture has to accomplish before it can sell
  // anything: a reader who doesn't know the problem exists cannot be closed by a
  // price. It is the single most useful fact here, so it goes in as guidance
  // rather than a bare label.
  const stage = angle?.awareness || null;
  const finishStartingPoint = resolveFinish({ awareness: stage, adIndex });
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

  // The menu is chosen by WHAT THIS COMPANY SELLS. One list — the ecommerce one —
  // used to steer every ad, and every entry in it assumes a physical object you
  // can photograph. A SaaS ad handed that menu has nowhere to go, so it resolved
  // the only way it could: a person looking stressed at a laptop, every time,
  // regardless of the angle. That made the angle work pointless.
  //
  // ⚠️ RESOLVED AT THE TOP, ABOVE EVERY BLOCK THAT READS IT — the type menu, the
  // palette's gradient rule, the interface crop and the frame division all branch on
  // it, and the type menu is the earliest of those. It sat lower until 2026-09-09 and
  // moving it up is pure: all three inputs are plain arguments, computed from nothing.
  const businessType = resolveBusinessType({
    industry: business?.industry,
    description: business?.description,
    hasProductPhoto,
  });

  const text = [];
  if (headline) text.push(`  headline: "${headline}"`);
  callouts.filter(Boolean).slice(0, 2).forEach((c) => text.push(`  callout: "${c}"`));
  if (reassurance) text.push(`  reassurance: "${reassurance}"`);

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
  // ⚠️ PORTRAIT IS ITS OWN COMPOSITION, not a square with margin. 4:5 is the shape Meta
  // gives the most feed real estate to, and the extra height is only worth having if the
  // shot uses it — a square scene rendered at 4:5 comes back with the subject small in
  // the middle and two dead bands. Stated as what to fill, never as what to avoid: a
  // named prohibition summons the thing in these prompts.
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

  /**
   * ⚠️ THE FRAME HAD NO COMPOSITION VOCABULARY AT ALL, only shot registers (WHAT is depicted)
   * and the Reels safe bands. So the layout was improvised per ad: live 2026-09-23 one ad
   * invented a left/right split and the other divided nothing, arriving as a flat colour field
   * with a headline on it. A top-and-bottom split and a banner had never once appeared, because
   * nothing had ever offered one.
   *
   * ⚠️ AND IT IS NOT PART OF THE TEXT BLOCK, WHERE IT FIRST WENT. How the frame is divided is a
   * fact about the PICTURE. Sat under `if (text.length)` it reached only the ads that carry a
   * drawn headline, so the ad with nothing written on it — the one with the least to distract
   * from a picture that fills the frame — was the one told nothing about filling it.
   */
  parts.push(
    "",
    "[HOW THE FRAME IS DIVIDED]",
    `Pick one and build the shot into it:\n${FRAME_DIVISIONS.map((d) => `- ${d}`).join("\n")}`,
  );
  if (assignedDivision) {
    /**
     * ⚠️ ASSIGNED, NOT OFFERED, AND THE ROTATION IS THE WHOLE MECHANISM. `registerForAdIndex`
     * exists because a free choice over a list converges: four ads for one product "converged
     * on whichever register read most obvious and came back as four versions of the same
     * shot". A menu a model picks from freely is a menu it picks the first entry from twice.
     */
    parts.push(
      `Start from this one: ${assignedDivision}. It is a starting point, not a lock — take another if the `
      + "shot argues for it, and say so in the prompt rather than drifting.",
    );
  }
  /**
   * ⚠️ THE PICTURE IS NOT A DETAIL. Owner call 2026-09-23, on a frame whose whole visual
   * argument was "two small ad thumbnail rectangles" on half a frame: too small to read at feed
   * size, which makes it decoration rather than the argument. A picture that has to be squinted
   * at is one nobody sees at all.
   */
  parts.push(
    "Whatever the division gives the picture, the picture FILLS it. Set the subject large enough to "
    + "read at a glance on a phone — a thumbnail tucked into a corner is a detail, and a detail cannot "
    + "carry an ad. Where the picture and the type compete for room, the picture takes it: words are "
    + "the thing the reader has already decided to skip.",
  );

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
      /**
       * ⚠️ "AS MANY LINES AS IT NEEDS" REWARDED LENGTH AND ATE THE PICTURE. Both
       * headlines in the 2026-09-10 run were 12 to 13 words, so both took this
       * branch, and ad 1 came back as eight lines in a narrow left column all at one
       * size: "You / approve / every ad / before it / goes live. / It's still / your
       * / brand." A headline set at one size across eight lines is not a headline,
       * it is a paragraph in a big font, and it pushed the picture into whatever was
       * left. The answer to a long phrase is TWO SIZES, not more lines — which also
       * makes `scale contrast` reachable in TYPE_TREATMENTS for the first time, a
       * menu entry sitting at about 1% usage across 214 measured ads.
       */
      ? "The headline is a full phrase. Set it as TWO SIZES, not one: the three or four words "
        + "carrying the claim at display size, the rest at a fraction of it beneath, so the frame "
        + "gets a headline and a subhead rather than one block of type. Anything that holds two "
        + "sizes works — staggered highlight blocks, a floating plate, a caption, bare type on "
        + "negative space. At least half the frame stays picture. Avoid only the treatments built "
        + "for 1-3 word punches: a burst or a small badge."
      : "The headline is short, so the punchy treatments are all on the table — a burst, a "
        + "stat set enormous, a corner tag — as well as anything above.";
    parts.push(
      "",
      "[TEXT THAT MUST APPEAR IN THE IMAGE — AND NOTHING ELSE]",
      text.join("\n"),
      "Quote each string EXACTLY as written above. Decide where each sits and how it is set, and "
      + "say it precisely.",
      // ⚠️ THE STRINGS WERE PEERS, AND PEERS GET DRAWN THE SAME SIZE. The budget lists a
      // headline, two callouts and a button with nothing said about relative weight, so
      // every one of them came back as its own plate or pill at roughly one size. Measured
      // on four ALO prompts shipped 2026-09-09: "two callout pills ... with white text",
      // "staggered white highlight blocks", "a white rounded pill button" — three pieces of
      // furniture, one hierarchy short of a designed ad.
      //
      // Compare the ads the owner holds up as the bar (NoMo, 2026-09-08): a display line, a
      // kicker a quarter its size, and a spec line in fine print joined by middots. Same
      // number of words, three clearly different sizes, and only ONE of them sits on
      // anything. That difference is most of what "designed" means here.
      //
      // ⚠️ NO NEW STRINGS. This file already records the budget as over-subscribed — nine
      // strings competing for one square, with the overflow silently dropped. So this
      // changes how the EXISTING strings are set and adds nothing to render.
      "These strings are a HIERARCHY, not a row of equals, and setting them at one size is the "
      + "commonest way an ad reads as a caption pasted over a picture. The headline is the "
      + "largest thing in the frame by a clear margin. The callouts are the smallest: set them "
      + "as one quiet line of fine print with the items separated by middots, unless this shot "
      + "genuinely needs them pointing at two different places. The reassurance is the quietest "
      + "thing in the frame. Three clearly different sizes, and only the ones that need a surface "
      + "get one.",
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
      /**
       * ⚠️ THE BAN IS ON REPEATING, NOT ON EXPLAINING, AND IT WAS BEING READ AS BOTH.
       *
       * Read strictly, the line above forbids a SECOND PHRASING of the same claim. Read at
       * speed, which is how a model reads it, it lands as "one line in the frame" — and that
       * is what shipped. Live 2026-09-22 a picture's entire text was "Which ad paid off?":
       * five words, a question, and a stranger could not tell whether it was about Meta,
       * Google, a spreadsheet or a course.
       *
       * ⚠️ AND IT NOW PULLS AGAINST A RULE THAT HOLDS THE FRAME TO SAYING WHAT IS SOLD. Two
       * instructions in one prompt disagreeing is how the weaker one quietly wins, so the
       * permission is stated rather than left to be inferred from a prohibition.
       *
       * Owner call 2026-09-22: clarity over brevity wherever the two compete. A line short
       * enough to be missed is not economical, it is wasted.
       */
      /**
       * ⚠️ THE FRAME IS OFTEN THE WHOLE AD, AND THAT IS A FACT ABOUT THE MEDIUM RATHER THAN
       * A RULE ANYONE INVENTED. Meta's own placement specs: in Reels and Stories the
       * description does not render at all, and the recommended primary text for Facebook
       * Reels is 40 characters. So for a large share of delivery, the copy the owner
       * approved is collapsed behind a tap or absent, and the picture is everything the
       * reader gets. Stated as the fact it is, because a designer who knows why a
       * constraint exists solves for it instead of satisfying it.
       */
      "In Reels and Stories the ad's description is not shown at all and its body copy is cut to "
      + "about 40 characters, so for much of where this runs the picture IS the ad. Design it to "
      + "work with no copy beside it at all: someone who sees only this frame, for a second, "
      + "should be able to say what is being sold and why they would care. "
      + "The headline given to you is the ad's HOOK — the line that has to stop a scroll — so it is "
      + "the largest thing in the frame and the first thing read. "
      + "A second line that ADDS something is not a repeat and is wanted: what the thing actually "
      + "is, what it costs, what they get. Say it plainly and small, under the headline, in this "
      + "business's own words for itself. A frame a stranger can read without already knowing the "
      + "brand beats a shorter one every time — length is only worth saving when nothing is lost "
      + "with it.",
      /**
       * ⚠️ AND IT IS HANDED THAT LINE RATHER THAN ASKED TO INVENT ONE. The ad already has a
       * field whose whole job is naming what is sold — the headline, which is checked for
       * exactly that one step earlier. Asking the art director to come up with a second
       * one, from a hook deliberately written about the reader's life instead of the
       * product, is asking it to rediscover a sentence sitting three feet away. It did not:
       * measured 2026-09-22, three frames out of three said nothing while their own
       * headlines read "Blot finds your winning Meta ad".
       */
      // Guarded here rather than only at the call site: a whitespace-only line is truthy,
      // and would put an empty pair of quotes in front of the model as though it were copy.
      ...(String(supportingLine || "").trim() ? [
        `That second line is already written. The ad's headline is "${String(supportingLine).trim()}" — it is what this `
        + "business says it sells, in its own words. Set it in the frame under the hook, small and plain. "
        + "Use different words only if they say what this is at least as clearly to someone who has never "
        + "heard of it.",
      ] : []),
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
      + "a customer: the audience being targeted, the step the work has reached, the state a thing is in.",
      /**
       * ⚠️⚠️ THIS SENTENCE USED TO COMMISSION THE FABRICATION IT WAS LATER STRIPPED FOR.
       *
       * It ended "the campaign's own name, the figure a bar has reached" — an instruction to
       * letter a campaign name and a number into the frame, given to an art director working
       * for an advertiser who has never run the campaign. There is no real name and no real
       * figure, so it invented one, every time, fluently.
       *
       * Measured on the 2026-09-23 dogfood: ad 0 was drafted three times and invented a spend
       * figure on all three — "$3,840 spent", then a panel reading "$4,840", then "a total
       * spend figure" — and each one cost a full re-direct call before being stripped. Another
       * ad in the same set rendered a report card reading "Summer Promo — Broad", a grade of
       * "D", and "No clear winner after 18 days of spend", none of which `figuresIn` can even
       * see, because a letter grade and a day count are not money, percentages or multiples.
       *
       * The check downstream was never wrong. It was refereeing an instruction that could not
       * be obeyed, and the third exit is the worst of the three: a stripped figure leaves a
       * labelled slot with nothing in it, which is a blank cheque the render cashes — see the
       * stripper's own note in artDirectAd, and the live scene that came back showing "$2,150"
       * and "300% ROAS" for a product that had never run an ad.
       *
       * So the numbers that exist are NAMED here, before the scene is written, which is the
       * one thing this file has repeatedly found does work (see THE MEDIUM). An art director
       * that knows it has $59 and seven days composes a shot those two numbers can fill.
       *
       * ⚠️ POSITIVE, AND IT NEVER NAMES WHAT WENT WRONG. A prohibition summons the thing it
       * forbids — this file has the scar where "No figures, no percentages" was rendered INTO
       * a frame. So this says what the interface DOES carry.
       */
      (availableFigures || []).length
        ? `The only numbers anywhere in the frame are this advertiser's own, exactly as written: ${availableFigures.join(", ")}. `
          + "Everywhere else the interface carries its meaning without them: a status in plain language, a step name, "
          + "a bar filled part-way, a chart whose bars carry the meaning by their height."
        : "This advertiser has no figures to show, so the interface carries its meaning in words and shapes: a status "
          + "in plain language, a step name, the audience being targeted, a bar filled part-way, a chart whose bars "
          + "carry the meaning by their height. It reads as a real screen because the states on it are real, not "
          + "because a number is sitting on it.",
      /**
       * ⚠️ AND THE SAME IS TRUE OF EVERY NAMED THING, WHICH NO GATE SEES AT ALL.
       *
       * `figuresIn` recognises money, percentages and multiples. It is blind to a campaign
       * called "Summer Promo — Broad", a grade of "D", a verdict of "No clear winner", and a
       * feature the product does not have — all of which shipped on 2026-09-23 inside a
       * picture that passed every check in the pipeline.
       *
       * A depicted interface is a claim about what the product does, so it can only show what
       * it really does. Stated once, positively, alongside the figures rule it belongs with.
       */
      "A screen in the frame shows this product doing something it really does, labelled the way it "
      + "really labels it. Where the shot needs an example — something being worked on, something "
      + "finished — it is an ordinary one the reader would recognise from their own business, and it "
      + "is the reader's, not a result this advertiser is claiming to have produced.",
      /**
       * ⚠️ AND A STRANGER IS READING THEM, WHICH IS THE HALF THE RULE ABOVE LEAVES OUT.
       *
       * "In its own words" is right about where the words come from and silent about who
       * receives them. Every ad this path builds runs to a cold audience — people who have
       * never seen this business, are not looking for it, and will not see it again. A line
       * that only carries meaning to somebody already inside the product reaches them as
       * decoration: correct, rendered beautifully, and saying nothing.
       *
       * Live 2026-09-22: the headline said what the reader had lived ("Spent the budget. Got
       * nothing back.") and the panel under it read like the product's own status page. The
       * copy had been moved to the buyer's side one step earlier and the picture had not,
       * because nothing on this pass knows who is reading.
       *
       * Positive and general, per this file's own rule: the test is whether a stranger could
       * read the line and know what it means, not a list of words to avoid.
       */
      "Those scene words reach a stranger who has never seen this business and is not looking "
      + "for it, so each one has to carry its own meaning on sight: a thing named the way a "
      + "customer would say it, a number they can size up without context, a state they can "
      + "read without knowing the system behind it. Write what the reader would recognise from "
      + "their own life, never the label the business uses internally for the same thing.",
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
      // ⚠️ THE QUOTATION MARKS GOT DRAWN — live 2026-09-08. A Blot ad rendered a row reading
      // Spend: "$59 / mo" with the quote characters visible in the picture, while the rows
      // above it (Campaign: Summer Launch) came back clean. This block tells the art director
      // to QUOTE every string it wants rendered, and nothing anywhere said the marks are
      // delimiters rather than content — so a nested quote inside a row was copied through as
      // literal punctuation. Stated positively, as what gets drawn, because "the quotes do not
      // appear" is a negation the scene would mirror.
      "Write those words out. Any lettering a reader could make out is quoted in the scene exactly "
      + "as it will appear, so the words in the picture are the ones you chose. The quotation marks "
      + "show where a string starts and ends, and what gets drawn is the words between them. "
      /**
       * ⚠️ THIS SENTENCE COMMISSIONED THE WORD IT WAS TRYING TO PREVENT.
       *
       * It used to end "the scene says it reads as illegible, and it stays that
       * way." The art director did exactly that: the approved scene for ad 1 on
       * 2026-09-10 contains "a short illegible headline above it", and the finished
       * image renders the literal words "Ellegible headline with a coffee butrmu
       * tare." — in a shipped ad, for an ads product.
       *
       * This file already documents the failure class four separate times: asking
       * for a "Progress bar" drew the words "Progress bar", asking for a "Campaign
       * name" drew the form label. An image model has no way to distinguish a word
       * describing an area from a word to letter into it, so the fix is never a
       * better prohibition — it is to describe the MARK instead of naming the state.
       */
      + "Where lettering is texture rather than content — a page held at an angle, type too "
      + "small to read, a screen seen from across a room — do NOT name the state. Describe the "
      + "mark: even grey rules where lines of type would be, a soft band of tone, a field of fine "
      + "texture. Words like illegible, unreadable, placeholder or lorem ipsum get drawn as "
      + "themselves, because the model letters what it is given.",
      lengthNote,
      "",
      /**
       * ⚠️⚠️ THE TYPE MENU COMES FIRST, AND UNTIL 2026-09-09 IT DID NOT EXIST.
       *
       * OVERLAY_TREATMENTS below is a list of CONTAINERS: eleven of its sixteen entries
       * name a shape that sits behind the words — block, plate, bar, pill, card, badge,
       * burst, tag, bubble, scrim, banner. So the only questions ever asked about text
       * were what shape holds it and where that shape goes, and across 214 ads in sixty
       * days the answers were "pill" (135) and "highlight blocks" (91), while all caps
       * appeared twice, emphasis on one word twice, and condensed lettering never.
       *
       * Splitting HOW from WHAT is the same move OVERLAY_PLACEMENTS made when it split
       * WHERE from WHAT, and that note records why: the menu described styles, so the
       * model reached for the shapes whose placement was obvious and every ad came out
       * as a bar at the top. One axis produces one look.
       *
       * It goes ABOVE the container menu on purpose. Decided second, the setting becomes
       * whatever fits the pill that was already chosen.
       */
      renderTypeMenu({ businessType }) || null,
      "",
      "[AND WHAT SITS BEHIND THEM — AND WHERE IT GOES]",
      OVERLAY_TREATMENTS.map((t) => `- ${t}`).join("\n"),
      "Then place it. Placement is a separate choice and it is most of what makes a set feel "
      + "varied:",
      OVERLAY_PLACEMENTS.map((p) => `- ${p}`).join("\n"),
      "Pick the combination that suits this ad's reader and this shot. VARY BOTH ACROSS THE SET — "
      + "a cohort where every ad is a full-width bar across the top looks like a template, and the "
      + "layout stops being a variable you are testing. Check what the other ads already took "
      + "before you choose, and go somewhere else. A full-width bar is ONE option among many, not "
      + "the default.",
      // ⚠️ THE BEST TREATMENT ON THE LIST NEEDS TO BE DECIDED BEFORE THE SHOT IS, and nothing
      // said so. "bare type on negative space" closes with "Needs a shot with room built in
      // for it", which reads as a cost to be checked rather than a thing to plan, so the
      // treatment loses to whatever can be stamped on afterwards — a plate, a pill, a bar.
      // Every ad the owner points at as the bar sets its type straight onto a painted wall or
      // an open field that the photograph was framed to leave. Ordering is the whole fix:
      // decide the type first and the shot has room; decide the shot first and it never does.
      "Type set bare on the picture, with no plate or bar under it at all, is the treatment that "
      + "most reliably reads as designed rather than stamped on — and it is a decision about the "
      + "SHOT, not about the text. If you want it, frame the shot to leave the room: a painted "
      + "wall, a floor, an open sky, a wide surface. Choose the treatment first and build the "
      + "composition around it.",
      stage && AWARENESS_CHROME[stage] ? `For this ad's reader: ${AWARENESS_CHROME[stage]}` : null,
      /**
       * ⚠️ THE OLD LINE HERE READ "draw it as a solid rounded pill with the label inside,
       * sized and placed the way a finished ad would" — which is a drawn button, and Meta's
       * Nonexistent Functionality policy covers precisely that. It is replaced rather than
       * deleted because the space it filled is real: a claim set large with nothing beneath
       * it is the unfinished frame the `big type` registers kept coming back as.
       *
       * Written as a JOB and a SIZE, never a shape. Naming a pill, a badge or a tag here
       * would summon the container the same way "Progress bar" did.
       */
      reassurance
        ? "The reassurance is the last thing a reader needs before they act, so set it plainly "
          + "and small — the quietest lettering in the frame, sitting under the claim or beside "
          + "the mark. It states a fact about what happens if they say yes. Meta draws this ad's "
          + "actual call-to-action beneath the picture, so the frame's job is to make saying yes "
          + "feel safe rather than to ask a second time."
        : null,
    );
  } else {
    parts.push(
      "",
      "[TEXT]",
      "This ad carries NO text in the image. Do not invent a headline, caption, label, or "
      + "tagline. The picture has to argue on its own.",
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
  /**
   * ⚠️ THE OWNER'S OWN PICTURE, ON A DEPICTED SCREEN. Restored after it was deleted
   * by mistake while the Creative Studio was being removed: it shares a region of
   * this file with the style-reference block and has nothing to do with the studio.
   * screenCanHoldAPicture.test.js is what caught it.
   *
   * ⚠️ CLAIMED BY ROLE, NEVER BY AN ORDINAL. The attachment list varies (nought to
   * two product photos, this, then the logo), so any position written here goes
   * stale the moment a caller attaches a different number of things. The logo keeps
   * "LAST", which is the one ordinal in this file.
   */
  if (hasScreenImage) {
    parts.push(
      "",
      "[A PICTURE OF THE OWNER'S TO PUT ON A SCREEN]",
      "One of the attached images is a finished picture of the owner's, and it is "
      + "neither the product nor the logo. It belongs ON a screen inside this shot — a "
      + "phone, a laptop, a monitor — reproduced exactly as given, the same crop and the "
      + "same content.",
      // Without this the block reads as an instruction to output the attachment itself.
      "Everything around it is yours to design: whose hand, what room, what light, how "
      + "close. The picture is reproduced; the ad it sits inside is still an ad you compose.",
    );
  }

  /**
   * ⚠️ A LOOK, NOT A SUBJECT, AND NOT A LAYOUT TO COPY. A caller can point at a
   * picture whose feel it wants moved toward. It is deliberately NOT an identity
   * lock: anchoring a set of ads to one image returns the same ad N times with
   * different lighting.
   *
   * ⚠️ IT INFLUENCES THE WRITTEN SCENE, NOT THE RENDER. The reference reaches this
   * model (which can see it) and stops there — it is never handed to the image model
   * alongside the product, because a second unexplained image gets collaged in. What
   * survives is this model's description of what it liked, which is exactly the
   * amount of influence "reference" should mean.
   */
  if (hasStyleReference) {
    parts.push(
      "",
      "[A REFERENCE THE OWNER LIKED — READ IT FOR FEEL, DO NOT COPY IT]",
      "The LAST image provided is a picture whose look the owner wants to move toward. "
      + "Take from it only the qualities that would survive being described in words: the "
      + "light, the palette, the level of styling, how close the camera sits, how much empty "
      + "space it leaves. Then write THIS ad's own shot.",
      // Stated as what to do. Naming the failure ("do not copy the layout") is how a
      // layout gets copied — the same doctrine the craft lines follow.
      "Its subject, its composition and any words in it belong to that picture and stay "
      + "there. This advertiser's own product and this ad's own angle decide what is in "
      + "frame.",
    );
  }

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
    /**
     * ⚠️ AND WHY IT DID NOT LAND. Without this a frame rejected for saying nothing came
     * back saying nothing in a different register — the fault was known at the moment the
     * redraw was requested and simply never travelled with it.
     */
    const faults = (replacingFaults || []).filter((f) => typeof f === "string" && f.trim());
    if (faults.length) {
      parts.push("What was wrong with it:", ...faults.map((f) => `- ${f}`), "Fix that. A new register that repeats the same fault is not a fix.");
    }
  }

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
        // ⚠️ "a button" USED TO SIT IN THIS LIST and it read as an invitation to draw one.
        // A control inside a depicted interface is fine and is covered by the brand lock
        // below; an ad-level pill is what Meta's Nonexistent Functionality policy catches.
        + `on the type, a plate behind it, a rule, one object, the chrome of a screen the ad `
        + `depicts. Painting the `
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
    /**
     * ## ⚠️ THE BRAND'S WEB GROUND IS NOT THE AD'S GROUND, AND SAYING IT WAS MADE
     * EVERY AD WHITE
     *
     * This line used to read "This is the surface this ad sits on unless the shot
     * genuinely needs another". For this account `brand_colors.neutral` is
     * [{"hex":"#FFFFFF"}], GROUND_ROLES contains "neutral", so the sentence
     * rendered as "Ground the brand's own pages sit on: #FFFFFF / This is the
     * surface this ad sits on". Both ads in the 2026-09-10 run came back white on
     * white: ad0 an #F7F7F8 headline band over a grey and white split, ad1 a white
     * column against an off-white field. The square-divide rule had asked the art
     * director to name the colour on each side and it named the same colour twice.
     *
     * The block's own closing line already said "Choose the ground this ad sits on
     * ... two ads for one business should not open on the same field", 170 lines
     * below. The sentence with the hex in it won, because a named default always
     * beats an invitation.
     *
     * ⚠️ AND THE MISSING FACT IS THE ONE THAT DECIDES IT: the feed this ad competes
     * in is white. A white frame has no edge against it. That was never stated
     * anywhere in 5,409 words of brief.
     */
    brandGround.length
      ? `Ground the brand's own pages sit on: ${brandGround.join(", ")}\nThat is what a reader `
        + `lands on after the click, so the ad has to read as the same company. It is NOT `
        + `automatically this ad's ground. The feed this ad competes in is white, so a white or `
        + `near-white frame has no edge against it and the scroll goes straight past. Choose THIS `
        + `ad's ground for THIS shot — a deep field, a saturated one, a real surface — and let the `
        + `brand's own colours carry the type, the plates and the mark, so the two still read as `
        + `one company. It is also what type takes when it sits ON an accent — white words on a `
        + `coloured pill are that pair working normally.`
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
      // ⚠️ "buttons and CTAs" was ad-level furniture and is now scoped to the interface the ad
      // DEPICTS, which is where a real control legitimately lives. The list still has to name
      // it or a screenshot's own chrome drifts off-brand, which is what this block exists for.
      + "type, the headline plates and highlight blocks it sits on, the logo, the controls inside "
      + "an interface the ad depicts, badges, tags, callouts, arrows, rings, underlines and "
      + "borders. Write the hex into the "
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
            + "and their close neighbours. Type, plates, interface controls and marks stay flat "
            + "and exact, so "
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

  /**
   * ⚠️ THE SAME CONTRACT AS THE QUOTE ABOVE, ONE CATEGORY WIDER — and it never existed.
   *
   * `proof on the wall` has said "Set ONLY the proof points given to you, word for word"
   * since it shipped, and no block above it ever gave the art director a proof point. That
   * is the precise construction the testimonial block was built to avoid: an instruction to
   * set content, with no content supplied, aimed at a model that will fill the gap fluently.
   * A fabricated customer count is a false claim in a paid ad, invisible to a validity gate
   * because the glyphs render perfectly and only the sentence is untrue.
   *
   * Verbatim and capped. Rounding "5,450+ businesses" to "over 5,000" is a claim the owner
   * did not make, and a second credential stacked in to fill the frame is the same defect as
   * the invented badge — so the words arrive exactly as stated and the frame stays quiet.
   */
  const statedProof = (Array.isArray(proofPoints) ? proofPoints : [])
    .map((p) => (typeof p === "string" ? p : p?.claim))
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter(Boolean)
    .slice(0, 4);
  if (allowProof && statedProof.length) {
    parts.push(
      "",
      "[PROOF THIS ADVERTISER HAS EARNED — THEIR OWN WORDS]",
      statedProof.map((c) => `- ${c}`).join("\n"),
      "The owner stated each of these, so each one is true and may be set as type in the frame. "
      + "Set them exactly as written, figures and all: a rounded number is a different claim. ONE "
      + "is usually the whole ad — a single credential set large argues harder than three "
      + "stacked. Anything you set from this list counts as designed ad text. Where this ad "
      + "argues something else, the picture belongs to that argument and these stay in reserve.",
    );
  }

  // ⚠️ SORTED BY AWARENESS, NOT FILTERED BY IT. This is the ONE art-director call
  // that knows which reader this ad is for, so it is the right place to say which
  // shots do real work for them. Every shot stays listed and stays pickable — the
  // block below explicitly tells the model the menu is not a boundary, and a
  // silently shortened menu would contradict that while looking identical.
  // ⚠️ allowProof RIDES HERE, and its absence was the bug. Every other gate on this menu
  // was threaded through and this one was not, so the two shots that assert a credential
  // stayed listed for advertisers who have none. The rotation filters from the same opts
  // (see registerForAdIndex), so a gated shot can never be assigned either.
  const registerMenu = partitionShotsByAwareness(
    registersForBusinessType(businessType, { allowPersonIdentity, allowTestimonial, allowProof }),
    stage,
  );

  /**
   * ⚠️⚠️ THE MISSING STEP BETWEEN "WHAT THIS BUSINESS IS" AND "WHICH SHOT" — added 2026-09-08,
   * owner's read after dogfooding three business types.
   *
   * Every register on the menu below is a way to FRAME evidence, and the whole menu presumes
   * the evidence is already known. It never is. So the art director invents something at the
   * last second while juggling fifteen formats, and invented evidence is generic: live, a Blot
   * ad's phone carried a stock outdoor-dining photo over "Drive more conversions with less
   * effort", which is a sentence any adtech company could run and no buyer would believe.
   *
   * Owner's framing, and it generalises past the example that prompted it: "if it knows blot is
   * an ai agent for meta ads, showcasing a good ad inside a mobile screen with a few words is
   * really strong." The strong part is not the phone. It is that the ad Blot MADE is the
   * evidence, and the phone is merely how you frame it. For an apparel brand the evidence is
   * the garment worn in the cold; for a plumber it is the pipe fixed; for a running app it is a
   * finished run with a real route on it. Same step, four different answers, none hardcoded.
   *
   * ⚠️ A REASONING STEP, NOT A NEW INPUT. It is derived here from facts the brief already
   * carries (what the business does, what it sells, who buys it, what this angle must prove),
   * so there is no schema change, no extra call and nothing to go stale. It is also committed
   * to in `evidence` BEFORE the prompt is written — see artDirectAd's schema, where key order
   * decides what the model settles first.
   *
   * ⚠️ ABOVE THE MENU ON PURPOSE. Put after it, this would be one more consideration competing
   * with fifteen named formats, and this file's whole history is that the specific, earlier
   * instruction wins.
   */
  parts.push(
    "",
    "[WHAT THIS BUSINESS CAN PUT IN FRONT OF A BUYER]",
    "Before you pick a shot, decide the ONE concrete thing this advertiser could put in front of "
    + "a buyer that argues harder than any sentence could. It is something real this business "
    + "makes, does, or hands over. When the product MAKES something, the made thing is usually "
    + "it, and a good example of it IS the demonstration. Name it in `evidence`, then build the "
    + "frame around it.",
    // Stated as what the step buys, not as a warning about skipping it.
    "This is what separates a frame only THIS company could run from one that looks like its "
    + "category. You already have what the business does, what it sells, who buys it and what "
    + "this angle has to prove, which is enough to name something specific.",
    "The menu below is how you FRAME that thing. It is not a substitute for having one.",
    "",
    "[PICK HOW THE PICTURE ARGUES]",
    registerMenu.fits.map((r) => `- ${r}`).join("\n"),
    registerMenu.stretch.length
      ? `\nA stretch for this reader, because ${registerMenu.reason}. Still available, and worth `
        + "taking when this angle specifically earns it:\n"
        + registerMenu.stretch.map((r) => `- ${r}`).join("\n")
      : null,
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
    // ⚠️ THE AWARENESS SENTENCE THAT USED TO LIVE HERE IS GONE, and removing it is
    // the point rather than a tidy-up. It read "someone who doesn't know the problem
    // exists needs to SEE the problem, so a problem moment or a before/after does
    // real work there" — which now DIRECTLY CONTRADICTS the menu above it, where
    // before/after is listed as a stretch for an unaware reader (a before/after is a
    // comparison, and AWARENESS_GUIDANCE puts comparison at solution_aware).
    //
    // Two orders about the same decision, one structural and one in prose, is the
    // failure this file has hit three times: the model commits to neither. The menu
    // is now sorted by awareness, so awareness has already been said, in the one
    // place that cannot be compressed away.
    "Choose the one that sells THIS angle hardest. A set should spread across several; the same "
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
    // ⚠️ HOW THE FRAME DIVIDES, for the types with nothing real to photograph. Empty for
    // ecommerce and local_service, where the photograph already is the composition — see
    // COMPOSITION_BY_TYPE for the side-by-side that decided the scope.
    compositionFor(businessType) || null,
    // ⚠️ THE FINISH SITS INSIDE THE MEDIUM BLOCK, for the same reason the craft floor
    // does: stated BEFORE the scene is written, the art director composes a shot that
    // already satisfies it. Appended afterwards it would be a rule arguing with a
    // scene that is already specific, and the scene wins every time.
    //
    // It goes AFTER the craft line so the two read as one instruction: craft says what
    // the picture is made of, finish says how it is lit. Neither names a subject.
    // `|| null` so the block filter drops it rather than leaving a blank line —
    // parts.filter only strips null, not "".
    // ⚠️ A MENU NOW, NOT ONE INJECTED LINE. Until 2026-09-08 exactly one finish reached the
    // brief and nobody chose it: the surface that could pass a preference is deleted, and a
    // chat ad always runs at adIndex 0, so the rotation was a constant. Each awareness stage
    // was pinned to a single look and two of the five finishes were unreachable by anything.
    // The pick belongs to the model that can see the product; the rotation survives inside the
    // block as a starting point so a cohort still spreads. See renderFinishMenu.
    renderFinishMenu({ awareness: stage, startingPoint: finishStartingPoint }) || null,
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
        // ⚠️⚠️ THIS SENTENCE WAS A PHOTOGRAPHIC BRIEF, AND IT BANNED THE FLAT MOCKUP.
        // "A neutral slab of aluminium or glass ... described by its material and finish" can
        // only describe real hardware, and CRAFT_BY_TYPE said physical things are photographed
        // rather than drawn. Between them the drawn device frame — a rounded rectangle with an
        // even bezel, which is what most software ads actually use — had nowhere to exist, even
        // though `interface hero` has asked for a "minimal device frame" the whole time.
        // Both treatments are now named, and the trademark protection that was the real point
        // of the sentence is stated once and covers either.
        //
        // ⚠️ "AND OFTEN THE BETTER ONE" IS GONE, DELIBERATELY. It was added to break the
        // laptop-in-every-ad monoculture, and the thing that actually broke that was making
        // this whole block conditional on the shot showing an interface, plus taking the
        // hardware mandate out of the craft line. What the clause did afterwards was put a
        // thumb on the scale against the device shot, which is the shot the owner was asking
        // for. Stated level: all three are good answers and the shot decides.
        + "A phone, browser or computer in the frame is drawn one of two ways, and you say "
        + "which: FLAT, as a designed mockup — a plain rounded rectangle with an even bezel, in "
        + "this ad's own palette — or PHOTOGRAPHED, as a neutral slab of aluminium or glass with "
        + "a blank lid and a blank bezel. Either way it is an unbranded, generic one described by "
        + "its shape and finish. A screen with no device around it at all is equally good: the "
        + "hardware is a prop and the interface is the argument."]
      : []),
    /**
     * ⚠️⚠️ HOW THE SQUARE DIVIDES, AND IT IS A SOFTWARE-ONLY PROBLEM.
     *
     * A photograph of a jacket carries no lettering, so a headline set over it competes
     * with nothing. An interface is ALREADY FULL OF TYPE — labels, buttons, column
     * headers, its own headline — so a headline set on the same field is one typographic
     * system laid over another, and the ad reads as a caption pasted onto a screenshot.
     * Dogfooded 2026-09-09 on two live SaaS renders built from real product screenshots:
     * both pictures were good, both LAYOUTS were the same failure, and the owner's read
     * was "the text on top of the two images doesn't seem like it fits".
     *
     * ⚠️ THE MENU ALREADY HAD THE ANSWER AND IT KEPT LOSING. `colour field split` has sat
     * in OVERLAY_TREATMENTS the whole time — one structural option among sixteen mostly
     * non-structural ones, picked by a model that had already decided the shot. Same
     * shape as every other lesson in this file: a rule that competes inside a menu loses
     * to a rule stated in the medium block, and the fix is to move it, not to reword it.
     *
     * ⚠️ THE SHAPES THEMSELVES MOVED TO [HOW THE FRAME IS DIVIDED], which is not gated on
     * business type and rotates one per ad. Research on what actually runs (Meta Ad Library
     * teardowns, Sept 2026) names the band, the left/right split and the inset panel as the
     * three shapes B2B software ads take; all three are on that menu, alongside the
     * horizontal split and the banner that no ad had ever been offered.
     *
     * ⚠️ NAMED AS COLOUR AND CONTENT, NEVER AS GEOMETRY. This file has drawn its own
     * instructions before — "fills the frame with deliberate weight and margin" came back
     * as a white border, "Progress bar" came back as the words. So each option says what
     * is ON each side, and the closing line says where the type goes rather than where it
     * must not.
     */
    /**
     * ⚠️⚠️ THIS WAS A SECOND MENU DECIDING THE SAME THING, AND IT RECOMMENDED THE FAILURE.
     *
     * It listed four divisions of its own — a side field, a band, an inset panel, and "one
     * undivided field", of which it said "the last is the hardest and the best when the shot
     * is framed for it". Live 2026-09-23, on a software record, ad 0 came back as an
     * undivided violet field carrying nothing but a headline and ad 1 as a side split: the
     * owner rejected both, and both were this list's top two entries.
     *
     * [HOW THE FRAME IS DIVIDED] above now covers all four shapes, assigns one per ad so a
     * set cannot converge, and says the picture fills whatever room it gets. Two blocks
     * deciding one thing is two layers deciding, and the older one was arguing for the
     * outcome the owner threw out.
     *
     * ⚠️ WHAT IS KEPT IS THE PART THAT IS ABOUT SOFTWARE RATHER THAN ABOUT LAYOUT. A
     * photograph carries no lettering, so a headline over it competes with nothing. An
     * interface is ALREADY FULL OF TYPE — labels, buttons, column headers, its own headline —
     * so a headline set on the same field is one typographic system laid over another, and
     * the ad reads as a caption pasted onto a screenshot. Dogfooded 2026-09-09 on two live
     * SaaS renders built from real product screenshots: both pictures were good, both LAYOUTS
     * were the same failure, and the owner's read was "the text on top of the two images
     * doesn't seem like it fits". That fact belongs wherever the division is chosen; the menu
     * that used to carry it does not.
     */
    ...(businessType === "saas" || businessType === "app"
      ? ["An interface is already full of its own type, so the headline needs a ground of its own: "
        + "whichever division this ad takes, the type sits on a flat colour that carries no "
        + "interface, and the interface keeps its own words."]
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
    /**
     * ⚠️⚠️ THE PICTURE RULE LOST TO THE CHROME RULE TWICE, and the second time it was my own
     * fix that lost — 2026-09-08, dogfooded.
     *
     * The first version of "a screen can hold a picture" was appended AFTER the chrome
     * paragraph below. That paragraph is long, specific, and carries worked examples ("a
     * status pill reading 'Active', a step name, a progress row filled part-way, a chart
     * whose bars carry the meaning by their height"). Live, the Blot ad came back with a
     * phone showing a stock photo under three lines of body copy, an "Active" pill and a
     * status row — the chrome rule's own examples, rendered faithfully, with the picture
     * sentence ignored. Exactly the failure this file documents everywhere else: the more
     * specific instruction wins, and position breaks the tie.
     *
     * So it stops being two rules competing and becomes ONE decision made up front, using
     * the device that has already worked twice in this file — name both options and make the
     * model say which. The chrome rule is now the SECOND half of a branch rather than the
     * default, so it can no longer win by being more detailed.
     */
    "A screen in this frame shows ONE of two things, and you say which in the scene: a "
    + "PICTURE, or the product's own CHROME. Decide it from what this business actually puts "
    + "in front of a customer.",
    /**
     * ⚠️ THE NESTED ARTEFACT IS THE PRODUCT DEMO, so its quality IS the argument.
     *
     * Owner's read on the live Blot ad: the outer frame was competent and the thing on the
     * phone was a stock photo with a paragraph of body copy. For an ad whose whole claim is
     * "we make good ads", a bad ad on the screen argues the opposite. The brief was spending
     * thousands of words directing the outer frame and one capped sentence on the artefact
     * carrying the claim.
     *
     * ⚠️ THE CAP WAS THE WRONG TOOL. "At most one short line" is a limit, and a limit tells
     * the model what not to exceed rather than what to make — so it produced body copy that
     * happened to be short-ish. What it needed was the same thing the outer ad gets: a
     * description of what a good one looks like. Stated as the finished artefact.
     */
    /**
     * ⚠️⚠️ I WROTE A SLOT AND THE MODEL DREW THE SLOT — 2026-09-08, dogfooded, and it is the
     * exact failure class this file documents in four other places.
     *
     * The first version said the nested picture has "one dominant line set large, one image,
     * and nothing else, not a placeholder". Two mistakes, both textbook:
     *
     *   "one image" NAMES A CONTAINER AND FILLS NOTHING. Same shape as the "Progress bar"
     *   caption and the "Campaign name" form label already recorded here: given a component
     *   with no content specified, the model draws the component. Live, the phone came back
     *   showing a headline, an EMPTY LILAC RECTANGLE where the picture belongs, and a button.
     *   Owner's read: "I asked for a product image, not a text block and a CTA."
     *
     *   "not a placeholder" NAMES THE FAILURE, which is the one construction this file warns
     *   about on every page — and it summoned a placeholder on the first run.
     *
     * The fix is the one that always works here: describe the CONTENT. A demonstration needs
     * something real to demonstrate, so the art director picks a concrete subject for the
     * nested picture and writes it the way it writes the main shot.
     *
     * ⚠️ AND A PHOTOGRAPH ALONE IS NAMED AS THE STRONG ANSWER. The owner wanted a product
     * image on that phone, not a miniature layout, and a picture with no chrome on it is both
     * the better ad and the one that renders without garbling anything.
     */
    "If it is a PICTURE: it is what this product actually makes or shows its customer, and you "
    + "describe what that picture DEPICTS as concretely as you describe the main shot — its "
    + "subject, its setting, its light, in a phrase. A demonstration needs something real to be "
    + "a demonstration OF, so choose a specific thing for it to show: a particular product on a "
    + "particular surface, a person mid-action, a real place. Very often it is a photograph and "
    + "nothing else, and that is the strongest version of it. Any words on it are ONE short "
    + "line, set large enough to read at the size it appears.",
    "If it is CHROME: "
    + "every word visible inside the depicted interface is one that belongs there: a label, a "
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
