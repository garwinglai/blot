/**
 * What a video AD is, as opposed to a moving picture.
 *
 * ## Why this exists
 *
 * Dogfooding 2026-08-11: asked for a reel of a pet pad, Blot produced a 5-second
 * slow push-in on the product against a white wall. It rendered cleanly, showed the
 * real product, and was worthless — nothing happened, nothing was demonstrated, and
 * there was no reason to keep watching. Worse, the push-in ran PAST the product: by
 * 3.2s the edges were cropped and the last frame was abstract red and blue stripes.
 * Five seconds of texture.
 *
 * That was not a model quality problem. The tool asked for a `motion_prompt` and got
 * exactly what it asked for. A camera move is not an ad, so the INPUT has to be the ad.
 *
 * ## One continuous action, because the model interpolates
 *
 * The clip that finally worked still smeared a dog into the pet mat at 3.15s. That
 * shot asked for three beats in five seconds, and a video model does not cut — it
 * interpolates every frame between what it is given, so a beat it cannot reach
 * smoothly becomes a morph. See `too_many_beats`: the fix is fewer beats or more
 * seconds, not a better prompt.
 *
 * ## The clip sells with the PICTURE. The words are a layer on top of it
 *
 * ⚠️ THIS SECTION ONCE READ "no burned-in marketing text", which was wrong twice over —
 * the renderer burns a timed hook onto every clip, and the owner prefers it that way
 * (call 2026-08-12, after watching both). The real rule is in CAPTION_FACTS: a title
 * card reads as a commercial, a few timed words read as a reel.
 *
 * What survives is the part about the SHOT: the picture has to carry the argument on its
 * own, because a clip that only makes sense once words explain it is a slideshow with a
 * video behind it. And the model is never asked for type — it cannot hold it steady.
 *
 * ## What is FACT here and what is not
 *
 * Per the same design note as formatSelectionPlaybook: this module does NOT decide
 * what the ad should argue. Which pain, which hook, which scene, whether to lead
 * with the problem or the product — that is the LLM's judgment from the real
 * product and the real audience, and a static rule would pre-bias every decision.
 *
 * What lives here is the two things the model must NOT get creative about:
 *   1. PLATFORM FACTS — safe zones, ratio, sound, duration. Measured, sourced, dated.
 *   2. CHECKABLE FAILURES — properties of the output that are wrong regardless of
 *      what the ad is arguing (the product cropped out of the last frame, motion
 *      with no stated purpose). These are things a shot can be read for BEFORE it
 *      renders, which is the only moment they are cheap to fix.
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-08-11",
  nextReviewDue: "2026-11-11",
  sources: [
    {
      what: "Reels-only split tests: 9:16 video with sound on beat still images at 99.9% confidence (ecommerce, retail, CPG)",
      url: "https://www.facebook.com/business/ads/facebook-instagram-reels-ads",
      kind: "meta_first_party",
    },
    {
      what: "Mobile video ad best practices; Reels default to Sound On",
      url: "https://www.facebook.com/business/help/144240239372256",
      kind: "meta_first_party",
    },
    {
      // ⚠️ READ THE QUALIFIER, it is the whole fact: "that do not look NATIVE". This was
      // once shortened to "no brand text", which is a different and wrong claim — see
      // CAPTION_FACTS for the distinction between a title card and a creator-style caption.
      what: "Text-heavy creative sees lower auction reach; Meta does not reward brand text overlays that do not look native; a clip that could pass as an organic Reel outperforms one that opens like a commercial",
      url: "https://adlibrary.com/posts/meta-ad-creative-best-practices",
      kind: "practitioner_consensus",
    },
    {
      what: "Burned-in CAPTIONS of spoken audio raise completion rate and CTR, and Meta recommends captions on Reels ads — the opposite of a branded text overlay",
      url: "https://www.facebook.com/business/help/188534925073536",
      kind: "meta_first_party",
    },
    {
      what: "Reels safe zone 14% top / 35% bottom / 6% sides (269 / 672 / 65 px on 1080x1920); 40% bottom when the ad carries a disclaimer",
      url: "https://www.facebook.com/business/help/188534925073536",
      // ⚠️ The percentages are consistently reported across many third-party guides
      // restating Meta's spec; Meta's own help pages state the zones but are not
      // reliably scrapeable. Treat the NUMBERS as high-confidence and re-verify at
      // the next review rather than as a first-party quote.
      kind: "widely_restated",
    },
  ],
};

/**
 * Reels/Stories interface overlays, as fractions of frame height/width. Text, price,
 * logo and CTA must sit inside what's left, or Meta's own UI covers the message.
 */
