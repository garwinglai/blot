import { describe, it, expect } from "vitest";
import { researchScope } from "../renderCampaignTail";
import { RESEARCH_SCOPES } from "../renderResearchBlock";
import { PHASES } from "../../phase";

describe("researchScope", () => {
  it("shows the prices on the research turn when the owner left the budget or goal to Blot", () => {
    expect(researchScope(PHASES.OWN_ADS, { firstFlowTurn: true, intake: { budget_deferred: true } })).toBe(RESEARCH_SCOPES.FULL);
    expect(researchScope(PHASES.AD_COUNT, { firstFlowTurn: true, intake: { goal_deferred: true } })).toBe(RESEARCH_SCOPES.FULL);
  });

  it("keeps the creative half everywhere else", () => {
    expect(researchScope(PHASES.OWN_ADS, { firstFlowTurn: true, intake: { daily_budget_cents: 5000 } })).toBe(RESEARCH_SCOPES.CREATIVE);
    expect(researchScope(PHASES.OWN_ADS, { firstFlowTurn: false, intake: { budget_deferred: true } })).toBe(RESEARCH_SCOPES.CREATIVE);
    expect(researchScope(PHASES.ANGLE_PICK, { firstFlowTurn: false, intake: { budget_deferred: true } })).toBe(RESEARCH_SCOPES.CREATIVE);
    expect(researchScope(PHASES.OFFER, { firstFlowTurn: true, intake: { budget_deferred: true } })).toBe(RESEARCH_SCOPES.OFFER);
    expect(researchScope(PHASES.GAPS, {})).toBe(RESEARCH_SCOPES.FULL);
  });
});
