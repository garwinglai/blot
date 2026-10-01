/**
 * The groups "Business Context" shows, in reading order, and what each holds.
 *
 * ⚠️ WRITTEN FOR EVERY KIND OF BUSINESS (owner call 2026-10-01). "How it works" read as software
 * only, so a shirt store had nowhere obvious for fabric or fit. Each hint says what Blot does with
 * the section, and each example is one plain sentence an owner can copy the shape of. The ad step
 * reads the same kinds under its own labels (renderClientBlock), so a rename here changes no data.
 */
export const FACT_GROUPS = [
  {
    kind: "how_it_works", title: "Value",
    hint: "What the buyer gets and why it is worth it: what it is, what it is made of or how it works, and what changes for them. Blot builds what an ad shows from this.",
    example: "Our shirts are organic cotton, cut slim, and pre-shrunk so they keep their fit wash after wash.",
    placeholder: "Add something the buyer gets",
  },
  {
    kind: "proof", title: "Proof",
    hint: "What backs a claim up: a rating, a count of customers, a result, a guarantee. Only what you can show if asked. Blot makes ads credible with these and never invents a number you did not give it.",
    example: "4.8 stars from 1,200 reviews, with a 30-day money-back guarantee.",
    placeholder: "Add proof you can back up",
  },
  {
    kind: "customer_words", title: "Reviews",
    hint: "What customers say, copied word for word from a review, a message or a question they ask. Blot learns the buyer's words from these and quotes them exactly.",
    example: "\"I wore it three days straight and it still looked new.\"",
    placeholder: "Paste a line from a review", quote: true,
  },
  {
    kind: "alternative", title: "Alternatives",
    hint: "What buyers would do instead, like a competitor, a cheaper option or doing it themselves, and how you differ. Blot turns these into comparison ads.",
    example: "Most remodelers hand the job to subcontractors. We use one crew from start to finish.",
    placeholder: "Add what buyers use instead",
  },
  {
    kind: "brand_words", title: "Voice",
    hint: "Lines you really use, word for word, like a tagline or how you sign off. Blot writes the copy in the same tone.",
    example: "\"One crew. One price. Done in weeks, not months.\"",
    placeholder: "Add a line you use", quote: true,
  },
  {
    kind: "detail", title: "Other",
    hint: "Anything else that is true and specific, like sizes, shipping, service area or hours. Blot checks its ads against these.",
    example: "We deliver across the US in 3 to 5 days.",
    placeholder: "Add something true",
  },
];

/** The id each group's section carries, so the side nav can scroll to it. */
export const sectionId = (kind) => `knows-${kind}`;
