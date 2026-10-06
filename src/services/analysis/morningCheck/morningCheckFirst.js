/**
 * The daily agent's first step: a morning check, and a full read only when the data earns one.
 *
 * Opus reads ALL of today's data against the last full read and decides. Code decides nothing
 * about the campaign here (owner's call, 2026-10-05: hardcoded tripwires only catch what we
 * thought to list). Code only handles the cases where there is nothing to check against:
 * - no earlier full read
 * - the last full read is BACKSTOP_DAYS or older (the 7-day safety net, owner's choice)
 * - the check itself failed, which is never treated as a quiet day
 *
 * Measured before wiring (scripts/agent-eval, nomohaus Aug 22-30): 4 of 5 quiet days matched
 * what two full reads agreed on, every escalation was right. See project_lighter_agent_design.
 */

import { runMorningCheck } from "./runMorningCheck";
import { briefFromContinuity } from "./standingBrief";

export const BACKSTOP_DAYS = 7;
const DAY_MS = 86400000;

/**
 * @param {object} facts      today's fact sheet
 * @param {object} reasonCtx  the context a full read gets today (carries continuity + meter)
 * @param {object} [opts]
 * @param {object[]} [opts.lastAds]  per-ad rows saved with the last full read (creative_signal.ads),
 *   so the check sees which ads were live and converting then, not only campaign totals
 * @returns {Promise<{ decision: "quiet"|"full_read", why?: string, check?: object, brief?: object }>}
 */
export async function morningCheckFirst(facts, reasonCtx, { lastAds = null, now = Date.now(), run = runMorningCheck } = {}) {
  const brief = briefFromContinuity(reasonCtx?.priorAnalyses, lastAds);
  if (!brief) return { decision: "full_read", why: "no earlier full read" };

  const days = Math.floor((now - Date.parse(brief.read_on)) / DAY_MS);
  if (!(days < BACKSTOP_DAYS)) return { decision: "full_read", why: `safety net: last full read was ${days} days ago` };

  const res = await run(facts, reasonCtx, brief, { daysSinceBrief: days });
  if (!res.ok) return { decision: "full_read", why: `morning check failed: ${res.error}` };
  if (res.check.full_read_needed) return { decision: "full_read", why: res.check.what_would_differ, check: res.check };
  return { decision: "quiet", check: res.check, brief };
}
