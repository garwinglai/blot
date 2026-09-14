/**
 * What a video AD is, as opposed to a moving picture.
 *
 * A camera move is not an ad, so the shot description has to carry the ad.
 *
 * ## One continuous action, because the model interpolates
 *
 * A video model does not cut. It interpolates every frame, so a beat it cannot reach
 * smoothly becomes a morph. See `too_many_beats`: the fix is fewer beats or more
 * seconds, not a better prompt.
 *
 * ## The clip sells with the PICTURE. The words are a layer on top of it
 *
 * The renderer burns a few timed lines onto every clip (see CAPTION_FACTS). The shot
 * itself must still carry the argument without them, and the model is never asked for
 * type because it cannot hold it steady.
 *
 * ## What is FACT here and what is not
 *
 * This module does NOT decide what the ad should argue (which pain, hook or scene).
 * That is the LLM's judgment, and a static rule would pre-bias every decision.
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
      // ⚠️ The qualifier "that do not look native" is the whole fact. It is not "no brand
      // text". See CAPTION_FACTS for title card vs creator-style caption.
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
      // The percentages are consistently restated by third-party guides; Meta's own
      // help pages are not reliably scrapeable. High confidence, not a first-party quote.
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
 * Meta penalizes text-heavy creative and brand text "that does not look native". That is
 * a rule against a commercial, not against words. The line is:
 *
 *   a full-frame title card / boxed banner  →  reads as an ad, don't
 *   a few timed words the way a creator captions their own reel  →  fine
 *
 * The campaign path burns a timed hook / proof / ask onto every clip.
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
  // ⚠️ A capability fact, not taste: no video model holds type steady, so the words are
  // drawn in post and the model is never asked for them. See textPlate.js.
  neverAskTheModelForText: true,
};

/** 5s reads as a loop, 15s is Meta's general recommended ceiling for feed video. */
export const DURATION_BOUNDS_SEC = { min: 5, recommendedMax: 15 };

/**
 * ⚠️ The fact that decides the render path.
 *
 * Image-to-video animates a starting frame, so the output inherits that frame's
 * shape regardless of aspect_ratio. A square product photo cannot become a 9:16 ad
 * through i2v, and 9:16 is what earns Reels delivery.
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
 * Two kinds of ad clip, held to different bars.
 *
 *   "scene"          built from scratch around the product (chat, reference-to-video).
 *                    The full bar applies: it must demonstrate something, in one place,
 *                    looking like a real post.
 *
 *   "approved_frame" animating an ad still the owner already approved (the plan-side
 *                    build and refresh, image-to-video). The still already carries the
 *                    angle and scene, and i2v cannot add an action, so camera-only motion
 *                    is inherent and the "must demonstrate" and "must look un-designed"
 *                    checks do not apply.
 *
 * ⚠️ Both modes require the product to stay whole. A push-in crops it out of the last
 * frame either way.
 */
export const CLIP_MODES = ["scene", "approved_frame"];

/** Checks that only make sense for a clip built from nothing. */
const SCENE_ONLY_FAILURES = new Set([
  "motion_without_purpose",
  "reads_as_a_commercial",
  "location_or_subject_change",
]);

/**
 * The one motion for animating an approved still, shared by the campaign build and the
 * creative refresh so the two cannot drift apart. The test suite holds it to this file's bar.
 *
 * ⚠️ It pulls back, it does not push in. A push-in runs past the product and ends on
 * texture. Easing back ends wide on the whole product.
 */
export const APPROVED_FRAME_MOTION =
  "Slow, premium pull-back: the camera eases back from the product to reveal the whole "
  + "frame, with a gentle parallax in the background. The product stays sharp, centred and "
  + "ENTIRELY in frame for the whole clip, never cropped by the move, and the last frame "
  + "shows all of it. No people, no added text, no scene change.";

/**
 * Failures a shot can be read for BEFORE it renders — the only moment they cost
 * nothing. Each is a property of the described shot, not a matter of taste.
 *
 * These are reasons to rewrite, never hard blocks. Blot names the problem, proposes
 * the fix, and the owner still decides.
 */
export const SHOT_FAILURES = [
  {
    id: "product_lost_in_frame",
    test: "Does the move end ON the product, still recognisable — rather than past it?",
    why: "A push-in that runs past the product ends on texture. The last frame is what the viewer is left holding, and abstract fabric sells nothing.",
    // ⚠️ "Ends on it" is not "entirely visible". The rule is about the subject of the last
    // frame, never about forbidding the product from entering what the ad is about.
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
    // ⚠️ This checks the SHOT, not the ad. Short timed lines are burned on afterwards
    // (see CAPTION_FACTS), and the ad unit has primary text and headline outside the
    // video. The picture must still carry the argument without words.
    test: "Would this clip still sell if no words appeared at all?",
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
    // About subtitles and any incidental words: Meta's own UI eats the top 14% and bottom 35%.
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
    // ⚠️ The model cannot obey both and tends to drop the action. A check rather than a tool
    // description note, because an in-context precedent in the conversation beats a schema note.
    why: "Going into a container means being partly hidden by it. A shot that also demands full visibility throughout is asking for two incompatible things, and the model resolves it by never completing the action — the product hovers outside the thing it was supposed to go into.",
    fix: "Keep the action, drop the always-visible clause. Say where it ENDS instead: 'ending with the pad settling inside the drum'. Being partly hidden by what it enters is correct; what matters is that the product is still the subject of the last frame.",
  },
  {
    id: "implied_cut",
    test: "Does the shot ask for a RESULT that takes time the clip does not have — something washed, dried, cleaned, emptied or finished on screen?",
    // ⚠️ Beat and location checks can both pass a shot like this. The model does not skip
    // the wait, it morphs the product from one state to the other.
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
    test: "How many separate beats does this shot ask for, and is there time for them?",
    why: "A video model interpolates rather than cuts, so every beat change it cannot reach smoothly becomes a morph. Three beats in five seconds is roughly 1.6s each, which is not enough to move a subject across a room without smearing.",
    fix: "Cut to ONE continuous action for a 5s clip, or ask for 10s if the ad genuinely needs two beats. A glitch does more damage than the beat was worth: it also makes the test unreadable, because a clip that underperforms cannot be blamed on the angle or on the artifact.",
  },
];

