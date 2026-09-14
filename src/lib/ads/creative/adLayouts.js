/**
 * Turn on-image text into an ad LAYOUT — deterministically, with no LLM.
 *
 * The format sibling of angleDirection.js. That file answers "what is in the
 * frame"; this one answers "where does the text sit". Both rotate on ad_index so
 * a set is structurally diverse by CONSTRUCTION rather than by asking a model to
 * spread out.
 *
 * Why this exists: telling the image model to make "an advertising image" and
 * add one string "in a clear, legible spot" produces a beautiful catalog
 * PHOTOGRAPH — no headline bar, no callouts, no button. Naming a concrete
 * layout gets a runnable direct-response ad instead.
 *
 * Naming the chrome does not flatten the set: each layout is a different piece
 * of furniture, so consecutive ads get structurally different chrome, and
 * naming it also pushes the model to redesign the scene around it (different
 * rooms, sofas, lighting). Constraining the format widens the output.
 *
 * Scope, deliberately narrow: every layout here needs the HEADLINE and nothing
 * else. Layouts that want benefit callouts or a real customer review need copy
 * roles the cohort brief pass does not emit yet, and inventing either would
 * break the "social_proof ONLY with real reviews" rule the creative prompt
 * already enforces. When no headline exists, no layout is applied.
 *
 * Pure — no IO, fully unit-testable.
 */

// Each `render` is a LAYOUT instruction and nothing else: what text goes where.
// No adjectives about the product, no selling, no scene. The moment we
// editorialize here the image model renders the editorial instead of the ad —
// the same failure angleDirection.js documents for staging.
// A layout renders from a copy object, not a bare string, so the two formats
// with room for benefit labels can use them WHEN the brief pass supplied any.
// Callouts are always optional: every layout renders correctly with none, which
// is what keeps the rotation a stable function of ad_index. Filtering layouts by
// what copy happens to exist would let two ads in one cohort collide on the same
// chrome, which is the whole thing this rotation exists to prevent.
const calloutSentence = (callouts) =>
  callouts.length === 0
    ? ""
    : ` Add ${callouts.length === 1 ? "one small rounded callout label" : "two small rounded callout labels"}`
      + " over the image, each with a thin curved arrow pointing at the product, reading exactly "
      + `${callouts.map((c) => `"${c}"`).join(" and ")}.`;

export const AD_LAYOUTS = [
  {
    id: "banner",
    render: ({ headline, callouts = [] }) =>
      "Lay the ad out like this: a solid colour banner across the top of the frame, "
      + `holding the headline in bold condensed sans-serif reading exactly "${headline}". `
      + "Below the banner the photograph runs uninterrupted."
      + calloutSentence(callouts),
  },
  {
    id: "sticker_hook",
    render: ({ headline }) =>
      "Lay the ad out like this: no banner and no block. Set the headline as large stacked "
      + "sticker-style text with a heavy contrasting outline, sitting over the upper third of "
      + `the photograph, reading exactly "${headline}".`,
  },
  {
    id: "lower_third",
    render: ({ headline, callouts = [] }) =>
      "Lay the ad out like this: the top two thirds are a clean, uninterrupted photograph. "
      + "The headline sits in a solid lower-third block across the bottom, in bold sans-serif, "
      + `reading exactly "${headline}".`
      + (callouts.length
        ? ` Directly under it, one thin single line reading exactly "${callouts.join(" · ")}".`
        : ""),
  },
  {
    id: "corner_badge",
    render: ({ headline }) =>
      "Lay the ad out like this: the photograph fills the frame. The headline sits in a tilted "
      + "rounded badge in one upper corner, in bold sans-serif, reading exactly "
      + `"${headline}". No banner, no bottom block.`,
  },
  // The fifth entry is not decoration: AD_TECHNIQUES has four staging options
  // rotating on the same ad_index. Five layouts against four techniques is
  // coprime, so the pairing cycles over 20 ads instead of locking every
  // campaign's ad 0 to the same technique+layout combo.
  {
    id: "kicker_stack",
    render: ({ headline }) =>
      "Lay the ad out like this: the photograph fills the frame with no banner, block, or button. "
      + "The headline is set flush-left in the upper-left area directly over the image, as two or "
      + `three short stacked lines in a tight bold sans-serif, reading exactly "${headline}".`,
  },
];

/**
 * The layout for one ad. Keyed on ad_index so it is stable across retries and
 * resumes (a re-run of ad 3 gets the layout it had), and so consecutive ads in a
 * cohort can never land on the same chrome.
 */
export function layoutForAdIndex(adIndex) {
  const i = Number.isInteger(adIndex) && adIndex >= 0 ? adIndex : 0;
  return AD_LAYOUTS[i % AD_LAYOUTS.length];
}
