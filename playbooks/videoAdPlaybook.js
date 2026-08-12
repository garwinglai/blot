/**
 * What a video AD is, as opposed to a moving picture.
 *
 * ## Why this exists
 *
 * Dogfooding 2026-08-11: asked for a reel of a pet pad, Blot produced a 5-second
 * slow push-in on the product against a white wall. It rendered cleanly, showed the
 * real product, and was worthless — no hook, no words, no problem, no context of
 * use. Worse, the push-in ran PAST the product: by 3.2s the edges were cropped, and
 * the last frame was abstract red and blue stripes. Five seconds of texture.
 *
 * That is the "AI slop" failure, and it was not a model quality problem. The tool
 * asked for a `motion_prompt` and got exactly what it asked for. A camera move is
 * not an ad, so the input has to be the ad.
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
    test: "Does the move end with the product whole and recognisable?",
    why: "A push-in that runs past the product ends on texture. The last frame is what the viewer is left holding, and abstract fabric sells nothing.",
    fix: "Give the move an end point that keeps the product entirely in frame, or start close and pull OUT to reveal it.",
  },
  {
    id: "motion_without_purpose",
    test: "Does the movement show something a still could not?",
    why: "Drifting the camera over a static product is the signature of a generated clip. Motion earns its place by DEMONSTRATING — the pad going into the wash, the bed springing back, the lid closing.",
    fix: "Replace camera movement with an action that proves the benefit being claimed.",
  },
  {
    id: "no_message_on_screen",
    test: "If this played with the sound off, would the viewer know what is being sold and why?",
    why: "Sound-on is the Reels default, but a viewer who scrolls past in a muted feed still has to get the point. Words on screen carry it.",
    fix: "Name the on-screen text and where it sits, inside the safe zone.",
  },
  {
    id: "message_under_the_ui",
    test: "Is every word inside the safe zone?",
    why: "Meta's own interface covers the top 14% and bottom 35% of a Reel. Text there is not read, it is hidden.",
    fix: "Move the words into the middle band.",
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
];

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
    "- Sound is ON by default in Reels, so audio is an asset, not decoration. The ad must still land muted.",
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
export function unaddressedFailures(shotText) {
  const text = typeof shotText === "string" ? shotText.toLowerCase() : "";
  if (!text.trim()) return SHOT_FAILURES.map((f) => f.id);
  const missing = [];

  // On-screen words: named, or absent.
  if (!/\b(text|words?|caption|headline|title card|on-?screen|overlay|reads?)\b/.test(text)) {
    missing.push("no_message_on_screen");
  }
  // A move that only pushes/zooms in, with no action described.
  const hasAction = /\b(lift|lifts|drop|drops|toss|tosses|fold|folds|wash|pour|open|opens|close|closes|place|places|set|sets|shake|shakes|press|presses|wipe|wipes|walk|walks|sit|sits|run|runs|hold|holds)\b/.test(text);
  const onlyCamera = /\b(push[- ]?in|zoom|dolly|pan|orbit|drift|glide)\b/.test(text);
  if (onlyCamera && !hasAction) missing.push("motion_without_purpose");
  // A push-in with no stated end point is the frame-loss failure.
  if (/\bpush[- ]?in|zoom in\b/.test(text) && !/\b(ends? on|stops? (?:at|on)|whole|full(?: product)?|entire)\b/.test(text)) {
    missing.push("product_lost_in_frame");
  }
  return missing;
}
