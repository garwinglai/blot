import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * The wait, named next to the button that starts it.
 *
 * ⚠️ AN IMAGE IS THE ONE THING IN THIS PRODUCT THAT TAKES MINUTES, and this is
 * the first one the owner ever asks for. A chat that looks blank at ninety
 * seconds is somebody deciding it is broken and reloading.
 */
describe("the wait on the first ad", () => {
  it("says how long it takes, under the prompt that starts it", () => {
    const task = TUTORIAL_TASKS.find((t) => t.id === "copy_ad");
    expect(task.promptNote).toMatch(/1 to 5 minutes/);
    const box = read("components/features/tutorial/TutorialTryThis.jsx");
    expect(box).toMatch(/\{promptNote\}/);
    /**
     * Under the copy button, not in the prose above it — it is about what happens
     * AFTER the press. ⚠️ THE RENDER, NOT THE PROP. The first `promptNote` in the
     * file is the function's own parameter list, which sits above everything.
     */
    expect(box.indexOf("{promptNote}"))
      .toBeGreaterThan(box.indexOf("<TutorialCopyPrompt text={prompt} />"));
  });
});

/**
 * ⚠️ THE BUG, LIVE 2026-09-10: an owner with two campaigns on the account asked
 * to analyze the most recent one and was told "you don't have any campaigns
 * running yet", then offered a campaign build instead. Both campaigns were
 * PAUSED. Two separate faults in one sentence — a claim about their account made
 * without looking, and "running" used as the test for whether a campaign exists.
 */
describe("being asked to analyze a campaign", () => {
  // The rule lives on the picker itself since step 2 (2026-10-31), where it is read when it is used.
  const picker = read("lib/ai/agents/analyst/tools/askCampaignForAction.js");
  it("never claims the account is empty without checking", () => {
    expect(picker).toMatch(/call it before ever telling them they have no campaigns/);
  });

  /**
   * ⚠️ A PAUSED CAMPAIGN HAS SPEND AND RESULTS BEHIND IT, which is exactly what
   * there is to read. The picker applies no status filter for this reason, so
   * narrowing the question to what is live throws away the tool's own answer.
   */
  it("counts paused and finished campaigns, not only live ones", () => {
    expect(picker).toMatch(/Paused, finished and not-yet-live campaigns can all be analyzed/);
  });

  /** And the tool it is told to call really does return them. */
  it("is backed by a picker that filters no status", () => {
    const tool = read("lib/ai/agents/analyst/tools/listCampaigns.js");
    expect(tool).toMatch(/No status filter/);
    expect(tool).not.toMatch(/effective_status.*ACTIVE/);
  });
});
