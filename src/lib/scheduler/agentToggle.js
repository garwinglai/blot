/**
 * Which switch, if any, an agent should be offered.
 *
 * ⚠️ NOTHING AT ALL UNLESS THE CAMPAIGN IS LIVE, and the reason is a footgun rather than a
 * no-op. Turning on an agent whose campaign is not live genuinely arms it — a plain
 * `is_active: true` PATCH does not hit the re-parking branch, which only fires when the agent
 * is MOVED to another campaign — so it gets a real `next_run_at`, wakes the next morning, finds
 * nothing on Meta to read, parks itself again and sends "your agent is paused". One wasted run
 * and one alarming notification to arrive back where it started.
 *
 * The same rule covers a FINISHED campaign for free: it is never live, so no switch is offered,
 * which is right because `findWatchableCampaign` would refuse to point anything at it anyway.
 *
 * ⚠️ IT LIVES IN `lib/` BECAUSE TWO SURFACES ASK, AND THE ONE THAT SHIPPED SECOND IS ALWAYS THE
 * ONE THAT FORGETS. The campaign footer's chip gated on this from the start; the settings row
 * drew a play button on every paused agent, finished campaigns included. That is the same shape
 * as the tenancy bug `findWatchableCampaign` was extracted to fix.
 *
 * @param {Object|null} schedule
 * @param {boolean} isLive - the campaign this agent watches is live on Meta
 * @returns {"pause"|"resume"|null}
 */
export function agentToggle(schedule, isLive = false) {
  if (!schedule || !isLive) return null;
  return schedule.is_active ? "pause" : "resume";
}
