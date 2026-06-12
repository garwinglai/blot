/**
 * Barrel for unified Blot agent context blocks.
 *
 * Each renderer takes a slice of route-handler state and returns a string
 * to splice into the system prompt. Renderers return "" when their block
 * doesn't apply this turn — the unified prompt builder then conditionally
 * concatenates only the non-empty ones.
 */

export { renderActivePlanBlock } from "./activePlan";
export {
  renderCampaignContextBlock,
  renderPageContextBlock,
  renderPageSwitchBlock,
} from "./campaignContext";
export { renderNotificationBlock } from "./notification";
export { renderMentionsBlock } from "./mentions";
export { renderNewCampaignGuardBlock } from "./newCampaignGuard";
export { renderCreativePhaseBlock } from "./creativePhase";
export { loadCreativePhaseContext } from "./loadCreativePhase";
