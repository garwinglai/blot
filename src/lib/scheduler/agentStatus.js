/**
 * The one word that says where an agent stands, and the colour that goes with it.
 *
 * ⚠️ ONE VOCABULARY, BECAUSE TWO SURFACES SAY IT. The campaign footer's pill and the settings
 * row are the same fact seen from either end, and an owner who reads "Waiting" on one and a
 * blank space on the other has to work out whether they are looking at the same agent. The
 * chip's words were invented first and the row had none; this is where they now both read from.
 *
 * ⚠️ FIVE WORDS, AND THE WAITING/PAUSED LINE IS LOAD-BEARING. WAITING starts on its own when
 * the campaign does. PAUSED needs a person. `resumeAutoPaused` restores only the agents Blot
 * parked, so calling an owner-paused agent "Waiting" promises a restart that never comes, and
 * calling a parked one "Paused" sends somebody hunting for a button they do not need.
 *
 * It deliberately needs LESS than the sentence does. The sentence has to know whether the
 * campaign reached Meta and whether it ever went live, which the settings row's join does not
 * carry; the word needs neither, so both surfaces can have it.
 */

import { AUTO_PAUSED_REASON, NEVER_LAUNCHED_REASON } from "./agentDefaults";

/**
 * ⚠️ THE CLASSES LIVE WITH THE WORDS ON PURPOSE. Two components drawing the same vocabulary in
 * two colour maps is a drift waiting to happen, and the whole point of this file is that the
 * two surfaces agree. Sage is running; apricot is anything that is not, whether it restarts
 * itself or needs a person, because the owner's question is the same either way; slate is a
 * state with nothing left to do.
 */
export const AGENT_TONE_TEXT = {
  live: "text-sage-deep",
  waiting: "text-apricot-deep",
  paused: "text-apricot-deep",
  none: "text-slate",
  done: "text-slate",
};

/**
 * @param {Object|null} schedule
 * @param {{isLive?: boolean, isFinished?: boolean}} [opts]
 * @returns {{ key: string, word: string, tone: keyof AGENT_TONE_TEXT }}
 */
export function agentState(schedule, { isLive = false, isFinished = false } = {}) {
  if (!schedule) return { key: "none", word: "Not set up", tone: "none" };

  // Nothing can watch a finished campaign again, so this is a record rather than a state.
  if (isFinished) return { key: "done", word: "Stopped", tone: "done" };

  // Gave up after the wait ran out. Go-live does not bring it back, by design.
  if (schedule.paused_reason === NEVER_LAUNCHED_REASON) return { key: "expired", word: "Off", tone: "paused" };

  // Off for a reason a person has to clear: the owner's own decision (a null reason), an empty
  // balance, an ended trial, an unplugged Meta account.
  if (!schedule.is_active && schedule.paused_reason !== AUTO_PAUSED_REASON) {
    return { key: "paused", word: "Paused", tone: "paused" };
  }

  return schedule.is_active && isLive
    ? { key: "running", word: "Running", tone: "live" }
    : { key: "waiting", word: "Waiting", tone: "waiting" };
}
