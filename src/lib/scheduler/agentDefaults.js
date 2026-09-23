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

/** The morning report, as the owner asked for it: every day at 8:00 in their own zone. */
export const DEFAULT_AGENT_HOUR = 8;
export const DEFAULT_AGENT_MINUTE = 0;
export const DEFAULT_AGENT_CADENCE = "daily";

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
