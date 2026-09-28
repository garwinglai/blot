/**
 * Which tools each campaign step is handed.
 *
 * ⚠️ THE NAME AND THE FACTORY ARE ONE ENTRY, AND THIS IS WHY. They were two tables — a
 * list of names per phase, and a map of name to factory — and nothing made them agree.
 * Live 2026-09-21: the assets step's tool was deleted, its factory entry went, its NAME
 * stayed behind, and every turn that reached that step died with
 * `STEP_TOOL_FACTORIES[name] is not a function`. The owner hit it the moment they answered
 * the goal question, as a console error with a broken stream behind it.
 *
 * Lint cannot see it, types would not have caught it in plain JS, and no existing test
 * built the tools for a phase. This one does — for every phase the flow can be in.
 */
import { describe, it, expect } from "vitest";
import { buildSimpleTools } from "../buildSimpleTools";
import { PHASES } from "@/lib/ads/campaignFlow/phase";

const toolsFor = (campaignPhase) => buildSimpleTools({ campaignPhase, mentionScope: { activeProductId: "p1" } });

describe("every step can actually build its tools", () => {
  // The real assertion: constructing them throws if a name has no factory behind it.
  it.each(Object.values(PHASES))("builds without throwing in the %s phase", (phase) => {
    expect(() => toolsFor(phase)).not.toThrow();
  });

  it("gives every phase only real, callable tools", () => {
    for (const phase of Object.values(PHASES)) {
      for (const [name, tool] of Object.entries(toolsFor(phase))) {
        expect(tool, `${phase} → ${name}`).toBeTruthy();
        expect(typeof tool.execute, `${phase} → ${name}`).toBe("function");
      }
    }
  });
});

describe("the steps hold the tools their own work needs, and no more", () => {
  /**
   * The angle step also puts the concepts up, on the turn the owner picks, so they never
   * wait a turn to see what comes next. Neither choice step can build: a build tool there
   * would let a turn skip the owner's pick.
   */
  it("gives each choice step its own tools and nothing that could skip the pick", () => {
    const pick = Object.keys(toolsFor(PHASES.ANGLE_PICK));
    expect(pick).toEqual(expect.arrayContaining(["propose_angle_options", "record_angle_choice", "propose_concepts"]));
    expect(pick).not.toContain("record_concept_choice");
    const concepts = Object.keys(toolsFor(PHASES.CONCEPTS));
    expect(concepts).toEqual(expect.arrayContaining(["propose_concepts", "record_concept_choice"]));
    expect(concepts).not.toContain("propose_angle_options");
    for (const phase of [PHASES.ANGLE_PICK, PHASES.CONCEPTS]) {
      expect(Object.keys(toolsFor(phase)), phase).not.toContain("build_campaign");
      expect(Object.keys(toolsFor(phase)), phase).not.toContain("propose_strategy");
    }
  });

  // Owner call 2026-09-18 removed the approval between writing the strategy and building
  // it, so both belong to the same turn and Blot calls them back to back.
  it("gives the build step both halves of the one shot", () => {
    const names = Object.keys(toolsFor(PHASES.BUILD));
    expect(names).toEqual(expect.arrayContaining(["propose_strategy", "build_campaign"]));
  });

  /**
   * ⚠️ A STEP THAT CLOSES ON THE SERVER HAS NO TOOL AT ALL. Intake, product, gaps and
   * images all close in advanceCampaignFlow, before the turn's prompt exists — a tool
   * cannot close them, because the phase and the tool set are both fixed before the model
   * runs. The assets step learned that the hard way twice: once by closing too late, and
   * once by leaving a dead name behind when its tool was removed.
   */
  it.each([PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.IMAGES])(
    "hands the %s step no step tool to close itself with",
    (phase) => {
      const names = Object.keys(toolsFor(phase));
      expect(names).not.toContain("save_creative_choices");
      expect(names).not.toContain("propose_concepts");
      expect(names).not.toContain("propose_strategy");
      expect(names).not.toContain("build_campaign");
    },
  );
});
