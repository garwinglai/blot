/**
 * What the Auto-agent control says, in one place.
 *
 * ⚠️ TWO LENGTHS, AND THE SHORT ONE IS WHAT IS DRAWN. The pill sits on one line beside the
 * button that launches the campaign, so a full sentence there pushed the button around and read
 * as a paragraph nobody scans. `detail` is the glanceable version ("Every day, 6:00 to 8:00 AM")
 * and `full` is the sentence, used as the accessible name so a screen reader still gets a whole
 * thought rather than a fragment.
 *
 * ⚠️ IT DESCRIBES A WINDOW, NOT A TIME (owner call 2026-09-22). The stored hour is the DEADLINE
 * the owner picked and the run starts two hours before it, because a report takes minutes and
 * the sweep is a queue. "At 8:00" would be wrong at both ends. Both phrases come from
 * `describeSchedule`'s helpers so this cannot drift from the modal or the settings row.
 *
 * ⚠️ THE WAITING STATE NO LONGER SAYS "STARTS ONCE THIS CAMPAIGN IS LIVE" (owner call
 * 2026-09-22). It reads as the agent's standing job instead. The launch nuance did not vanish:
 * the tone dot separates waiting from running, and the plan's Monitoring section still says the
 * checks begin once the campaign is live.
 *
 * ⚠️ BUT AN OWNER-PAUSED AGENT IS STILL SAID DIFFERENTLY, and that must not be flattened into
 * the wording above. `is_active: false` means "waiting for launch" when `paused_reason` is
 * `campaign_not_live` and "the owner stopped it" when the reason is NULL — go-live resumes only
 * the first, so telling the second it monitors anything is a plain untruth.
 *
 * Pure, so the wording is testable without rendering.
 */

import { describeWindow, describeWindowShort } from "@/lib/scheduler/describeSchedule";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

/**
 * @param {Object|null} schedule   the campaign's agent row, or null when it has none
 * @param {boolean} isLive         whether the campaign is live on Meta
 * @returns {{ title: string, detail: string, full: string, tone: "live"|"waiting"|"paused"|"none" }}
 */
export function describeAutoAgent(schedule, isLive = false) {
  const title = "Auto-agent";

  if (!schedule) {
    return {
      title,
      detail: "Not set up",
      full: "No agent yet. Blot can check this campaign every morning and send you a report.",
      tone: "none",
    };
  }

  const short = describeWindowShort(schedule);
  const long = lower(describeWindow(schedule));

  // Off because the owner stopped it. Relaunching the campaign will not bring it back, so this
  // must never claim to be monitoring anything.
  if (!schedule.is_active && schedule.paused_reason !== AUTO_PAUSED_REASON) {
    return { title, detail: "Paused", full: `Paused. It was set for ${long}.`, tone: "paused" };
  }

  // Running, or waiting on a campaign that has not launched. Same words, different dot: the job
  // is the same and the owner asked for the job to be what the pill says.
  return {
    title,
    // ⚠️ THE VERB LIVES HERE, NOT IN THE HELPER. "Monitor daily" says what the agent DOES in the
    // two words before the time, which "Every day" left to the reader to infer from a logo.
    detail: `Monitor ${short}`,
    full: `Monitors your campaign ${long} and sends you a report.`,
    tone: schedule.is_active && isLive ? "live" : "waiting",
  };
}

/** "Every day between 6:00 and 8:00 AM" → "every day ...", so it can sit mid-sentence. */
function lower(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}
