/**
 * The campaign's part of the prompt tail: what was read, what was proposed, and the step.
 *
 * Each block goes only where its step uses it. Intake has nothing read yet; the
 * creatives step works from the agreed strategy, not the raw research. The step brief is
 * always last, because the last thing read is the job. Pure.
 */
import { PHASES } from "../phase";
import { renderResearchBlock } from "./renderResearchBlock";
import { renderStrategyBlock } from "./renderStrategyBlock";
import { renderPhaseBrief } from "./phaseBrief";

const RESEARCH_IN = new Set([PHASES.DESTINATION, PHASES.GAPS, PHASES.STRATEGY]);
const STRATEGY_IN = new Set([PHASES.STRATEGY, PHASES.CREATIVES, PHASES.BUILD]);

export function renderCampaignTail({
  phase, productCheck = null, research = null, strategy = null, intake = null, closedGaps = [], wentAheadOn = null, productTitle = null, sharedImages = [], currency = "USD",
} = {}) {
  const brief = renderPhaseBrief(phase, { productTitle, intake, productCheck, research, closedGaps, wentAheadOn, strategy });
  if (!brief) return "";
  return [
    RESEARCH_IN.has(phase) ? renderResearchBlock(research, { productTitle, sharedImages }) : "",
    STRATEGY_IN.has(phase) ? renderStrategyBlock(strategy, { currency }) : "",
    brief,
  ].filter(Boolean).join("\n\n");
}