export const REELS_SAFE_ZONE = {
  top: 0.14,
  bottom: 0.35,
  sides: 0.06,
  /** A disclaimer pushes the bottom stack further up. */
  bottomWithDisclaimer: 0.40,
  /** The same zones in pixels at the canonical 1080x1920 frame. */
  px1080x1920: { top: 269, bottom: 672, sides: 65 },
};

/**
 * What may be put on top of a clip, and what may not.
 *
 * ⚠️ THIS USED TO BE A TWO-WAY SPLIT — brandedOverlay (never) vs spokenCaptions (always) —
 * and that split was wrong in a way that had the codebase contradicting itself: the
 * campaign path burns a timed hook / proof / ask onto every clip, which the old shape
 * called a "brandedOverlay" and forbade. One of them had to be a lie.
 *
 * The source says text-HEAVY creative gets lower reach and that Meta does not reward brand
 * text "that does not look native" — which is not a rule against words, it is a rule
 * against a COMMERCIAL. So the real line is not text vs no text. It is:
 *
 *   a full-frame title card / boxed banner  →  reads as an ad, don't
 *   a few timed words the way a creator captions their own reel  →  fine, and it is what
 *     reels actually look like
 *
 * Owner call 2026-08-12, after watching both: the plated version read better.
 */
export const CAPTION_FACTS = {
  // A slate, a boxed banner, a logo lockup, a price flash — the commercial tells.
  titleCard: { burn: false, why: "reads as an ad, not a post; text-heavy creative gets lower auction reach" },
  // Short timed lines inside the safe zone, no hard-edged panel. What textPlate.js draws.
  nativeTextOverlay: {
    burn: true,
    why: "what a real reel looks like; carries a hook -> proof -> ask timeline a single generated frame cannot",
    limits: "a few words per line, inside the safe zone, readable for its whole window, one treatment per clip",
  },
  spokenCaptions: { burn: true, why: "raises completion rate and CTR; Meta recommends captions on Reels ads" },
  falEndpoints: ["veed/subtitles", "fal-ai/auto-caption"],
  approxCostPerMinuteUsd: 0.10,
  // ⚠️ The one thing that is never negotiable, and it is a CAPABILITY fact, not taste:
  // no video model holds type steady, so the words are drawn in post and the model is
  // never asked for them. See textPlate.js.
  neverAskTheModelForText: true,
};

/** 5s reads as a loop, 15s is Meta's general recommended ceiling for feed video. */
export const DURATION_BOUNDS_SEC = { min: 5, recommendedMax: 15 };

/**
 * ⚠️ THE FACT THAT DECIDES THE RENDER PATH, and the one most likely to be missed.
 *
 * Image-to-video animates a starting frame, so the OUTPUT INHERITS THAT FRAME'S
 * SHAPE. A square product photo therefore cannot become a 9:16 ad through i2v —
 * verified live: a 2048x2048 photo came back as a 960x960 clip no matter what
 * aspect_ratio asked for. And 9:16 is what earns Reels delivery.
 *
 * Reference-to-video takes the product as a tracked reference and GENERATES the
 * scene around it, so it can compose a real product into a vertical frame with room
 * above and below for the message. That is the path for making an ad.
 *
 * So the choice is not stylistic:
 *   ad from a product photo        → reference-to-video (build a 9:16 scene)
 *   animate an approved ad image   → image-to-video (that image IS the ad already)
 */
