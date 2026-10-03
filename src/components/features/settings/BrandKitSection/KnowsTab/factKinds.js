/**
 * The groups "Business Context" shows, in reading order, and what each holds.
 *
 * ⚠️ WRITTEN FOR EVERY KIND OF BUSINESS (owner call 2026-10-01). "How it works" read as software
 * only, so a shirt store had nowhere obvious for fabric or fit. Each hint says what belongs in
 * the section in one line. `examples` is the pair the add drawer shows when no examples written
 * for this business came back, so every section always has two to look at. The ad step
 * reads the same kinds under its own labels (renderClientBlock), so a rename here changes no data.
 */
export const FACT_GROUPS = [
  { kind: "how_it_works", title: "Value", hint: "What the buyer gets, and why it's worth it.", examples: ["Organic cotton, cut slim, pre-shrunk", "One visit fixes the leak, with a written quote first"] },
  { kind: "proof", title: "Proof", hint: "Numbers and guarantees you can back up.", examples: ["4.8 stars from 1,200 reviews", "Free redo within 30 days if you are not happy"] },
  { kind: "customer_words", title: "Reviews", hint: "What customers say, copied exactly.", examples: ["I wore it three days and it still looked new", "They showed up on time and left the place cleaner"], quote: true },
  { kind: "alternative", title: "Alternatives", hint: "What buyers use instead, and how you differ.", examples: ["Others use subcontractors. We use one crew.", "Cheaper than a gym membership, and you train at home"] },
  { kind: "brand_words", title: "Voice", hint: "Lines you really use, word for word.", examples: ["One crew. One price. Done in weeks.", "Made to be worn, not saved for later"], quote: true },
  { kind: "detail", title: "Other", hint: "Anything else true, like sizes, shipping or hours.", examples: ["Ships across the US in 3 to 5 days", "Open Saturdays, 9 to 2"] },
];

/**
 * Off-limits sits last in Business Context but is not a fact: it is a rule every ad obeys, stored
 * as { topic, reason } on branding.restricted_topics. A re-import never touches it, so it has no
 * lock. Blot reads each as "rule (reason)" (brandSection).
 */
export const OFF_LIMITS_GROUP = {
  kind: "off_limits", title: "Off-limits", hint: "What your ads must never say or show, and why.",
  examples: ["Before and after photos of people (Meta rejected these twice)", "Prices or discounts (every job is quoted in person)"],
};

/**
 * Words Blot must never use, on branding.words_to_avoid. checkAdCopy refuses an ad that uses one
 * as a whole word. A re-import can rewrite the list, so it keeps the field lock it always had.
 */
export const WORDS_GROUP = {
  kind: "words_to_avoid", title: "Words to avoid", hint: "Words your ads must never use.",
  examples: ["cheap", "guaranteed"],
};

/** The id each group's section carries, so the side nav can scroll to it. */
export const sectionId = (kind) => `knows-${kind}`;
