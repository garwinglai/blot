import { describe, it, expect } from "vitest";
import { viabilityNoteFor } from "../buildCampaign";

const plan = (commitment) => ({ objective: "OUTCOME_LEADS", commitment: { goal_cost_per_result_cents: 2212, test: {}, ...commitment } });
const LEADS = { objective: "LEADS" };

/**
 * ⚠️ FACTS, NOT A SCRIPT. The note hands Blot the numbers and leaves the advice to it: price and
 * order value are one lever, angle tests and audiences are others.
 */
describe("viabilityNoteFor", () => {
  it("names the gap with its numbers when the expected cost is above break-even", () => {
    const note = viabilityNoteFor({ strategy: LEADS, planData: plan({
      expected_cost_per_result_cents: 7000, side_check: { break_even_per_result_cents: 2212 },
      goal_realistic: { cost_per_result_cents: 5000 },
    }) });
    expect(note).toContain("At the expected $70.00 per result the campaign does not pay for itself: break-even is $22.12.");
    expect(note).toContain("The best the market has shown is $50.00");
    expect(note).toContain("about 3.2x");
    expect(note).toContain("offer the strategies you judge fit");
  });

  it("says nothing when the expected cost clears break-even", () => {
    expect(viabilityNoteFor({ strategy: LEADS, planData: plan({ expected_cost_per_result_cents: 2000, side_check: { break_even_per_result_cents: 2212 } }) })).toBeNull();
  });

  it("asks for the close rate on a leads plan nobody priced, without guessing one", () => {
    expect(viabilityNoteFor({ strategy: LEADS, planData: plan({ expected_cost_per_result_cents: 7000 }) })).toContain("Profit per lead is unknown");
  });

  it("says nothing on a plan with no goal", () => {
    expect(viabilityNoteFor({ strategy: LEADS, planData: { objective: "OUTCOME_LEADS" } })).toBeNull();
  });
});