export const RENDER_PATH_FACTS = {
  image_to_video: {
    inheritsSourceShape: true,
    canComposeNewScene: false,
    useFor: "animating an ad image the owner has already approved, at that image's own ratio",
  },
  reference_to_video: {
    inheritsSourceShape: false,
    canComposeNewScene: true,
    useFor: "building an ad around the real product, in the ratio the placement wants",
  },
};

/**
 * ⚠️ TWO KINDS OF AD CLIP, and they cannot be held to the same bar.
 *
 *   "scene"          built from scratch around the product (chat, reference-to-video).
 *                    Nothing has been approved yet, so the full bar applies: it must
 *                    demonstrate something, in one place, looking like a real post.
 *
 *   "approved_frame" animating an ad STILL the owner already approved (the plan-side
 *                    build and refresh, image-to-video). That still already carries the
 *                    angle, the hook and the art director's whole scene — it went
 *                    through the picture gate a moment earlier. And i2v cannot add an
 *                    action: you cannot walk a dog into a designed poster. So
 *                    camera-only motion is INHERENT here rather than lazy, and the
 *                    "must demonstrate" and "must look un-designed" checks do not
 *                    apply.
 *
 * ⚠️ What still applies in BOTH is the product staying whole. A push-in crops the
 * product out of its own ad whether or not the frame was approved — that is what the
 * first live clip did, and an approved still does not make a cropped last frame better.
 */
export const CLIP_MODES = ["scene", "approved_frame"];

/** Checks that only make sense for a clip built from nothing. */
const SCENE_ONLY_FAILURES = new Set([
  "motion_without_purpose",
  "reads_as_a_commercial",
  "location_or_subject_change",
]);

/**
 * The ONE motion for animating an approved still, shared by the campaign build and the
 * creative refresh so the two cannot drift apart — and so it cannot drift away from the
 * bar in this file, which the test suite asserts.
 *
 * ⚠️ IT PULLS BACK, IT DOES NOT PUSH IN. This constant used to read "the camera slowly
 * pushes in on the product with a gentle parallax", which is precisely the shot that
 * came back worthless from the chat path: a push-in runs PAST the product, and the last
 * frame — the one the viewer is left holding — was abstract fabric. Easing back ends
 * wide on the whole product instead, which is what the clean live render did.
 */
export const APPROVED_FRAME_MOTION =
  "Slow, premium pull-back: the camera eases back from the product to reveal the whole "
  + "frame, with a gentle parallax in the background. The product stays sharp, centred and "
  + "ENTIRELY in frame for the whole clip, never cropped by the move, and the last frame "
  + "shows all of it. No people, no added text, no scene change.";

/**
 * Failures a shot can be read for BEFORE it renders — the only moment they cost
 * nothing. Each is a property of the described shot, not a matter of taste, and each
 * one has been seen in real output.
 *
 * These are REASONS TO REWRITE, never hard blocks (see feedback: no hard blocks).
 * Blot names the problem, proposes the fix, and the owner still decides.
 */
