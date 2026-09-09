// What the hero's chat card types out.
//
// ⚠️ IT ALTERNATES QUESTION, ACTION, QUESTION, ACTION — AND THAT IS THE WHOLE
// POINT OF THIS FILE. A visitor sees two or three lines before they scroll, so
// whichever two they catch have to say both halves of what Blot is: it works
// out what is happening (question) and it does the work (action). Six questions
// in a row reads as a dashboard that talks back; six orders reads as a vending
// machine. One of each, always, is the product.
//
// ⚠️ THE ALTERNATION IS ENFORCED BY STRUCTURE, NOT BY A NOTE ASKING NICELY.
// The two kinds live in two lists and `HERO_CHAT_PHRASES` is built by zipping
// them, so a line appended to either one cannot land next to its own kind. An
// earlier version of this file was a single flat array with a comment above it
// describing the intended mix; it had drifted to four questions and two actions,
// three of the questions consecutive. A rule written in prose above a list loses
// to the next person adding a line.
//
// ⚠️ THIS REVERSES AN EARLIER DECISION, ON PURPOSE. The note that used to sit
// here read "THEY ARE ASKS, NOT ORDERS", written when the set was six variations
// on "make me an ad" — a machine you hand a job to and walk away from, which is
// not what the headline claims. That objection was to a set that was ALL orders,
// and it still holds: nothing here should be six of anything. Half the lines are
// still the questions you would put to a strategist. The other half are what you
// would then ask them to go do, which is the part the all-questions set stopped
// showing.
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
// ⚠️ ROUGHLY A THIRD OF LINES CARRY A CHIP, AND THAT RATIO IS DELIBERATE. The
// chips are the one place the card shows Blot knows your catalogue, but a chip
// in every line turns the fold into a colour test and stops any single one
// reading as special. Three of eight, at positions 2, 5 and 7 — never adjacent,
// so nobody watching only two lines sees two chips and nothing else.
//
// ⚠️ THAT SPACING IS WHY ACTIONS ARE ORDERED PLAIN, PLAIN, CHIP, CHIP. The zip
// puts ACTIONS[i] at index 2i+1, so the chip question at QUESTIONS[1] (index 2)
// is bracketed by ACTIONS[0] and ACTIONS[1] — both of which therefore have to
// be plain. Move a chip line up either list and check the spacing again.
//
// ⚠️ EVERY LINE MUST NAME SOMETHING FROM META ADS. An earlier set had "what
// should I do this week?" and "where am I wasting money?" — true of any
// business tool ever built, and a fold whose whole job is to say WHICH thing
// this is cannot spend its one moving element on lines that would fit a
// bookkeeping app. Every line carries a Meta noun: campaign, ad set, cost per
// sale, Reels, budget, ads.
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
// prefix, which is what the card can hold before it wraps to its second row.

/**
 * Why something is happening, or what to do about it. The reader supplies the
 * worry; Blot is being asked to think.
 */
const QUESTIONS = [
  [{ t: "why is my cost per sale going up?" }],
  [
    { t: "why did " },
    { t: "@Recovery Balm", kind: "product" },
    { t: " stop selling?" },
  ],
  [{ t: "which ad set should I turn off?" }],
  [{ t: "should I put more budget on Reels?" }],
];

/**
 * Go and do this. Blot is being handed the work, not the question.
 *
 * ⚠️ THESE ARE NOT ALL "MAKE ME AN AD". That was the failure mode the whole
 * set was rewritten to escape. The four here are deliberately four different
 * jobs — read the numbers, write the creative, build the campaign, pull the
 * lever — because the claim is a strategist who does the work, not an image
 * generator with a chat box on it.
 *
 * ⚠️ "pause my worst ad set" IS STILL HUMAN-IN-THE-LOOP. Asking for it is not
 * the same as it happening: the real product answers a line like this with an
 * approval card. The line is honest about what you can ask, and the product is
 * honest about what it does before touching live money.
 */
const ACTIONS = [
  [{ t: "write me 3 new ads to test" }],
  [{ t: "pause my worst ad set" }],
  [
    { t: "analyze my " },
    { t: "#Summer Fresh", kind: "asset" },
    { t: " campaign" },
  ],
  [
    { t: "build me a campaign for " },
    { t: "@Daily Greens", kind: "product" },
  ],
];

/**
 * Question, action, question, action — for as many pairs as the longer list
 * has.
 *
 * The shorter list wraps rather than running out, so the alternation survives
 * the lists falling out of step and no line is ever dropped for being the odd
 * one. A repeat inside a single cycle is the visible symptom of an uneven pair
 * of lists, which is the right way for that to show up: keep them the same
 * length and nothing repeats.
 */
function alternate(questions, actions) {
  if (questions.length === 0) return actions;
  if (actions.length === 0) return questions;

  const pairs = Math.max(questions.length, actions.length);
  const out = [];
  for (let i = 0; i < pairs; i += 1) {
    out.push(questions[i % questions.length]);
    out.push(actions[i % actions.length]);
  }
  return out;
}

/**
 * ⚠️ THE CYCLE OPENS ON A QUESTION, and that is the ordering, not an accident
 * of which list was written first. The first line a visitor sees should be the
 * one they already have in their head — "why is my cost per sale going up?" is
 * the reason they are on this page — and the action that follows is the answer
 * to it. Opening on "analyze my campaign" asks them to want something before
 * the page has named what is wrong.
 *
 * This is also the phrase shown, complete and unmoving, under reduced motion
 * (see HeroChatTypewriter), so index 0 has to work as a still.
 */
export const HERO_CHAT_PHRASES = alternate(QUESTIONS, ACTIONS);
