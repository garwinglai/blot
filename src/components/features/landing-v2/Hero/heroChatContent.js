// What the hero's chat card types out.
//
// ⚠️ THEY ARE ASKS, NOT ORDERS. The set this replaced was six variations on
// "make me an ad" — "3 new ads from #summer-hero", "Turn #founder-photo into an
// ad". That is the old positioning talking: a machine you hand a job to and walk
// away from, which is exactly the thing the headline stopped claiming. What Blot
// is, is the strategist sitting next to you, so these are the questions you
// would put to one: what happened, what should I do, what am I missing.
//
// ⚠️ THE PREFIX IS TYPED ONCE AND THEN KEPT. Only the ask after it is deleted
// and retyped, which is both faster to watch and truer to the fiction: you are
// mid-conversation with Blot, not re-introducing yourself every eight seconds.
export const HERO_CHAT_PREFIX = "Hey Blot, ";

// Each phrase is the part typed AFTER the prefix.
//
// A segment with `kind` is a mention: its characters type in slightly slower
// than plain prose and it resolves into a coloured chip once complete — plum
// for a product, grape for an asset, the same two colours the real composer
// uses for @ and # mentions.
//
// ⚠️ THE MENTION PICKERS ARE GONE. Typing a mention used to open a row of
// product or asset thumbnails above the card, mirroring what the real composer
// does. It was removed as noise: the fold's job is one claim and one thing to
// click, and a panel appearing and disappearing twice per cycle pulled the eye
// off both. The chips stay — they say the composer understands your catalogue
// without a second element having to appear and prove it.
//
// ⚠️ EVERY LINE MUST NAME SOMETHING FROM META ADS. An earlier set had "what
// should I do this week?" and "where am I wasting money?" — true of any
// business tool ever built, and a fold whose whole job is to say WHICH thing
// this is cannot spend its one moving element on lines that would fit a
// bookkeeping app. Every line now carries a Meta noun: campaign, ad set, cost
// per sale, Reels, budget.
//
// ⚠️ META-SPECIFIC, NOT META-JARGON. "Should I switch to Advantage+?" was
// drafted and cut: it is the most Meta sentence here and it is unreadable to
// the beginner in column one of the section below. CLAUDE.md's rule holds even
// when the goal is to sound specific — the label is wrong if it needs a
// tooltip.
//
// ⚠️ EVERY LINE MUST STAND ALONE. They are read one at a time by someone who
// will see two at most, so a line that only makes sense after the one above it
// is wasted. Keep them short: the longest here is 37 characters after the
// prefix.
export const HERO_CHAT_PHRASES = [
  [
    { t: "analyze my " },
    { t: "#Summer Fresh", kind: "asset" },
    { t: " campaign" },
  ],
  [{ t: "why is my cost per sale going up?" }],
  [
    { t: "why did " },
    { t: "@Recovery Balm", kind: "product" },
    { t: " stop selling?" },
  ],
  [{ t: "which ad set should I turn off?" }],
  [
    { t: "build me a campaign for " },
    { t: "@Daily Greens", kind: "product" },
  ],
  [{ t: "should I put more budget on Reels?" }],
];