export const SHOT_FAILURES = [
  {
    id: "product_lost_in_frame",
    // The live failure that prompted this file.
    test: "Does the move end ON the product, still recognisable — rather than past it?",
    why: "A push-in that runs past the product ends on texture. The last frame is what the viewer is left holding, and abstract fabric sells nothing.",
    // ⚠️ "ENDS ON IT" IS NOT "ENTIRELY VISIBLE", and conflating them cost an ad its ending.
    // Live 2026-08-13 the shot asked to lower the pad INTO an open drum and also to keep it
    // "whole and centered in frame the entire time" — which cannot both happen, because going
    // into a cavity means being partly hidden by it. The model obeyed visibility and rendered
    // the pad hovering flat above a CLOSED machine: no demonstration, and physically odd.
    // The rule is about the SUBJECT of the last frame, never about forbidding the product from
    // entering the thing the ad is about.
    fix: "Give the move an end point where the product is still the subject — going into the drum, held at its mouth, resting on the floor. It may be partly hidden by what it is going into; what it must not be is cropped out or pushed past.",
  },
  {
    id: "motion_without_purpose",
    test: "Does the movement show something a still could not?",
    why: "Drifting the camera over a static product is the signature of a generated clip. Motion earns its place by DEMONSTRATING — the pad going into the wash, the bed springing back, the lid closing.",
    fix: "Replace camera movement with an action that proves the benefit being claimed.",
  },
  {
    id: "needs_words_to_work",
    // ⚠️ THE REVERSAL, owner call 2026-08-11 and backed by delivery data. This check
    // used to REQUIRE on-screen text. It now requires the opposite. A reel that reads
    // as an organic post outperforms one that opens like a commercial, text-heavy
    // creative gets lower auction reach, and Meta does not reward brand text that
    // does not look native. The ad unit ALREADY has a copy layer — primary text and
    // headline, outside the video — so the clip never had to carry words.
    test: "Would this clip still sell if no words appeared at all?",
    // ⚠️ NOT "no text on the ad" — see CAPTION_FACTS. Short timed lines ARE burned on
    // afterwards, and the owner prefers them. This check is about the SHOT: the picture
    // has to carry the argument on its own, because the words are a layer on top of it
    // and a clip that needs them to make sense is a slideshow with a video behind it.
    why: "The argument has to be visible in what happens on screen. Text is added afterwards as a few timed lines, so a shot that only works once words explain it has nothing to explain.",
    fix: "Make the picture do the arguing: show the problem happening and the product solving it. Never describe text INSIDE the shot — no model holds type steady, and the words are drawn on in post.",
  },
  {
    id: "reads_as_a_commercial",
    test: "Could this pass as something a real person posted?",
    why: "Studio polish is the tell. Phone-shot framing, ordinary rooms and natural light consistently beat commercial-looking equivalents, because a clip that announces itself as an ad triggers the scroll.",
    fix: "Set it in a real home rather than a studio, hand-held rather than locked off, and drop the seamless-white-background look.",
  },
  {
    id: "message_under_the_ui",
    // Still live, but now it is about SUBTITLES and any incidental words, not a
    // headline card: Meta's own UI eats the top 14% and bottom 35%.
    test: "If anything readable appears (subtitles, a label), does it clear the safe zone?",
    why: "Meta's interface covers the top 14% and bottom 35% of a Reel. Anything there is hidden, not read.",
    fix: "Keep readable elements in the middle band.",
  },
  {
    id: "buries_the_point",
    test: "Does the FIRST frame carry the hook or the product?",
    why: "Most impressions are a scroll-past. An ad that reveals its subject at second four was an ad for the people who never got there.",
    fix: "Open on the problem or the product, not on an establishing shot.",
  },
  {
    id: "slop_tells",
    test: "Does the shot ask for anything that generation reliably mangles?",
    why: "Hands doing fine work, readable text rendered BY the model, faces in the background, and liquid pouring all deform. A morphing artifact reads as cheap, and cheap reads as a scam.",
    fix: "Keep hands simple and large in frame, add words as a text layer rather than asking the model to draw them, and keep the background clear of people.",
  },
  {
    id: "visibility_contradiction",
    test: "Does the shot put the product INTO something and also demand it stay fully visible the whole time?",
    // ⚠️ THE SHOT CANNOT OBEY BOTH, so the model picks one — and live 2026-08-13 it picked
    // visibility: asked to lower a pad into an open drum AND to keep it "whole and centered in
    // frame the entire time", it rendered the pad hovering flat above a CLOSED machine. The
    // demonstration, which was the entire point of the ad, silently did not happen.
    //
    // ⚠️ AND REWORDING THE TOOL'S DESCRIPTION DID NOT FIX IT. The next draft copied the same
    // clause straight back out of the conversation, because an in-context precedent beats a
    // schema note. Hence a check: a contradiction must not become a draft the owner approves.
    why: "Going into a container means being partly hidden by it. A shot that also demands full visibility throughout is asking for two incompatible things, and the model resolves it by never completing the action — the product hovers outside the thing it was supposed to go into.",
    fix: "Keep the action, drop the always-visible clause. Say where it ENDS instead: 'ending with the pad settling inside the drum'. Being partly hidden by what it enters is correct; what matters is that the product is still the subject of the last frame.",
  },
  {
    id: "implied_cut",
    test: "Does the shot ask for a RESULT that takes time the clip does not have — something washed, dried, cleaned, emptied or finished on screen?",
    // ⚠️ Live 2026-08-12. Blot wrote "a hand lifts the pad and drops it into an open washing
    // machine nearby ... ending on the pad clean and back on the floor" and every existing
    // check passed it: two beats at 10s is within budget, and no location word appears
    // ("washing machine nearby" claims the same room). But a wash cannot happen in ten
    // seconds of continuous footage. The model does not skip the wait — it MORPHS the pad
    // out of the drum and back onto the floor, which is the artifact the owner called AI slop.
    why: "A wash, a dry or a clean-up is a TIME JUMP, and a cut is the only way to show one. The model cannot cut, so it morphs the product from one state into the other and the seam is the artifact. More seconds make it worse, not better: they give the morph longer to be visible.",
    fix: "Show the action, not the outcome. End the moment the pad goes into the drum — the viewer completes the wash themselves. Never ask for the same object before AND after in one clip.",
  },
  {
    id: "location_or_subject_change",
    test: "Does anything leave the frame, or does the scene move to another place?",
    why: "A video model interpolates every frame, so it cannot cut. Asked to move from a living room to a laundry room, or to get a dog out of shot, it invents a continuous path — and that path is the artifact. On a real render it briefly looked like the dog was being put into the washing machine.",
    fix: "ONE subject, ONE place. Pick the single moment that makes the argument: the dog settling onto the pad, OR the pad going into the machine. Either alone says it, and either alone renders clean.",
  },
  {
    id: "too_many_beats",
    // ⚠️ THE CAUSE OF THE ONE REMAINING GLITCH, diagnosed 2026-08-11. The clip that
    // finally worked still broke at 3.15s, where the dog and the pad smeared into
    // each other. The shot asked for THREE beats in five seconds: dog on the pad,
    // hand carries it to the machine, dog back on the clean pad.
    //
    // VIDEO MODELS DO NOT CUT. They interpolate every frame between what they are
    // given, so an implied cut becomes a morph — the model has to invent a
    // continuous path from "dog on pad" to "pad at the washing machine", and that
    // path is the artifact. The fix is not a better model or a longer prompt; it is
    // fewer beats, or more seconds to spend on them.
    test: "How many separate beats does this shot ask for, and is there time for them?",
    why: "A video model interpolates rather than cuts, so every beat change it cannot reach smoothly becomes a morph. Three beats in five seconds is roughly 1.6s each, which is not enough to move a subject across a room without smearing.",
    fix: "Cut to ONE continuous action for a 5s clip, or ask for 10s if the ad genuinely needs two beats. A glitch does more damage than the beat was worth: it also makes the test unreadable, because a clip that underperforms cannot be blamed on the angle or on the artifact.",
  },
];

