/**
 * Is this chat partway through building a campaign of its own?
 *
 * The chat's own subject outranks the campaign open beside it. A chat building a new
 * campaign that loads a draft left open from earlier as its campaign in play puts the
 * turn on managing that draft (resolveCampaignPhase checks campaign context before
 * intent), so Blot talks about the draft instead of building what was asked for.
 *
 * Read from what the chat has saved, never from the words of this turn. The open campaign
 * stays visible to Blot while this holds (see onScreenCampaignNote), it just is not the
 * campaign in play.
 */

import { hasCampaignIntent } from "./phase";
import { readResearch } from "./research/researchRecord";
import { readStrategyRecord } from "./strategy/strategyRecord";
import { readApprovedScenes } from "@/lib/ads/creative/approvedScenes";

/**
 * Ends the moment the chat's campaign exists (active_plan_id), after which the open
 * panel leads again.
 *
 * @param {Object|null} conversation — the row, with any pick made this turn merged in
 * @returns {boolean}
 */
export function chatIsBuildingNewCampaign(conversation) {
  const metadata = conversation?.metadata || {};
  // Built already, or pinned to a campaign: the chat has a campaign, not a build.
  if (metadata.active_plan_id || metadata.campaign_id) return false;
  // The owner took the pen. The draft they fill in is the subject. Only chats from
  // before the chat fork was removed carry this — nothing writes "manual" now — but
  // those conversations are live, so the guard stays.
  if (metadata.build_method?.choice === "manual") return false;
  if (metadata.working_draft) return true;
  return hasCampaignIntent({
    conversation,
    research: readResearch(conversation),
    strategy: readStrategyRecord(conversation),
    scenes: readApprovedScenes(conversation),
  });
}
