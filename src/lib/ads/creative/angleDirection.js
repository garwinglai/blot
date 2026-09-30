/**
 * Turn an angle into the ad's image direction — deterministically, with NO LLM.
 *
 * Duplicates are prevented by construction: each ad gets a structurally different
 * technique, and no ad's prompt contains another ad's content, so nothing can
 * converge on a sibling.
 *
 * The image model gets the argument (what to sell, how to stage it) and nothing
 * about the look. Setting, framing, and light are left to the image model, which
 * does them better than a written scene.
 *
 * Pure, no IO.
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
 * The layout the ad's concept chose, or the rotation when it chose none.
 *
 * ⚠️ THE CONCEPT'S PICK WINS BECAUSE IT IS ALSO THE AD'S TAG. Results are read by picture
 * (creativeTags.js), so a generated ad has to get the layout its tag says, or the next
 * campaign learns from a picture nobody made. Older boxes carry no tag and keep the rotation.
 */
export function techniqueFor(angle, adIndex) {
  const picked = AD_TECHNIQUES.find((t) => t.id === angle?.tags?.picture);
  return picked || techniqueForAdIndex(adIndex);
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