/**
 * ⚠️ THE HARDEST THING TO ASK FOR, and the thing that actually broke both glitched
 * clips: a subject LEAVING, or the location CHANGING.
 *
 * Diagnosed 2026-08-12 after buying more seconds did not help. The 10s version put the
 * dog on the pad in a living room, then moved to a laundry room, then back — and at
 * 4.18s it read as the DOG BEING PUT INTO THE WASHING MACHINE. Worse than slop for a
 * pet brand.
 *
 * The model interpolates continuously, so it cannot cut a subject out of frame or cut
 * to another room. It has to invent a path, and the path is the artifact. Seconds do
 * not buy a cut; nothing does. The only fix is to not ask:
 *
 *   ONE subject. ONE place. Something happens.
 *
 * A dog settling onto the pad in a living room is a clean 5s clip. A hand dropping the
 * pad into a machine is a clean 5s clip. Both in one take is the thing that morphs, and
 * either one alone makes the argument.
 */
/**
 * A place the scene MOVES TO — not merely a place it is set in.
 *
 * ⚠️ THIS USED TO MATCH THE BARE ROOM NAME, and live 2026-08-12 that rejected the best
 * shot we have. "In a laundry room, a hand lowers the pad into the open drum" is ONE
 * subject in ONE place doing ONE thing — the clip that actually rendered clean — and it
 * was flagged for a location change because the words "laundry room" appear in it. Blot
 * then talked itself into weaker creative to satisfy the check: holding the pad OVER the
 * machine instead of putting it in, which demonstrates nothing.
 *
 * A false positive here is not a harmless extra warning. It costs the ad its best shot.
 * So the pattern requires a preposition of MOVEMENT before the place.
 */
