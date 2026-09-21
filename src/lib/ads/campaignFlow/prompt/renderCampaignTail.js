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
import { renderPhaseBrief } from "./phaseBrief";

const RESEARCH_IN = new Set([PHASES.GAPS, PHASES.ANGLES, PHASES.BUILD]);
/**
 * ⚠️ THE ADS STEP SEES THE CREATIVE HALF ONLY. Not a preference — it is what stops the
 * angles arriving wrapped in load times and budget maths. See renderResearchBlock.
 */
const RESEARCH_SCOPE_BY_PHASE = { [PHASES.ANGLES]: RESEARCH_SCOPES.CREATIVE };
const ANGLES_IN = new Set([PHASES.ANGLES, PHASES.BUILD]);
const STRATEGY_IN = new Set([PHASES.BUILD]);

export function renderCampaignTail({
  phase, productCheck = null, research = null, strategy = null, angles = null, intake = null, closedGaps = [],
  productTitle = null, productType = null, sharedImages = [], currency = "USD",
} = {}) {
  const brief = renderPhaseBrief(phase, { productTitle, productType, intake, productCheck, research, closedGaps, strategy, angles });
  if (!brief) return "";
  return [
    RESEARCH_IN.has(phase)
      ? renderResearchBlock(research, { productTitle, sharedImages, scope: RESEARCH_SCOPE_BY_PHASE[phase] || RESEARCH_SCOPES.FULL })
      : "",
    ANGLES_IN.has(phase) ? renderAnglesBlock(angles, { sharedImages }) : "",
    STRATEGY_IN.has(phase) ? renderStrategyBlock(strategy, { currency }) : "",
    brief,
  ].filter(Boolean).join("\n\n");
}
