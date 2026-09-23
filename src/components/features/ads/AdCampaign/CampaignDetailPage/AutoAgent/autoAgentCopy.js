/**
 * What the Auto-agent control says, in one place.
 *
 * ⚠️ THE STATE IT DESCRIBES IS NOT "ON OR OFF" BUT THREE THINGS, and conflating any two of
 * them produces a line that is untrue. An agent on a draft is switched off and WILL start; an
 * agent the owner paused is switched off and will NOT; an agent on a live campaign is running.
 * The first two look identical in the row (`is_active: false`) and are told apart only by
 * `paused_reason` — which is why that column is load-bearing rather than decorative.
 *
 * ⚠️ AND THE UNTRUE VERSION IS THE EXPENSIVE ONE. The plan page already promised "Checked every
 * morning once live" while nothing performed it, across 43 plans and zero schedules. A control
 * that says "watching" over a campaign nobody is reading repeats that mistake in a louder place.
 *
 * Pure, so the wording is testable without rendering.
 */

import { describeSchedule } from "@/lib/scheduler/describeSchedule";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

/**
 * @param {Object|null} schedule   the campaign's agent row, or null when it has none
 * @param {boolean} isLive         whether the campaign is live on Meta
 * @returns {{ title: string, detail: string, tone: "live"|"waiting"|"paused"|"none" }}
 */
export function describeAutoAgent(schedule, isLive = false) {
  if (!schedule) {
    return {
      title: "Auto-agent",
      detail: "Not set up. Blot can check this campaign every morning and send you a report.",
      tone: "none",
    };
  }

  const when = describeSchedule(schedule);

  if (schedule.is_active) {
    // Live and on: the only state in which a report is genuinely coming.
    if (isLive) return { title: "Auto-agent", detail: `Checking this campaign ${lower(when)} and sending you a report.`, tone: "live" };
    // On, but the campaign is not running yet. It would find nothing to read, so say what is
    // actually true rather than borrowing the sentence above.
    return { title: "Auto-agent", detail: `Set for ${lower(when)}. Starts once this campaign is live.`, tone: "waiting" };
  }

  // Off because Blot switched it off, which go-live undoes on its own.
  if (schedule.paused_reason === AUTO_PAUSED_REASON) {
    return { title: "Auto-agent", detail: `Ready for ${lower(when)}. Starts once this campaign is live.`, tone: "waiting" };
  }

  // Off because the owner stopped it. Relaunching the campaign will not bring it back, and
  // saying "starts once live" here would be a promise nothing keeps.
  return { title: "Auto-agent", detail: `Paused. It was set for ${lower(when)}.`, tone: "paused" };
}

/** "Every day at 8:00 AM" → "every day at 8:00 AM", so it can sit mid-sentence. */
function lower(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}
