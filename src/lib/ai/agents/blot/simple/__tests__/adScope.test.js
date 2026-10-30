import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  ANALYSIS_LIVES_IN_THE_PANEL,
  buildAdScopeBlock,
} from "../modeBlocks";
import { buildSimplePrompt } from "../buildSimplePrompt";
import { CLASSIFIER_PROMPT } from "@/lib/ai/classification/classifyMode";
import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

describe("telling one picture apart from a campaign", () => {
  const idle = () => buildAdScopeBlock(false);

  it("states the answer instead of asking the model to work it out", () => {
    expect(idle()).toMatch(/No campaign is in play/);
    expect(buildAdScopeBlock(true)).toMatch(/A campaign is in play/);
    expect(idle()).toMatch(/already been decided/);
  });

  it("sends a picture request to the studio, with no money questions", () => {
    expect(idle()).toMatch(/generate_ad/);
    expect(idle()).toMatch(/No budget, break-even, audience or objective talk/);
  });

  it("keeps an ad inside a campaign with the campaign", () => {
    expect(buildAdScopeBlock(true)).toMatch(/belongs to it/);
  });

  it("talks the angles through itself, passes the pick to generate_ad, and never writes the words", () => {
    expect(idle()).toMatch(/A short reply to your own question answers that question/);
    expect(idle()).toMatch(/You're a senior media buyer/);
    expect(idle()).toMatch(/generate_ad with the chosen angles/);
    expect(idle()).not.toMatch(/propose_ad_ideas|idea_numbers|\$\{/);
    expect(idle()).toMatch(/free creation/);
    expect(idle()).toMatch(/never write them yourself/);
    expect(idle()).not.toMatch(/text_owner_said/);
  });

  it("starts a campaign only when they ask, and asks when it is unclear", () => {
    expect(idle()).toMatch(/A campaign starts only when they ask for one/);
    expect(idle()).toMatch(/genuinely unclear/);
  });
});

describe("where the fork and the campaign block sit in the prompt", () => {
  const prompt = (opts) => buildSimplePrompt(opts);

  it("says no campaign is in play on a fresh thread, and ships no campaign block", () => {
    expect(prompt({})).toContain("No campaign is in play");
    expect(prompt({})).not.toContain("[BUILDING A CAMPAIGN]");
  });

  it("ships the campaign block once a campaign is asked for, after the fork", () => {
    const p = prompt({ campaignIntent: true });
    expect(p).toContain("A campaign is in play");
    expect(p.indexOf("ONE PICTURE, OR A CAMPAIGN")).toBeLessThan(p.indexOf("[BUILDING A CAMPAIGN]"));
  });

  it("leaves the campaign block off a built plan, a live campaign and a hand-built draft", () => {
    expect(prompt({ campaignIntent: true, plan: { id: "p1" } })).not.toContain("[BUILDING A CAMPAIGN]");
    expect(prompt({ campaignIntent: true, hasCampaignContext: true })).not.toContain("[BUILDING A CAMPAIGN]");
    expect(prompt({ campaignIntent: true, planIsManual: true })).toContain("[COPILOT");
  });

  it("reads artifacts, never the classifier's verdict", () => {
    expect(prompt({ mode: "plan" })).toContain("No campaign is in play");
    expect(prompt({ plan: { id: "p1" } })).toContain("A campaign is in play");
    expect(prompt({ activeProduct: { id: "p1", title: "Switch" } })).toContain("No campaign is in play");
    const phase = read("lib/ads/campaignFlow/phase.js");
    const start = phase.indexOf("export function hasCampaignIntent");
    const body = phase.slice(start, phase.indexOf("\n}", start));
    expect(body).not.toMatch(/\bmode\b|classifyMode/);
  });

  it("is absent when managing a live campaign", () => {
    expect(prompt({ mode: "analyze", hasCampaignContext: true })).not.toContain("ONE PICTURE, OR A CAMPAIGN");
  });
});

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
  it("never claims the account is empty without checking", () => {
    expect(ANALYSIS_LIVES_IN_THE_PANEL)
      .toMatch(/NEVER SAY THEY HAVE NO CAMPAIGNS WITHOUT LOOKING/);
    expect(ANALYSIS_LIVES_IN_THE_PANEL).toMatch(/CALL THE PICKER FIRST/);
  });

  /**
   * ⚠️ A PAUSED CAMPAIGN HAS SPEND AND RESULTS BEHIND IT, which is exactly what
   * there is to read. The picker applies no status filter for this reason, so
   * narrowing the question to what is live throws away the tool's own answer.
   */
  it("counts paused and finished campaigns, not only live ones", () => {
    expect(ANALYSIS_LIVES_IN_THE_PANEL).toMatch(/"RUNNING" IS THE WRONG TEST/);
    expect(ANALYSIS_LIVES_IN_THE_PANEL).toMatch(/Paused, completed and pushed-but-not-live/);
  });

  /** And the tool it is told to call really does return them. */
  it("is backed by a picker that filters no status", () => {
    const tool = read("lib/ai/agents/analyst/tools/listCampaigns.js");
    expect(tool).toMatch(/No status filter/);
    expect(tool).not.toMatch(/effective_status.*ACTIVE/);
  });
});

describe("the classifier", () => {
  it("inherits the job from Blot's own question rather than reading the words", () => {
    expect(CLASSIFIER_PROMPT).toMatch(/A CONTINUATION IS NOT NEW INTENT/);
    expect(CLASSIFIER_PROMPT).toMatch(/inherit its job/);
    expect(CLASSIFIER_PROMPT).toMatch(/which ad angle to use is converse/);
  });
});
