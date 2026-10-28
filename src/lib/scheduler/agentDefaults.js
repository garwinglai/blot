/**
 * The shape of the agent Blot makes for every new campaign, and the marker that switches it on.
 *
 * ⚠️ IN `lib/`, NOT IN THE SERVICE THAT WRITES THE ROW, BECAUSE THE CLIENT NEEDS THESE TOO. The
 * plan footer renders the agent's time and its state, so the constants have to be reachable from
 * a client component. Keeping them in `services/scheduler/*` meant a button in the footer pulled
 * a server module — and its imports, and theirs — into the browser bundle. Harmless the day it
 * was written, and a build break the first time anything down that chain touches a server-only
 * API. This file imports nothing, so both halves can have it.
 *
 * Constants only, no logic: `createDefaultAgent` writes the row, `campaignAgents` resumes it, and
 * `autoAgentCopy` describes it, all from these.
 */

/**
 * The morning report, as the owner asked for it: every day BY 8:00 in their own zone.
 *
 * ⚠️ `hour` IS THE DEADLINE, NOT THE RUN TIME, AND THAT DISTINCTION IS THE POINT. One report
 * takes ~277s and the sweep drains only two schedules per five-minute tick, so an agent that
 * started at 8:00 would deliver somewhere after 8:00 — later the busier the morning is. The run
 * therefore starts `AGENT_LEAD_HOURS` early and the owner is promised a WINDOW that ends when
 * they asked: pick 8:00 and Blot begins at 6:00 so the read is waiting by 8:00.
 *
 * The lead is applied in exactly one place, `nextRunAt`, so all four callers (create, edit,
 * resume-at-go-live, advance-after-run) get it and none can drift. Never subtract it again at a
 * call site, and never store the shifted hour: the column holds what the owner picked.
 */
export const DEFAULT_AGENT_HOUR = 8;
export const DEFAULT_AGENT_MINUTE = 0;
export const DEFAULT_AGENT_CADENCE = "daily";

/**
 * How long before the owner's chosen time the run actually begins.
 *
 * Two hours is sized off the queue, not off taste: ~24 reports an hour is the drain ceiling, so
 * this is the room for roughly fifty agents sharing one morning before anybody's report is late.
 */
export const AGENT_LEAD_HOURS = 2;

/**
 * What the agent is called. Deliberately the same words as the create form's own placeholder,
 * and deliberately NOT the campaign name: every list that shows an agent shows its campaign
 * beside it, so repeating it would read as "Acme Launch — Acme Launch".
 */
export const DEFAULT_AGENT_NAME = "Morning check";

/**
 * The reason Blot writes when an agent is off because its campaign is not live.
 *
 * ⚠️ LOAD-BEARING, AND WRITTEN BY TWO PLACES. `createDefaultAgent` stamps it on a brand-new
 * agent so the campaign going live turns it on; `syncAgentsToCampaignStatus` stamps it when a
 * running campaign stops, and resumes ONLY rows carrying it. An agent the owner paused by hand
 * has a null reason and must stay off through a relaunch, so the two states cannot share a
 * marker — and the string cannot be duplicated, or one half stops recognising the other's rows
 * and the agent silently never comes back.
 */
export const AUTO_PAUSED_REASON = "campaign_not_live";

/**
 * The reason Blot writes when an agent gave up waiting for a campaign that never launched.
 *
 * ⚠️ DELIBERATELY NOT `campaign_not_live`, AND THAT IS THE WHOLE POINT. `resumeAutoPaused`
 * restores only agents carrying the waiting marker, so an agent stamped with this one stays off
 * until the owner turns it back on by hand. That is the contract the expiry notification makes,
 * and sharing a marker with the waiting state would quietly break it: the campaign going live a
 * month later would revive an agent the owner was told was disabled.
 */
export const NEVER_LAUNCHED_REASON = "never_launched";

/**
 * How long a parked agent keeps asking Meta whether its campaign went live.
 *
 * A pushed campaign that is never launched otherwise waits forever, and every waiting agent
 * costs a Graph call for as long as it waits. Fourteen days is long enough that a normal
 * "push it now, launch it Monday" gap never trips it, and short enough that abandoned pushes
 * stop accumulating. The clock restarts if the owner switches the agent back on.
 */
export const MAX_WAIT_DAYS = 14;

/**
 * The days, counted from the start of a wait, on which Blot reminds the owner the campaign is
 * still not live. The third and last word is the MAX_WAIT_DAYS expiry itself.
 *
 * ⚠️ ONE EMAIL EACH, NEVER A DAILY NAG. A paused campaign spends nothing, so there is nothing
 * urgent to warn about, and repeat mail to the same inbox teaches Gmail to file Blot as spam,
 * which buries the alerts that matter (a rejected ad, a campaign over budget).
 */
export const LAUNCH_NUDGE_DAYS = [1, 7];
