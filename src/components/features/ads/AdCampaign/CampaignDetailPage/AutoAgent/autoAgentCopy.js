/**
 * What the Auto-agent control says, in one place.
 *
 * ⚠️ THREE PARTS NOW, AND THE STATUS WORD IS THE ONE THAT CARRIES THE STATE (owner call
 * 2026-09-23, from dogfooding). It used to be two — a name and a sentence — with the state
 * encoded only in the colour of a 6px dot, and that failed exactly as you would expect: an
 * agent on a campaign marked "Paused on Meta" read "Monitor daily, 6:00 to 8:00 AM", and the
 * owner's question was "is there a live agent? how do I know it's running or not." A dot is not
 * a label. So `status` is one plain word, drawn beside the name and coloured, and the dot is
 * gone rather than kept alongside it: two encodings of one fact is how they drift.
 *
 * ⚠️ FIVE WORDS, AND THE LINE BETWEEN TWO OF THEM IS LOAD-BEARING. WAITING means it starts on
 * its own when something happens to the campaign. PAUSED means it needs a person. Go-live
 * resumes only the agents Blot parked, so calling an owner-paused agent "Waiting" would promise
 * a restart that never comes, and calling a parked one "Paused" would send someone hunting for
 * a button they do not need.
 *
 * ⚠️ THE SENTENCE NAMES THE ACTION, NOT THE STATE, now that the word above it has the state.
 * "Monitoring daily, 6:00 to 8:00 AM", "Starts when you launch", "Out of credits". That also
 * settles the old tension: the 2026-09-22 call asked for the sentence to read as the agent's
 * standing job, which is only untrue when nothing else says otherwise.
 *
 * ⚠️ IT DESCRIBES A WINDOW, NOT A TIME (owner call 2026-09-22). The stored hour is the DEADLINE
 * the owner picked and the run starts two hours before it. "At 8:00" would be wrong at both
 * ends. The phrases come from `describeSchedule` so this cannot drift from the modal or the
 * settings row.
 *
 * Pure, so the wording is testable without rendering.
 */

import { describeWindow, describeWindowShort } from "@/lib/scheduler/describeSchedule";
import { agentState } from "@/lib/scheduler/agentStatus";
import { pausedLine, pausedShort } from "@/lib/scheduler/pausedReason";

/**
 * @param {Object|null} schedule   the campaign's agent row, or null when it has none
 * @param {boolean} isLive         the campaign is live on Meta
 * @param {Object} [opts]
 * @param {boolean} [opts.isFinished]  a finished campaign can never be read again
 * @param {boolean} [opts.onMeta]      the campaign has been pushed, so its state is worth saying
 * @param {string|null} [opts.wentLiveAt] null means it has never run
 * @returns {{ title, status, detail, full, tone }|null} null means draw nothing at all.
 */
export function describeAutoAgent(schedule, isLive = false, { isFinished = false, onMeta = false, wentLiveAt = null } = {}) {
  const title = "Auto-agent";
  /**
   * ⚠️ THE WORD AND THE TONE COME FROM `agentState`, SHARED WITH THE SETTINGS ROW. Only the
   * SENTENCES are this file's own, because they need two facts the settings join does not carry
   * (whether the campaign reached Meta, and whether it ever went live).
   */
  const state = agentState(schedule, { isLive, isFinished });

  /**
   * ⚠️ A FINISHED CAMPAIGN GETS A RECORD OR NOTHING, NEVER AN OFFER. `findWatchableCampaign`
   * refuses `completed` and `archived`, so a "set one up" button here always errors. An agent
   * that DID watch it is worth showing as the record it is; one that never existed is not.
   */
  if (isFinished) {
    if (!schedule) return null;
    return {
      title,
      status: state.word,
      detail: "The campaign finished",
      full: `Stopped when the campaign finished. It watched ${lower(describeWindow(schedule))}.`,
      tone: state.tone,
    };
  }

  if (!schedule) {
    return {
      title,
      status: state.word,
      detail: "Blot can check this every morning",
      full: "No agent yet. Blot can check this campaign every morning and send you a report.",
      tone: state.tone,
    };
  }

  const short = describeWindowShort(schedule);
  const long = lower(describeWindow(schedule));

  /**
   * Gave up waiting for a campaign that never launched, and it does not come back on its own:
   * `resumeAutoPaused` restores only `campaign_not_live`, which is the promise the expiry
   * notification makes.
   *
   * ⚠️ THE PAST TENSE IS WRONG ONCE THE CAMPAIGN IS RUNNING. Launching it is exactly what the
   * expiry told the owner to do, so "The campaign never went live" would be the first thing
   * they read after doing it, next to the one button that finishes the job.
   */
  if (state.key === "expired") {
    return {
      title,
      status: state.word,
      detail: isLive ? "Turn it on to start watching" : "The campaign never went live",
      full: isLive
        ? `Switched off while this campaign sat unlaunched. Turn it back on and Blot watches ${long}.`
        : `${pausedLine(schedule)}. It was set for ${long}.`,
      tone: state.tone,
    };
  }

  /**
   * Off for a reason that is not "the campaign hasn't launched". Relaunching will not bring it
   * back, so this needs a person, and the sentence must say WHICH reason: the fix for an empty
   * balance is not the fix for an unplugged Meta account.
   */
  if (state.key === "paused") {
    return {
      title,
      status: state.word,
      // An owner-paused agent has no reason to give, so the sentence falls back to its timing.
      detail: schedule.paused_reason ? pausedShort(schedule) : `Set for ${short}`,
      full: `${pausedLine(schedule)}. It was set for ${long}.`,
      tone: state.tone,
    };
  }

  /**
   * On Meta and not running. Waiting, not paused: go-live restarts it with no help. Which
   * sentence depends on which click would do it, and `went_live_at` is the tiebreaker.
   */
  if (onMeta && !isLive) {
    return {
      title,
      status: state.word,
      detail: wentLiveAt ? "Starts when the campaign restarts" : "Starts when you launch",
      full: wentLiveAt
        ? `Not running, because this campaign is paused on Meta. Blot watches ${long} once you turn it back on.`
        : `Not running yet. Blot watches ${long} from the morning after you launch this campaign.`,
      tone: state.tone,
    };
  }

  // Running, or waiting on a campaign nobody can start yet. The sentence is the same job; the
  // word above it is what separates the two.
  return {
    title,
    status: state.word,
    detail: `Monitoring ${short}`,
    full: `Monitors your campaign ${long} and sends you a report.`,
    tone: state.tone,
  };
}

/** "Every day between 6:00 and 8:00 AM" → "every day ...", so it can sit mid-sentence. */
function lower(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}
