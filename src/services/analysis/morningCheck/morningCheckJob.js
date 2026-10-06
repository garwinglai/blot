/**
 * The morning check's job, appended after the full read's own request. It overrides
 * the closing "produce the written read" line, so it states plainly that today is a
 * check, not a full read.
 *
 * Kept short on purpose: one question, the context to answer it, and why it matters.
 * Fix a miss by improving what the model sees (the brief, the data), not by adding a
 * rule here. Eval history (agent-eval, nomohaus Aug 22-30):
 * - Rounds 1-2 piled on steps and categories; the check filled in a form and deferred
 *   to the last read's watch lines.
 * - Round 3, this wording: 2/4 quiet days, every miss was urgency on a card already on
 *   the owner's board, never a missed data point.
 * - Round 4 asked for today's advice FIRST, then the comparison. Worse: it tunneled on
 *   the top problem and missed two ads stopping (Aug 28) and two ads starting to convert
 *   (Aug 30). Asking what CHANGED is what makes it look at everything.
 *
 * ⚠️ PROMPT TEXT, NOT A COMMENT. Every word here reaches the model, so incident history
 * and reasoning for us stays in this header (see project_prompt_strings_are_not_comments).
 */
export const MORNING_CHECK_JOB = `## TODAY: THE MORNING CHECK, NOT A FULL READ

Ignore the instruction above to produce the full written read. Below is the last full read you wrote for this campaign. Above is everything the campaign has today, the same data a full read gets.

Decide one thing: if you wrote the full read again today, would you tell the owner anything different? A different action, a different urgency, a new problem, a call that can now be made, or a conclusion that no longer holds. If yes, or if you are not sure, ask for a full read. It costs cents. A missed problem costs the owner real ad money.

The last read is your earlier judgment, not a rule to follow. Weigh today's data fresh, including how things moved over the past week and what the days since have changed.

Then write the owner a short morning note, the way you would text a client: what happened and whether anything needs them today. Plain words, real numbers, no em dashes.`;
