import { describe, it, expect } from "vitest";
import { TOOL_THINKING_STEPS, TOOL_REPEAT_STEPS, TOOL_RESULT_STEPS } from "../constants";
import { PHASES, phaseSettings } from "@/lib/ads/campaignFlow/phase";

/**
 * The working checklist keeps every status label as a row, so a turn that shows the same
 * words twice reads as Blot doing one thing twice.
 */
describe("status labels through a campaign turn", () => {
  it("never repeats a row while the strategy is written, checked, fixed and written up", () => {
    const rows = [
      "Reading your message...",
      "Researching your business...",
      phaseSettings(PHASES.STRATEGY).restingStatus,
      TOOL_THINKING_STEPS.propose_strategy,
      TOOL_RESULT_STEPS.propose_strategy({ recorded: false, fix_these: ["x"] }),
      TOOL_REPEAT_STEPS.propose_strategy,
      TOOL_RESULT_STEPS.propose_strategy({ recorded: true, version: 1 }),
    ];
    expect(new Set(rows).size).toBe(rows.length);
  });

  it("says a revision is being written up, not the whole strategy", () => {
    expect(TOOL_RESULT_STEPS.propose_strategy({ recorded: true, version: 2 })).toBe("Writing up what changed...");
  });

  it("never repeats a row while the pictures are drafted, approved and built", () => {
    const rows = [
      phaseSettings(PHASES.CREATIVES).restingStatus,
      TOOL_THINKING_STEPS.propose_ad_scenes,
      TOOL_RESULT_STEPS.propose_ad_scenes({ shots: [] }),
      TOOL_THINKING_STEPS.confirm_ad_scenes,
      TOOL_RESULT_STEPS.confirm_ad_scenes({ approved_ad_indexes: [0] }),
      TOOL_THINKING_STEPS.build_campaign,
    ];
    expect(new Set(rows).size).toBe(rows.length);
    expect(phaseSettings(PHASES.BUILD).restingStatus).not.toBe(TOOL_THINKING_STEPS.build_campaign);
  });

  it("keeps UI copy free of em dashes and semicolons", () => {
    const results = Object.values(TOOL_RESULT_STEPS).flatMap((f) => [f(null), f({ error: "x" }), f({ recorded: false })]);
    for (const label of [...Object.values(TOOL_REPEAT_STEPS), ...results]) expect(label, label).not.toMatch(/[—;]/);
  });
});
