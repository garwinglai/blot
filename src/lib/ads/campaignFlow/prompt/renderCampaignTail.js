/**
 * The campaign's part of the prompt tail: what was read, what was proposed, and the step.
 *
 * Each block goes only where its step uses it. Intake has nothing read yet; the build
 * reads everything, because it writes the strategy and the copy from the research around
 * the concepts the owner chose. The step brief is always last, because the last thing read is the job. Pure.
 */
import { PHASES } from "../phase";
import { renderResearchBlock, RESEARCH_SCOPES } from "./renderResearchBlock";
import { renderStrategyBlock } from "./renderStrategyBlock";
import { renderConceptsBlock } from "./renderConceptsBlock";
import { renderOfferBlock } from "./renderOfferBlock";
import { renderPhaseBrief } from "./phaseBrief";

/**
 * ⚠️ THE ANGLE STEP WAS NOT IN HERE UNTIL 2026-09-28, and that is why its angles came back
 * the same. It had a research scope entry below that nothing ever read, so the step wrote
 * its arguments from the brand kit in the system prompt alone: no page, no product, no
 * past campaigns. Owner call the same day: the angles are Blot's own ideas from context,
 * and this block IS the context.
 *
 * OFFER is in here because with no research block the step could not see the product's own
 * price, so it asked for it — see renderResearchBlock.
 */
const RESEARCH_IN = new Set([PHASES.OFFER, PHASES.GAPS, PHASES.OWN_ADS, PHASES.AD_COUNT, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES, PHASES.CONFIRM, PHASES.BUILD]);
/** The creative steps see the creative half only, so the ideas do not arrive wrapped in load times and budget maths. */
const RESEARCH_SCOPE_BY_PHASE = {
  [PHASES.OFFER]: RESEARCH_SCOPES.OFFER,
  [PHASES.ANGLE_PICK]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.CONCEPTS]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.IMAGES]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.OWN_ADS]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.AD_COUNT]: RESEARCH_SCOPES.CREATIVE,
  [PHASES.CONFIRM]: RESEARCH_SCOPES.CREATIVE,
};
// Told to every step that writes words or prices them, including when the answer was "no
// promotion", which is what stops one being invented into a hook.
const OFFER_IN = new Set([PHASES.GAPS, PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.BUILD]);
// The build writes one ad per chosen concept, so it has to see them and their pictures.
const CONCEPTS_IN = new Set([PHASES.BUILD]);
const STRATEGY_IN = new Set([PHASES.BUILD]);

export function renderCampaignTail({
  phase, productCheck = null, research = null, strategy = null, offer = null, ownAds = null, anglePick = null, concepts = null, images = null,
  intake = null, closedGaps = [], intakeUnread = false,
  productTitle = null, productType = null, sharedImages = [], currency = "USD", firstFlowTurn = false,
  // What the review step read out of the owner's own words this turn: the priced facts that
  // moved, and whether they claimed to have fixed something. See reviewBrief.
  moved = [], claimedAFix = false,
  // Creative v2 (creative/v2/flag.js): the concept step writes whole ads from the short brief.
  creativeV2 = false,
} = {}) {
  const brief = renderPhaseBrief(phase, { productTitle, productType, intake, productCheck, research, closedGaps, strategy, offer, ownAds, anglePick, concepts, images, sharedImages, intakeUnread, firstFlowTurn, moved, claimedAFix, creativeV2 });
  if (!brief) return "";
  return [
    RESEARCH_IN.has(phase)
      ? renderResearchBlock(research, { productTitle, sharedImages, scope: RESEARCH_SCOPE_BY_PHASE[phase] || RESEARCH_SCOPES.FULL, creativeV2 })
      : "",
    OFFER_IN.has(phase) ? renderOfferBlock(offer) : "",
    CONCEPTS_IN.has(phase) ? renderConceptsBlock({ concepts, images, ownAds, research }) : "",
    STRATEGY_IN.has(phase) ? renderStrategyBlock(strategy, { currency }) : "",
    brief,
  ].filter(Boolean).join("\n\n");
}
