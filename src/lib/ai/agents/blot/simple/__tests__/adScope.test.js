import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  ANALYSIS_LIVES_IN_THE_PANEL,
  buildAdScopeBlock,
  PLANNING_BLOCK,
  UNIFIED_BUILD_BLOCK,
} from "../planningBlocks";
import { buildSimplePrompt } from "../buildSimplePrompt";
import { CLASSIFIER_PROMPT } from "@/lib/ai/classification/classifyMode";
import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * ⚠️ THE BUG THIS EXISTS FOR, LIVE 2026-09-10: "Generate an ad for @Switch" was
 * answered with a daily budget recommendation, a break-even calculation, and
 * "does that daily amount work for you, or did you have another figure in mind
 * for this campaign?" — a campaign intake, for a request to draw one picture.
 * It was the first thing the owner ever asked Blot to do, straight off the
 * walkthrough's own suggested prompt.
 */
describe("telling one picture apart from a campaign", () => {
  const idle = () => buildAdScopeBlock(false);

  /**
   * ⚠️ THE ANSWER IS STATED, NOT ASKED. The first version of this block asked the
   * model "is a campaign in play? read the blocks" — and it still answered a
   * request for one picture with a break-even calculation and a $1,585/day
   * recommendation. Whether a campaign is in play is something the prompt builder
   * already knows from its own arguments, so asking was handing back a decision
   * we could simply make.
   */
  it("tells Blot the answer instead of asking for it", () => {
    expect(idle()).toMatch(/NO CAMPAIGN IS IN PLAY ON THIS TURN/);
    expect(buildAdScopeBlock(true)).toMatch(/A CAMPAIGN IS IN PLAY ON THIS TURN/);
    expect(idle()).toMatch(/ALREADY DECIDED FOR YOU/);
    // Never a question the model has to answer from context.
    expect(idle()).not.toMatch(/is a campaign in play right now\?/i);
  });

  it("sends a picture request to the studio, with no money questions", () => {
    expect(idle()).toMatch(/generate_ad/);
    // The exact things that happened instead, named so they cannot.
    expect(idle()).toMatch(/No daily budget, no break-even, no cost-per-sale projection/i);
    expect(idle()).toMatch(/DO NOT OPEN A CAMPAIGN INTAKE/i);
  });

  /** The campaign manual is explicitly out of scope for a picture. */
  it("says the planning blocks do not apply to a picture", () => {
    expect(idle()).toMatch(/\[PLANNING\] and \[THE BUILD\] below describe how you build a CAMPAIGN/);
  });

  it("still sends an ad inside a plan to the build", () => {
    expect(buildAdScopeBlock(true)).toMatch(/belongs to it/i);
  });

  /** A word in the sentence never decides it, in either direction. */
  it("builds a campaign when they ask for one, whatever noun they used", () => {
    expect(idle()).toMatch(/THEY ASKED FOR A CAMPAIGN/);
  });

  /** Asking costs a turn; guessing costs a wrong build or an interrogation. */
  it("asks rather than guessing when it is genuinely unclear", () => {
    expect(idle()).toMatch(/GENUINELY UNCLEAR/);
  });

  /**
   * ⚠️ AN IMAGE IS NOT A COMMITMENT TO A CAMPAIGN. Handing back a picture and
   * then sliding into gathering a budget is the same failure one turn later.
   */
  it("does not turn a delivered picture into an intake", () => {
    expect(idle()).toMatch(/AN IMAGE IS NOT A COMMITMENT TO A CAMPAIGN/);
  });
});

/**
 * ⚠️ ORDER IS THE FIX, NOT JUST THE WORDS. The build block's "BUILD_CAMPAIGN
 * MAKES THE CREATIVES, not the image studio tools" bullet is emphatic and long,
 * and the exception that should have applied — "those studio tools are only for a
 * standalone image the user asks for" — is a parenthetical at the end of it,
 * inside a block titled "one conversation, one yes, the whole campaign". The rule
 * was there; it was in no position to win.
 */
