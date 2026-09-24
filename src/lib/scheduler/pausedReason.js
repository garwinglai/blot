/**
 * Why an agent is off, in the owner's words, for every surface that has to say it.
 *
 * ⚠️ IT LIVED IN THE SETTINGS ROW AND THE CHIP SAID "PAUSED" TO EVERYTHING. Four different
 * facts — the trial ended, the credits ran out, Meta came unplugged, the campaign never
 * launched — arrived at the plan footer as one flat word, next to a sentence beginning "Paused.
 * It was set for every day", which reads as something the OWNER did. On a draft that is
 * survivable. On a live campaign it is the opposite of useful: the agent stopped for a reason
 * they can fix in one click and the footer is where they are looking.
 *
 * ⚠️ TWO LENGTHS, AND BOTH ARE USED. The campaign footer's pill is one truncating line beside
 * the action button, and the settings row has a whole line to itself. Writing the short one by
 * chopping the long one is how a surface ends up saying "Stopped: you ran out of cred…".
 *
 * Pure and client-safe: it imports one constant and nothing else.
 */

import { AUTO_PAUSED_REASON, MAX_WAIT_DAYS } from "./agentDefaults";

export const PAUSE_REASONS = {
  campaign_not_live: {
    short: "Paused",
    line: "Paused: the campaign isn't live on Meta",
  },
  // The end of a wait, not a fault. It names the days so this and the notification that
  // announced it cannot drift apart.
  never_launched: {
    short: "Off",
    line: `Off: the campaign didn't go live in ${MAX_WAIT_DAYS} days`,
  },
  trial_ended: {
    short: "Trial ended",
    line: "Stopped: your free trial ended",
  },
  out_of_credits: {
    short: "Out of credits",
    line: "Stopped: you ran out of credits",
  },
  meta_disconnected: {
    short: "Meta unreachable",
    line: "Paused: Blot can't reach your Meta account",
  },
};

/**
 * ⚠️ "PAUSED" AND "NOT STARTED YET" ARE THE SAME ROW AND THE OPPOSITE SENTENCE. Blot makes an
 * agent when it builds a plan, so an agent can be switched off having never run once: the
 * campaign is still a draft. Calling that "Paused: the campaign isn't live on Meta" reads as
 * something that broke, on a campaign nobody has launched yet and where nothing is wrong.
 *
 * `last_run_at` is the honest test rather than a proxy: an agent that has reported before was
 * genuinely stopped, and one that never has is waiting.
 */
function waitingToStart(schedule) {
  return schedule?.paused_reason === AUTO_PAUSED_REASON && !schedule?.last_run_at;
}

/** The settings row's line: a whole sentence. */
export function pausedLine(schedule) {
  if (waitingToStart(schedule)) return "Starts when this campaign goes live";
  return PAUSE_REASONS[schedule?.paused_reason]?.line || "Paused";
}

/** The footer pill's line: what fits beside a button. */
export function pausedShort(schedule) {
  if (waitingToStart(schedule)) return "Starts at launch";
  return PAUSE_REASONS[schedule?.paused_reason]?.short || "Paused";
}

/**
 * Is this something the OWNER switched off, rather than something Blot stopped?
 *
 * ⚠️ A NULL REASON IS THE MARKER, and it decides whether "Turn on" is honest. Blot's own pauses
 * all carry a reason and most of them need the reason fixed first, so offering a bare toggle on
 * one would be a button that turns something on and then watches it stop again tomorrow.
 */
export function ownerPaused(schedule) {
  return !!schedule && !schedule.is_active && !schedule.paused_reason;
}
