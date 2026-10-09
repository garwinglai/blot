import { AD_TASK, ANALYSIS_TASK, CAMPAIGN_TASK, TUTORIAL_BEATS, TUTORIAL_FINALE, TUTORIAL_TASKS } from "./tutorialScript";

/**
 * Blot's answer to a picked walkthrough choice, as a real message in the thread.
 *
 * ⚠️ IT IS A MESSAGE NOW, AND IT USED TO BE PART OF THE DERIVED TRANSCRIPT. That
 * was right while the script was the thread's opening — a fixed preamble with
 * nothing to interleave with — and wrong the moment these answers started
 * arriving DURING a conversation. The transcript renders above every message, so
 * picking the second choice after twenty turns of real chat inserted Blot's reply
 * at the TOP of the thread, above the conversation it was answering. Owner's
 * report 2026-09-10: "it must attach at the bottom as if it's one continuous
 * chat." It is a turn, so it is a row, and chronology does the rest.
 *
 * ⚠️ ONLY THE MARKER IS STORED, NEVER THE RENDERED BLOCK. The row carries which
 * choice was picked; the prose, the ranked list and the box are still built from
 * TUTORIAL_SCRIPT at display time. That keeps the one property the derived design
 * was for — a copy edit reaches every account, including mid-walkthrough ones —
 * without giving up the position a row buys.
 */
export const CHOICE_META_KEY = "tutorial_choice";

/**
 * ⚠️ THE CLOSING WORD IS A ROW FOR THE SAME REASON THE ANSWERS ARE. It rendered
 * inside the derived transcript, which draws above every message — so pressing
 * "Complete" after a real conversation wrote the congratulations at the TOP of
 * the thread, out of sight, and looked like the button did nothing. Owner's
 * report 2026-09-10. It is the last thing Blot says, so it is the last row.
 */
export const FINALE_CHOICE_ID = "__finale__";

/** The task a signal belongs to, or null. Signals are what `markTask` writes. */
export function taskForSignal(signal) {
  return TUTORIAL_TASKS.find((t) => t.signal === signal) || null;
}

/**
 * Which of the three tasks a choice belongs to: the task itself, or the beat
 * that follows its result ("ad_done", "analysis_done_soft", "campaign_done").
 * Null for the finale and anything else, which belong to the tutorial's thread.
 *
 * ⚠️ EACH TASK RUNS IN ITS OWN CHAT (owner's call 2026-10-09). Whether a chat is
 * building a campaign is saved on the chat, and every later message there is
 * read as the next campaign step. With all three tasks in one thread, an ad
 * asked for after the campaign task became campaign questions.
 */
export function tutorialTaskOf(choice) {
  if (choice?.tutorialTask) return choice.tutorialTask;
  if (!choice?.isBeat) return null;
  return String(choice.id).match(/^(ad|analysis|campaign)_done/)?.[1] || null;
}

/** The task a stored marker names, or null for one we no longer ship. */
export function taskForChoiceId(id) {
  if (id === FINALE_CHOICE_ID) return FINALE;
  const beat = TUTORIAL_BEATS.find((b) => b.id === id);
  if (beat) return { ...beat, isBeat: true };
  return TUTORIAL_TASKS.find((t) => t.id === id) || null;
}

/**
 * The ending, shaped like a task so one route, one renderer and one idempotency
 * check cover it. It has no `signal` and no guidance: TutorialChoiceMessage
 * hands it to TutorialOutro instead of to a choice section.
 */
export const FINALE = { id: FINALE_CHOICE_ID, isFinale: true };
const FINALE_CONTENT = TUTORIAL_FINALE.lines.join(" ");

/**
 * What the row says in plain text.
 *
 * ⚠️ THE CONTENT IS NOT DECORATION AND IT IS NOT THE WHOLE BLOCK EITHER. Every
 * assistant row goes into the history of every later request, so storing the full
 * guidance would put a screen of walkthrough prose in front of the model for the
 * rest of the conversation's life — the exact cost the derived transcript exists
 * to avoid. One or two sentences is what Blot actually opened with, which is both
 * honest and enough for the next turn to know what was said.
 *
 * ⚠️ AND IT IS THE FALLBACK. A client that does not know the marker — an older
 * tab, a future surface, anything reading the thread as text — renders this
 * instead of an empty bubble.
 */
export function choiceMessageContent(task) {
  if (task === FINALE) return FINALE_CONTENT;
  if (task?.isBeat) return [...task.lines, ...(task.brandKit || []), ...(task.autoAgent || [])].join(" ");
  // The ad task is walked live in the thread, so its row says what it is for.
  if (task?.tutorialTask === "ad") return AD_TASK.intro;
  if (task?.tutorialTask === "analysis") return ANALYSIS_TASK.intro;
  if (task?.tutorialTask === "campaign") return CAMPAIGN_TASK.intro;
  const opening = task?.guidance?.opening;
  if (opening?.length) return opening.join(" ");
  return task?.choice ? `Let's ${task.choice.toLowerCase()}.` : "";
}

/** Is this message one of these rows? */
export function choiceIdOf(message) {
  return message?.metadata?.[CHOICE_META_KEY] || null;
}
