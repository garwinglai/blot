/**
 * How hard a turn thinks and the mode it is stamped and routed with, from what is on screen. Pure
 * (step 5 of the one-agent simplification, 2026-10-31).
 *
 * ⚠️ STATE, NEVER A GUESS ABOUT THE MESSAGE. A classifier model call used to label every turn
 * plan / analyze / converse before Blot read it, and its "analyze" also caught drafts, which bought
 * Opus at the deepest effort on every draft turn. Now: a live campaign open is a live read, a draft
 * open is a draft, a campaign asked for is a build, and anything else is plain chat.
 */
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { ONE_BLOT_TIER } from "../oneBlot/oneBlot";

const MODE = { live: "analyze", draft: "plan", building: "plan", chat: "converse" };

/**
 * ⚠️ EFFORT AND MODEL ONLY (step 7, 2026-11-01). This used to pick which instructions and tools Blot
 * got too; now every turn gets the same ones and [RIGHT NOW] says what is on screen. A campaign being
 * set up outranks a campaign opened beside it, since the panel is something the owner is looking at,
 * not a new task; a chat about one campaign (pinned) is never a setup.
 * @param {{ hasCampaignContext: boolean, draftOpen: boolean, adFocused: boolean, building: boolean, pinned?: boolean, buildTier?: string }} s
 *   draftOpen: a plan in scope that has not launched. buildTier: campaignRun's tier while building.
 */
export function turnShape({ hasCampaignContext = false, draftOpen = false, adFocused = false, building = false, pinned = false, buildTier = null } = {}) {
  const situation = draftOpen ? "draft"
    : pinned && hasCampaignContext ? "live"
      : building ? "building"
        : hasCampaignContext ? "live" : "chat";
  const mode = adFocused ? "build" : MODE[situation];
  const tier = situation === "live" ? EFFORT_TIERS.DEEP
    : situation === "draft" ? EFFORT_TIERS.MID
      : situation === "building" ? (buildTier || EFFORT_TIERS.HIGH)
        : ONE_BLOT_TIER;
  return { situation, mode, tier };
}