const LOCATION_WORDS = new RegExp(
  "\\b(?:to|into|toward|towards|through|out to|over to|down to|back (?:in|into|to))\\s+"
  + "(?:the|a|an|another|his|her|their)?\\s*"
  + "(?:laundry room|utility room|mud ?room|kitchen|bathroom|bedroom|hallway|garage|"
  + "next room|another room|other room|garden|yard|driveway|street|outside|outdoors)\\b",
  "i",
);
const EXIT_WORDS = /\b(walks? (?:away|off|out|it to)|steps? (?:off|away|out)|leaves?|carries it to|takes it to|runs? (?:off|away)|disappears?|then returns?|comes? back)\b/i;

/** One continuous action per 5s. See `too_many_beats`. */
export const BEATS_PER_5_SEC = 1;

/**
 * How many beats a shot asks for.
 *
 * Counts the SEQUENCERS ("then", "after that", "and then") rather than verbs,
 * because a beat is a change of what is happening, and one action can legitimately
 * be described with several verbs ("lifts it and drops it in" is one beat — a
 * continuous move — while "settles onto the pad, THEN a hand lifts it" is two).
 * Deliberately conservative: it under-counts rather than nagging about a shot that
 * is really one continuous action.
 */
export function countBeats(shotText) {
  const text = typeof shotText === "string" ? shotText.toLowerCase() : "";
  if (!text.trim()) return 0;
  // ⚠️ "then" is not the only sequencer, and assuming it was is how a FOUR-beat shot
  // passed at 10s: Blot wrote "picks it up, walks it to the laundry room, and drops it
  // into a washing machine. The clip ends back in the living room" — comma-chained, no
  // "then" anywhere. Comma/and-chained action verbs count, and so does an ending that
  // relocates.
  const sequencers = text.match(/\b(then|after that|afterwards|next,|followed by|finally|before cutting|cut to)\b/g) || [];
  const chained = text.match(/,\s*(?:and\s+)?(?:walks?|carries|takes|drops?|lifts?|opens?|closes?|places?|sets?|returns?|steps?|moves?|brings?)\b/g) || [];
  // ⚠️ CONJUGATIONS, AGAIN. This read `ends?|finishes?|closes?`, which matches "ends"
  // but NOT "ending" — and "ending on the pad clean and back on the floor" is exactly how
  // a shot gets written. Live 2026-08-12 that undercounted a three-beat shot as two, so it
  // sailed through at 10s: the same class of bug as the camera-verb patterns above, in the
  // same file, caught the same way (by reading a real shot rather than the diff).
  const relocatingEnd = /\b(?:end|ends|ending|finish|finishes|finishing|close|closes|closing)\b[^.]*\b(?:back (?:in|at|on)|in the \w+ room|outside)\b/i.test(text) ? 1 : 0;
  return 1 + sequencers.length + chained.length + relocatingEnd;
}

/** How many beats fit in a clip of this length. */
export function beatBudget(durationSec) {
  const secs = Number(durationSec) || DURATION_BOUNDS_SEC.min;
  return Math.max(1, Math.floor((secs / 5) * BEATS_PER_5_SEC));
}

/**
 * The block Blot reads before drafting a shot. FACTS and checkable failures only —
 * what the ad should ARGUE is deliberately absent.
 */
