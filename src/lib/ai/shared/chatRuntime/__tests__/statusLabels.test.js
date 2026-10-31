import { describe, it, expect } from "vitest";
import { TOOL_THINKING_STEPS, TOOL_REPEAT_STEPS, TOOL_RESULT_STEPS } from "../constants";
import { toolStepLabel } from "../announceTools";

/**
 * The working checklist keeps every status label as a row, so a turn that shows the same
 * words twice reads as Blot doing one thing twice.
 */
describe("status labels through a campaign build", () => {
  // build_campaign writes the strategy, checks it, and builds, in one call (step 4, 2026-10-31).
  it("never repeats a row while the strategy is written, checked, fixed and built", () => {
    const rows = [
      "Reading your message...",
      "Researching your business...",
      toolStepLabel("build_campaign", false, { action: "plan" }),
      TOOL_RESULT_STEPS.build_campaign({ recorded: false, fix_these: ["x"] }),
      TOOL_REPEAT_STEPS.build_campaign,
      TOOL_RESULT_STEPS.build_campaign({ plan_id: "p", strategy: { recorded: true, version: 1 } }),
    ];
    expect(new Set(rows).size).toBe(rows.length);
  });

  it("says a revision is being written up, not the whole campaign", () => {
    expect(TOOL_RESULT_STEPS.build_campaign({ plan_id: "p", strategy: { version: 2 } })).toBe("Writing up what changed...");
  });

  it("labels setup by what it is doing", () => {
    expect(toolStepLabel("campaign_setup", false, { action: "save" })).toBe(TOOL_THINKING_STEPS["campaign_setup.save"]);
  });

  it("keeps UI copy free of em dashes and semicolons", () => {
    const results = Object.values(TOOL_RESULT_STEPS).flatMap((f) => [f(null), f({ error: "x" }), f({ recorded: false })]);
    for (const label of [...Object.values(TOOL_REPEAT_STEPS), ...results]) expect(label, label).not.toMatch(/[—;]/);
  });
});