/**
 * A subject leaving the frame, or the location changing. The model interpolates
 * continuously, so it cannot cut a subject out or cut to another room. It invents a
 * path, and the path is the artifact. Seconds do not buy a cut. The only fix:
 *
 *   ONE subject. ONE place. Something happens.
 */
/**
 * A place the scene MOVES TO — not merely a place it is set in.
 *
 * ⚠️ The pattern requires a preposition of movement before the place. Matching the bare
 * room name flags "In a laundry room, a hand lowers the pad into the drum", a good shot,
 * and pushes Blot toward weaker creative to satisfy the check.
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
  // ⚠️ "then" is not the only sequencer. Comma/and-chained action verbs count, and so
  // does an ending that relocates.
  const sequencers = text.match(/\b(then|after that|afterwards|next,|followed by|finally|before cutting|cut to)\b/g) || [];
  const chained = text.match(/,\s*(?:and\s+)?(?:walks?|carries|takes|drops?|lifts?|opens?|closes?|places?|sets?|returns?|steps?|moves?|brings?)\b/g) || [];
  // ⚠️ Match every conjugation ("ending", not just "ends"), or a relocating end goes uncounted.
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

  // A shot that leans on burned-in words fails: the picture has to carry it.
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
  // ⚠️ Every verb takes an optional s/es/ing tail. A bare stem misses "pushes in" and "drifts".
  const hasAction = /\b(?:lift|drop|toss|fold|wash|pour|open|close|place|set|shake|press|wipe|walk|sit|run|hold|jump|climb|settle|curl|peel|zip|unzip|scoop|carry|reach|tuck|shut)(?:s|es|ing)?\b/i.test(text);
  const onlyCamera = /\b(?:push(?:es|ing)?[- ]?in|zoom|dolly|pan|orbit|drift|glide|track|crane|pull[- ]?back|ease)(?:s|es|ing)?\b/i.test(text);
  if (onlyCamera && !hasAction) missing.push("motion_without_purpose");
  // A move INTO the product with no stated end point is the frame-loss failure: it runs
  // past the product and the last frame is texture.
  const pushesIn = /\b(?:push(?:es|ing)?[- ]?in|zoom(?:s|ing)?[- ]?in|move(?:s|ing)?\s+in(?:to)?\s+(?:on|toward))\b/i.test(text);
  const staysWhole = /\b(?:ends?|ending|stops?|stopping)\b[^.]*\b(?:on|at|with)\b|\b(?:whole|full(?:\s+product)?|entire|entirely|all of it|never cropped)\b/i.test(text);
  if (pushesIn && !staysWhole) missing.push("product_lost_in_frame");
  // Beats vs seconds. The model interpolates, so a beat it cannot reach smoothly becomes a morph.
  if (countBeats(text) > beatBudget(durationSec)) missing.push("too_many_beats");
  // ⚠️ And this one no amount of seconds fixes — see LOCATION_WORDS above.
  if (LOCATION_WORDS.test(text) || EXIT_WORDS.test(text)) missing.push("location_or_subject_change");
  // ⚠️ A result the clip cannot reach in real time, see `implied_cut`. The state word must
  // come AFTER the product goes in, or "the clean pad is lifted into the machine" gets rejected.
  const goesIn = /\b(?:in|into|inside)\s+(?:an?\s+|the\s+)?(?:open\s+)?(?:washing machine|washer|dryer|wash|laundry|drum|dishwasher|sink|tub|bag|box|basket|hamper|drawer|cupboard)\b/i.exec(text);
  if (goesIn) {
    const after = text.slice(goesIn.index + goesIn[0].length);
    if (/\b(?:clean|cleaned|spotless|fresh|dry|dried|like new|brand new|as good as new)\b/i.test(after)) {
      missing.push("implied_cut");
    }
    // ⚠️ See `visibility_contradiction`. Match the always qualifier ("the entire time",
    // "throughout"), not the word "whole", so "the whole pad in the drum" stays legal.
    if (/\bin frame\b[^.]*\b(?:entire time|whole time|throughout|at all times|entire clip|start to finish)\b/i.test(text)
      || /\b(?:entire time|whole time|throughout|at all times)\b[^.]*\bin frame\b/i.test(text)) {
      missing.push("visibility_contradiction");
    }
  }
  return missing.filter(applies);
}