export function renderVideoAdBlock({ placement = "reels" } = {}) {
  const sz = REELS_SAFE_ZONE;
  const lines = [
    "[WHAT MAKES A VIDEO AD, NOT A MOVING PICTURE]",
    "A camera move is not an ad. Before you describe a shot, decide what the ad ARGUES —",
    "the problem it names, the words on screen, and why this product is the answer. Then",
    "describe the shot that delivers it. What it argues is YOUR call from the real product",
    "and audience; the constraints below are not.",
    "",
    "PLATFORM FACTS:",
    `- ${placement === "reels" ? "Reels/Stories" : "Feed"}: 9:16 vertical is what earns Reels delivery. Meta's own split tests put 9:16-with-sound ahead of stills at 99.9% confidence.`,
    `- SAFE ZONE: keep every word out of the top ${Math.round(sz.top * 100)}% and bottom ${Math.round(sz.bottom * 100)}% and ${Math.round(sz.sides * 100)}% each side (${sz.px1080x1920.top}px / ${sz.px1080x1920.bottom}px / ${sz.px1080x1920.sides}px at 1080x1920). Meta's interface sits there.`,
    "- Sound is ON by default in Reels, so audio is an asset, not decoration.",
    "- DO NOT put marketing text on the video. Text-heavy creative gets lower delivery and burned-in",
    "  brand text makes a reel read as an ad. The words go in the ad's primary text and headline, which",
    "  sit OUTSIDE the video. The clip has to sell with the picture alone. (Subtitles of speech are the",
    "  one exception — those raise completion rate, and they come from the audio, not from you.)",
    "- Make it look like a real post, not a commercial: an ordinary room, natural light, hand-held framing.",
    "- ONE continuous action per 5 seconds. A video model INTERPOLATES rather than cuts, so a beat it",
    "  cannot reach smoothly becomes a morph — three beats in 5s is what smeared a dog into a pet mat",
    "  on a real render. Two beats need 10s. And a visible glitch does double damage: it looks cheap,",
    "  and it makes the test unreadable, because you cannot tell whether the angle failed or the artifact did.",
    "- ONE SUBJECT, ONE PLACE. Nothing leaves the frame and the scene never moves to another room. The",
    "  model cannot cut, so it invents a path instead — asked to carry the product to a laundry room it",
    "  briefly rendered the DOG going into the washing machine. Pick the single moment that makes the",
    "  argument. More seconds do not buy a cut; nothing does.",
    `- ${DURATION_BOUNDS_SEC.min}-${DURATION_BOUNDS_SEC.recommendedMax}s.`,
    "- A product photo cannot become a 9:16 ad by animating it: an animated frame keeps that frame's shape. To place the real product in a vertical scene, build the scene AROUND it as a reference.",
    "",
    "READ YOUR OWN SHOT BACK AGAINST THESE BEFORE YOU SHOW IT:",
    ...SHOT_FAILURES.map((f) => `- ${f.test} If not: ${f.fix}`),
  ];
  return lines.join("\n");
}

/**
 * Does a described shot trip any checkable failure? Returns the failures whose
 * ANSWER IS UNKNOWABLE from the text as well — a shot that never mentions on-screen
 * text has not passed the muted test, it has skipped it.
 *
 * Deliberately conservative: it reports what to look at, and the caller (the model,
 * with the owner) decides. It is not a scorer, and it does not block.
 */
