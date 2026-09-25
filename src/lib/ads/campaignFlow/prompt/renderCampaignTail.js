/**
 * The campaign's part of the prompt tail: what was read, what was proposed, and the step.
 *
 * Each block goes only where its step uses it. Intake has nothing read yet; the build
 * reads all three, because it writes the strategy from the research around the ads the
 * owner agreed. The step brief is always last, because the last thing read is the job. Pure.
 */
import { PHASES } from "../phase";
import { renderResearchBlock, RESEARCH_SCOPES } from "./renderResearchBlock";
import { renderStrategyBlock } from "./renderStrategyBlock";
import { renderAnglesBlock } from "./renderAnglesBlock";
import { renderCreativesBlock } from "./renderCreativesBlock";
import { renderOfferBlock } from "./renderOfferBlock";
import { renderPhaseBrief } from "./phaseBrief";

// ⚠️ OFFER IS IN HERE, AND IT WAS NOT UNTIL 2026-09-23. With no research block the step
// could not see the product's own price, so it asked for it — see renderResearchBlock.
const RESEARCH_IN = new Set([PHASES.OFFER, PHASES.GAPS, PHASES.ASSETS, PHASES.ANGLES, PHASES.BUILD]);
/**
 * ⚠️ THE ADS STEP SEES THE CREATIVE HALF ONLY. Not a preference — it is what stops the
 * angles arriving wrapped in load times and budget maths. See renderResearchBlock.
 */
const RESEARCH_SCOPE_BY_PHASE = {
  [PHASES.OFFER]: RESEARCH_SCOPES.OFFER,
  [PHASES.ASSETS]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.ANGLES]: RESEARCH_SCOPES.CREATIVE,
};
// The answer travels to the step that uses it: the ads are written from it, and the build
// passes those ads through, so both need to know what each picture was for.
const CREATIVES_IN = new Set([PHASES.ANGLES, PHASES.BUILD]);
// The ads say it and the strategy prices it, so both are told — including when the answer
// was "no promotion", which is what stops one being invented into a hook.
const OFFER_IN = new Set([PHASES.GAPS, PHASES.ASSETS, PHASES.ANGLES, PHASES.BUILD]);
const ANGLES_IN = new Set([PHASES.ANGLES, PHASES.BUILD]);
const STRATEGY_IN = new Set([PHASES.BUILD]);

export function renderCampaignTail({
  phase, productCheck = null, research = null, strategy = null, angles = null, creatives = null, offer = null, anglePick = null, intake = null, closedGaps = [], intakeUnread = false,
  productTitle = null, productType = null, sharedImages = [], currency = "USD", firstFlowTurn = false,
  // What the review step read out of the owner's own words this turn: the priced facts that
  // moved, and whether they claimed to have fixed something. See reviewBrief.
  moved = [], claimedAFix = false,
} = {}) {
  const brief = renderPhaseBrief(phase, { productTitle, productType, intake, productCheck, research, closedGaps, strategy, angles, creatives, offer, anglePick, sharedImages, intakeUnread, firstFlowTurn, moved, claimedAFix });
  if (!brief) return "";
  return [
    RESEARCH_IN.has(phase)
      ? renderResearchBlock(research, { productTitle, sharedImages, scope: RESEARCH_SCOPE_BY_PHASE[phase] || RESEARCH_SCOPES.FULL })
      : "",
    OFFER_IN.has(phase) ? renderOfferBlock(offer) : "",
    CREATIVES_IN.has(phase) ? renderCreativesBlock(creatives, { sharedImages }) : "",
    ANGLES_IN.has(phase) ? renderAnglesBlock(angles, { sharedImages }) : "",
    STRATEGY_IN.has(phase) ? renderStrategyBlock(strategy, { currency }) : "",
    brief,
  ].filter(Boolean).join("\n\n");
}