describe("where the fork sits in the prompt", () => {
  const prompt = (opts) => buildSimplePrompt(opts);

  /**
   * ⚠️ BEFORE THE CAMPAIGN MANUAL, NOT AFTER IT. PLANNING_BLOCK is the longest
   * thing in this prompt, it is titled "how you build a campaign", and it opens by
   * telling Blot to work out the product, the budget and the audience. Read before
   * anything says which job this turn is, it is a full manual for the wrong one.
   */
  it("is read before the planning manual and the build block", () => {
    const p = prompt({});
    const fork = p.indexOf("ONE PICTURE, OR A CAMPAIGN");
    const planning = p.indexOf("[PLANNING — how you build a campaign]");
    const build = p.indexOf("[THE BUILD — one conversation");
    expect(fork).toBeGreaterThan(-1);
    expect(fork).toBeLessThan(planning);
    expect(fork).toBeLessThan(build);
  });

  /** And the manual says out loud that it is for one job. */
  it("scopes the planning manual to campaign turns", () => {
    expect(PLANNING_BLOCK).toMatch(/THIS BLOCK IS FOR WHEN A CAMPAIGN IS THE JOB/);
  });

  /** The build block still holds the rule it always held, unchanged. */
  it("leaves the build block's own rule alone", () => {
    expect(UNIFIED_BUILD_BLOCK).toMatch(/BUILD_CAMPAIGN MAKES THE CREATIVES/);
  });

  /** An empty conversation is the case that kept failing. */
  it("says no campaign is in play on a fresh thread", () => {
    expect(prompt({})).toContain("NO CAMPAIGN IS IN PLAY ON THIS TURN");
  });

  /**
   * A plan in the thread flips it, without anyone reading a verb.
   *
   * ⚠️ AND A `plan` CLASSIFICATION DOES NOT. That clause was in here and it made
   * the fork circular — the classifier's guess is the unreliable thing, so using
   * it to decide meant one misread turn handed Blot the campaign manual. Only
   * artifacts count. See the continuation tests below.
   */
  it("says a campaign is in play once there is a plan, and not before", () => {
    expect(prompt({ plan: { id: "p1" }, hasPlanState: true }))
      .toContain("A CAMPAIGN IS IN PLAY ON THIS TURN");
    expect(prompt({ hasCampaignContext: true }))
      .toContain("A CAMPAIGN IS IN PLAY ON THIS TURN");
    expect(prompt({ mode: "plan" })).toContain("NO CAMPAIGN IS IN PLAY ON THIS TURN");
  });

  /**
   * ⚠️ NOT ON ANALYZE TURNS. Those manage a live campaign, where there is no fork
   * to settle and the block would be a paragraph of irrelevance in every request.
   */
  it("is absent when managing a live campaign", () => {
    expect(prompt({ mode: "analyze", hasCampaignContext: true }))
      .not.toContain("ONE PICTURE, OR A CAMPAIGN");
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

/**
 * ⚠️ THE SECOND REPORT, LIVE 2026-09-10, AND IT FAILED TWO TURNS IN RATHER THAN
 * ON THE ASK. "Generate an ad for @Switch" opened the creative gate correctly —
 * Blot recommended an angle and asked what the picture should look like. The
 * owner replied "you make the call". That reply was read as fresh campaign
 * intent, and from there it was a break-even, a $1,585/day budget, an ad-account
 * picker and a build-method card, in a conversation where the word campaign was
 * never typed.
 */
describe("a short reply to Blot's own question", () => {
  const idle = () => buildAdScopeBlock(false);

  /**
   * ⚠️ THE FORK MUST READ ARTIFACTS, NEVER THE CLASSIFIER'S GUESS. `mode` was in
   * the condition, which made it circular: the verdict that is unreliable was
   * feeding the correction meant to compensate for it, so one misread turn
   * announced "a campaign is in play" and handed Blot the campaign manual.
   */
  it("does not let a misread turn flip the fork", () => {
    const src = read("lib/ai/agents/blot/simple/buildSimplePrompt.js");
    expect(src).toMatch(
      /const campaignInPlay = Boolean\(plan \|\| hasPlanState \|\| hasCampaignContext \|\| campaignIntent\);/,
    );
    expect(src).not.toMatch(/campaignInPlay[\s\S]{0,80}mode === "plan"/);
    // A plan-classified turn with no plan anywhere is still not a campaign.
    expect(buildSimplePrompt({ mode: "plan" })).toContain("NO CAMPAIGN IS IN PLAY ON THIS TURN");
    // Real evidence still flips it.
    expect(buildSimplePrompt({ plan: { id: "p1" } })).toContain("A CAMPAIGN IS IN PLAY ON THIS TURN");
  });

  /**
   * ⚠️ campaignIntent JOINED THE FORK AND IT IS STILL ARTIFACTS ONLY. It is there so
   * this block and the tail's [THIS TURN] beat block are derived from ONE fact — they
   * used to disagree, and the tail wins (see toMessages), which is how "create an ad
   * for @Switch" came back with a landing page audit on 2026-09-11. The guard is that
   * nothing in resolveCampaignIntent may read the classifier.
   */
  it("keeps the widened fork free of the classifier's verdict", () => {
    const src = read("lib/ai/agents/blot/simple/campaignBeat.js");
    // The executable body only — the surrounding prose is allowed to discuss `mode`,
    // and at length, because explaining why it is banned is the point of it.
    const start = src.indexOf("export function resolveCampaignIntent");
    const body = src.slice(start, src.indexOf("\n}", start));
    expect(start).toBeGreaterThan(-1);
    expect(body).not.toMatch(/\bmode\b/);
    expect(body).not.toMatch(/classifyMode|needs_extended_thinking|"plan"/);
    // Answering "who builds this campaign?" IS the owner asking for one.
    expect(
      buildSimplePrompt({ campaignIntent: true }),
    ).toContain("A CAMPAIGN IS IN PLAY ON THIS TURN");
    // Anchoring a product is not.
    expect(
      buildSimplePrompt({ activeProduct: { id: "p1", title: "Switch" } }),
    ).toContain("NO CAMPAIGN IS IN PLAY ON THIS TURN");
  });

  /** The rule the whole failure turned on, stated where Blot reads it. */
  it("tells Blot a reply to its own question is not a new job", () => {
    expect(idle()).toMatch(/A REPLY TO YOUR OWN QUESTION IS NEVER A NEW JOB/);
    expect(idle()).toMatch(/never on its own words/i);
  });

  /**
   * ⚠️ "YOU DECIDE" IS AN ANSWER. generate_ad needs two verbatim quotes, and this
   * avatar hands over the call constantly — treating that as a non-answer is how
   * Blot stalls on the one thing it was asked for.
   */
  it("treats handing over the call as completing both image gates", () => {
    expect(idle()).toMatch(/COMPLETES BOTH IMAGE GATES/);
    expect(idle()).toMatch(/owner_said/);
    expect(idle()).toMatch(/text_owner_said/);
  });

  /**
   * ⚠️ THE CONSENT RULE, WHICH IS THE GENERAL FORM OF ALL OF THIS. The owner
   * never typed the word campaign, and a campaign started anyway.
   */
  it("requires an actual request before any money talk", () => {
    expect(idle()).toMatch(/A CAMPAIGN STARTS WHEN THEY ASK FOR ONE, AND ONLY THEN/);
    expect(idle()).toMatch(/If you cannot point at the sentence where they asked/);
  });

  /**
   * ⚠️ AND THE CLASSIFIER HAS TO KNOW IT TOO, because `mode` still gates other
   * surfaces — the build-method card fires on a plan verdict, which is how "Two
   * ways to do this" appeared in the middle of making one picture.
   */
  it("teaches the classifier to inherit the job, not read the words", () => {
    expect(CLASSIFIER_PROMPT).toMatch(/A CONTINUATION IS NOT NEW INTENT/);
    expect(CLASSIFIER_PROMPT).toMatch(/inherit its job/);
    // The same words classify differently depending on what was asked.
    expect(CLASSIFIER_PROMPT).toMatch(/which ad angle to use is converse/);
  });
});
