// What the hero's chat card types out.
//
// ⚠️ It alternates question, action, question, action. A visitor sees two or
// three lines before they scroll, so whichever two they catch have to say both
// halves of what Blot is: it works out what is happening (question) and it
// does the work (action).
//
// ⚠️ The alternation is enforced by structure, not a note asking nicely: the
// two kinds live in two lists and `HERO_CHAT_PHRASES` is built by zipping
// them, so a line appended to either one cannot land next to its own kind.
//
// The prefix is typed once and then kept. Only the ask after it is deleted and
// retyped, both faster to watch and truer to the fiction of a single ongoing
// conversation.
export const HERO_CHAT_PREFIX = "Hey Blot, ";

// Each phrase is the part typed AFTER the prefix.
//
// A segment with `kind` is a mention: its characters type in slightly slower
// than plain prose and it resolves into a coloured chip once complete — plum
// for a product, grape for an asset, the same two colours the real composer
// uses for @ and # mentions.
//
// No mention-picker panel on typing. The chip alone says the composer
// understands your catalogue; a panel appearing and disappearing twice per
// cycle would pull the eye off the fold's one claim and one thing to click.
//
// ⚠️ Roughly a third of lines carry a chip, deliberately: a chip in every line
// turns the fold into a colour test and stops any single one reading as
// special. Three of eight, at positions 2, 5 and 7, never adjacent.
//
// ⚠️ That spacing is why ACTIONS are ordered plain, plain, chip, chip. The zip
// puts ACTIONS[i] at index 2i+1, so the chip question at QUESTIONS[1] (index
// 2) is bracketed by ACTIONS[0] and ACTIONS[1], both of which have to be
// plain. Move a chip line up either list and check the spacing again.
//
// Every line names something from Meta Ads: campaign, ad set, cost per sale,
// Reels, budget, ads. A line true of any business tool wastes the one moving
// element the fold has to say which tool this is.
//
// Meta-specific, not Meta-jargon: a term unreadable to the beginner column in
// the section below (e.g. "Advantage+") is cut even if it would read as more
// specific.
//
// Every line stands alone. They're read one at a time by someone who sees two
// at most. Keep them short: the longest here is 37 characters after the
// prefix, what the card can hold before it wraps to a second row.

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
 * ⚠️ Deliberately four different jobs (read the numbers, write the creative,
 * build the campaign, pull the lever), not four ways to say "make me an ad":
 * the claim is a strategist who does the work, not an image generator with a
 * chat box on it.
 *
 * ⚠️ "pause my worst ad set" is still human-in-the-loop. Asking for it is not
 * the same as it happening: the real product answers a line like this with an
 * approval card.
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
 * ⚠️ The cycle opens on a question: the first line a visitor sees should be
 * the one already in their head, and the action that follows answers it.
 *
 * This is also the phrase shown, complete and unmoving, under reduced motion
 * (see HeroChatTypewriter), so index 0 has to work as a still.
 */
export const HERO_CHAT_PHRASES = alternate(QUESTIONS, ACTIONS);
