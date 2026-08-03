/**
 * Turn an angle into the ad's image direction — deterministically, with NO LLM.
 *
 * Why deterministic: the campaign path used to have an LLM write a full scene
 * per ad (setting, props, lighting, camera). That over-specified the image model
 * into the same flat everyday shot every time, and it prevented duplicates by
 * PERSUASION — one call saw every angle at once and was asked to spread them,
 * which anchors instead. Here duplicates are prevented by CONSTRUCTION: each ad
 * gets a structurally different technique, and no ad's prompt ever contains
 * another ad's content, so nothing can converge on a sibling.
 *
 * What we hand the image model is the ARGUMENT (what to sell, how to stage it)
 * and nothing about the look. Choosing the setting, framing, and light is what
 * the image model is good at — see the chat path, where a one-line human brief
 * ("coming out of a washing machine, warm saturation") beats a written scene.
 *
 * Pure — no IO, fully unit-testable.
 */

// The four ways a static ad can be composed. Rotated across ads so a set is
// structurally diverse before a single pixel is generated.
//
// Each `direction` is a LAYOUT instruction and nothing else: what goes in the
// frame and where. No adjectives, no argument, no selling. "Put what it replaces
// on one side and this product on the other" — not "stage it against the messy,
// wasteful old way." The moment we editorialize, the image model renders the
// editorial (a grimy, disgusting version of the competitor) instead of the shot.
// Judgment belongs in the copy; this is a camera setup.
export const AD_TECHNIQUES = [
  {
    id: "contrast",
    direction: "Put what this replaces on one side of the frame and this product on the other.",
    // When the brief pass named the actual alternative, say it. "Put disposable
    // pee pads on one side" is a shot; "put what this replaces on one side"
    // makes an image model invent the other half.
    withSubject: (thing) => `Put ${thing} on one side of the frame and this product on the other.`,
  },
  {
    id: "problem_moment",
    direction: "Show the situation this product is for, with the product in it.",
  },
  {
    id: "before_after",
    direction: "Show the same scene twice: before, and after with this product.",
  },
  {
    id: "payoff_in_use",
    direction: "Show someone using this where they would normally use it.",
  },
];

/**
 * The technique for one ad. Keyed on ad_index so it is stable across retries and
 * resumes (a re-run of ad 3 gets the same technique it had), and so two ads in
 * the same cohort can never land on the same staging.
 */
export function techniqueForAdIndex(adIndex) {
  const i = Number.isInteger(adIndex) && adIndex >= 0 ? adIndex : 0;
  return AD_TECHNIQUES[i % AD_TECHNIQUES.length];
}

/**
 * The brief for one ad's image: the angle, and the layout. Two short sentences.
 *
 * Notably absent is the angle's `buyer_reason` — it is written prose ("ugly pet
 * gear ruins a nice room") and handing that to an image model gets the prose
 * rendered, not the ad. The reason a buyer acts belongs in the copy track, which
 * already has it. The picture only needs to know what it is showing.
 *
 * Returns "" when there is no angle at all; callers treat that as "no direction"
 * rather than generating a filler ad.
 *
 * @param {Object} args
 * @param {Object} args.angle — the box's angle ({ label, ... })
 * @param {Object} [args.technique] — from techniqueForAdIndex; omit to skip layout
 * @param {string|null} [args.replaces] — the alternative this product displaces,
 *        named by the cohort brief pass. Used only by the layouts that stage one.
 * @returns {string}
 */
export function buildAngleBrief({ angle = {}, technique = null, replaces = null }) {
  const label = typeof angle?.label === "string" ? angle.label.trim() : "";
  const reason = typeof angle?.buyer_reason === "string" ? angle.buyer_reason.trim() : "";
  if (!label && !reason) return "";

  const thing = typeof replaces === "string" ? replaces.trim() : "";
  const layout = thing && technique?.withSubject
    ? technique.withSubject(thing)
    : technique?.direction || null;

  const parts = [];
  parts.push(label ? `Make an ad for this: ${label}.` : "Make an ad for this product.");
  if (layout) parts.push(layout);
  return parts.join(" ");
}