export function unaddressedFailures(shotText, { durationSec, mode = "scene" } = {}) {
  const text = typeof shotText === "string" ? shotText.toLowerCase() : "";
  const applies = (id) => mode !== "approved_frame" || !SCENE_ONLY_FAILURES.has(id);
  if (!text.trim()) return SHOT_FAILURES.map((f) => f.id).filter(applies);
  const missing = [];

  // ⚠️ INVERTED from the original check, which REQUIRED on-screen text. A shot that
  // leans on burned-in words is now the failure: the picture has to carry it.
  if (/\b(text|words?|headline|title card|overlay|caption card|on-?screen text)\b/.test(text)
      && /\breads?\b|\bsays?\b|"/.test(text)) {
    missing.push("needs_words_to_work");
  }
  // Studio polish is the tell. Named explicitly because it is the default a model
  // reaches for when asked to make something look "professional".
  if (/\b(studio|seamless white|white background|professional lighting|softbox|commercial)\b/.test(text)) {
    missing.push("reads_as_a_commercial");
  }
  // A move that only pushes/zooms in, with no action described.
  // ⚠️ CONJUGATIONS. These patterns were written in the bare stem — `push[- ]?in` and
  // `\bdrift\b` — which match "push-in" and "drift" but NOT "pushes in" or "drifts",
  // the way anyone actually writes a shot. Two of this file's own tests caught it: the
  // real slop constant said "the camera slowly pushes in" and sailed straight through.
  // Every verb here takes an optional s/es/ing tail.
  const hasAction = /\b(?:lift|drop|toss|fold|wash|pour|open|close|place|set|shake|press|wipe|walk|sit|run|hold|jump|climb|settle|curl|peel|zip|unzip|scoop|carry|reach|tuck|shut)(?:s|es|ing)?\b/i.test(text);
  const onlyCamera = /\b(?:push(?:es|ing)?[- ]?in|zoom|dolly|pan|orbit|drift|glide|track|crane|pull[- ]?back|ease)(?:s|es|ing)?\b/i.test(text);
  if (onlyCamera && !hasAction) missing.push("motion_without_purpose");
  // A move INTO the product with no stated end point is the frame-loss failure: it runs
  // past the product and the last frame is texture.
  const pushesIn = /\b(?:push(?:es|ing)?[- ]?in|zoom(?:s|ing)?[- ]?in|move(?:s|ing)?\s+in(?:to)?\s+(?:on|toward))\b/i.test(text);
  const staysWhole = /\b(?:ends?|ending|stops?|stopping)\b[^.]*\b(?:on|at|with)\b|\b(?:whole|full(?:\s+product)?|entire|entirely|all of it|never cropped)\b/i.test(text);
  if (pushesIn && !staysWhole) missing.push("product_lost_in_frame");
  // ⚠️ Beats vs seconds. The model interpolates, so a beat it cannot reach smoothly
  // becomes a morph — which is what glitched the otherwise-good pet-pad clip.
  if (countBeats(text) > beatBudget(durationSec)) missing.push("too_many_beats");
  // ⚠️ And this one no amount of seconds fixes — see LOCATION_WORDS above.
  if (LOCATION_WORDS.test(text) || EXIT_WORDS.test(text)) missing.push("location_or_subject_change");
  // ⚠️ A RESULT the clip cannot reach in real time — see `implied_cut`. Ordered on
  // PURPOSE: the state word has to come AFTER the product goes in, or "the clean pad is
  // lifted into the machine" (a perfectly renderable single action, and a good shot)
  // would be rejected for containing the word "clean".
  const goesIn = /\b(?:in|into|inside)\s+(?:an?\s+|the\s+)?(?:open\s+)?(?:washing machine|washer|dryer|wash|laundry|drum|dishwasher|sink|tub|bag|box|basket|hamper|drawer|cupboard)\b/i.exec(text);
  if (goesIn) {
    const after = text.slice(goesIn.index + goesIn[0].length);
    if (/\b(?:clean|cleaned|spotless|fresh|dry|dried|like new|brand new|as good as new)\b/i.test(after)) {
      missing.push("implied_cut");
    }
    // ⚠️ AND the shot must not ALSO demand the product stay fully visible throughout — see
    // `visibility_contradiction`. "the whole pad IN THE DRUM" is fine and wanted; it is the
    // ALWAYS qualifier ("the entire time", "throughout") that makes the two impossible together,
    // so the always-ness is what this matches rather than the word "whole".
    if (/\bin frame\b[^.]*\b(?:entire time|whole time|throughout|at all times|entire clip|start to finish)\b/i.test(text)
      || /\b(?:entire time|whole time|throughout|at all times)\b[^.]*\bin frame\b/i.test(text)) {
      missing.push("visibility_contradiction");
    }
  }
  return missing.filter(applies);
}
