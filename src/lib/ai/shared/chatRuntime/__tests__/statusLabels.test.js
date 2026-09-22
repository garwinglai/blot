import { describe, it, expect } from "vitest";
import { BUILD_ESTIMATE_PHRASE } from "@/lib/ads/campaignFlow/buildEstimate";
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
      phaseSettings(PHASES.BUILD).restingStatus,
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

  // One turn writes the strategy and then builds it, so its rows run back to back and
  // any repeat between the two halves reads as the turn going round in a circle.
  it("never repeats a row while the strategy is written and then built", () => {
    const rows = [
      phaseSettings(PHASES.BUILD).restingStatus,
      TOOL_THINKING_STEPS.propose_strategy,
      TOOL_RESULT_STEPS.propose_strategy({ recorded: true, version: 1 }),
      TOOL_THINKING_STEPS.build_campaign,
      TOOL_RESULT_STEPS.build_campaign({ build_started: true }),
    ];
    expect(new Set(rows).size).toBe(rows.length);
  });

  // A resumed turn only has the build left, so it must not promise the two or three
  // minutes the first attempt did.
  it("drops the estimate once the strategy is already on record", () => {
    const fresh = phaseSettings(PHASES.BUILD, { strategy: null });
    const resumed = phaseSettings(PHASES.BUILD, { strategy: { versions: [{ n: 1 }], current: 1 } });
    // Through the shared constant: what has to hold is that the estimate is THERE, and its
    // wording has already been shortened once to fit the header it lives in.
    expect(fresh.restingStatus).toContain(BUILD_ESTIMATE_PHRASE);
    expect(resumed.restingStatus).not.toContain(BUILD_ESTIMATE_PHRASE);
    expect(resumed.restingStatus).not.toBe(fresh.restingStatus);
  });

  it("keeps UI copy free of em dashes and semicolons", () => {
    const results = Object.values(TOOL_RESULT_STEPS).flatMap((f) => [f(null), f({ error: "x" }), f({ recorded: false })]);
    for (const label of [...Object.values(TOOL_REPEAT_STEPS), ...results]) expect(label, label).not.toMatch(/[—;]/);
  });
});
