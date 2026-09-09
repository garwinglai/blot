import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * The classifier must know an ad CREATIVE from an ad CAMPAIGN.
 *
 * ⚠️ THE BUG THIS GUARDS. Live 2026-09-08: typing "Generate an ad" in chat put up
 * the campaign-build fork ("Two ways to do this — Have Blot generate / You build
 * the campaign") instead of making an ad. Measured against the real classifier,
 * "Generate an ad" returned `plan` while "Generate an ad for my product" and "make
 * me an ad image" both returned `converse` — so the classifier understood the
 * fuller phrasings and had nowhere to put the bare one.
 *
 * Root cause was a MISSING DISTINCTION, not a bad keyword. CLASSIFIER_PROMPT
 * described three modes, none of which was "they want a picture", and then framed
 * the whole plan/converse decision as "ACTION INTENT vs QUESTION". "Generate an ad"
 * is unambiguously action intent, so that binary sent it to `plan` every time.
 *
 * ⚠️ WHY THIS COSTS MORE THAN A MISROUTE. `plan` makes shouldAskBuildMethod true,
 * and runBuildMethodChoiceTrigger runs INSTEAD of runBlot — a deterministic card,
 * no LLM call. So Blot never reasons about the message at all and cannot offer the
 * creative path even though generate_ad is always registered. `converse` is
 * recoverable (Blot can still ask, and can still start a campaign); `plan` is not.
 * That asymmetry is why the tie-break resolves to converse.
 *
 * ⚠️ THIS IS A SOURCE GUARD, NOT AN EVAL. classifyMode is an LLM call, so asserting
 * its verdict would put a paid, non-deterministic request in the unit suite. The
 * behavior was verified live instead (16/16 cases, and the 4 ambiguous ones stable
 * over 4 runs each). What this pins is that the DISTINCTION stays in the prompt —
 * the thing an editor would delete while tidying, reintroducing the bug silently.
 * Same pattern as proposeAdScenesGates.test.js.
 */
const SRC = fs.readFileSync(
  path.join(process.cwd(), "src/lib/ai/classification/classifyMode.js"),
  "utf8",
);

describe("CLASSIFIER_PROMPT: creative vs campaign", () => {
  it("names both sides of the distinction", () => {
    expect(SRC).toMatch(/AD CREATIVE is not an AD CAMPAIGN/i);
    // The creative side has to be described as artwork, or "ad" collapses back
    // into the campaign meaning it had before.
    expect(SRC).toMatch(/image, the video, the headline, the copy/i);
    // And the campaign side as spend, which is the thing that actually costs money.
    expect(SRC).toMatch(/budget, audience, objective, schedule/i);
  });

  it("routes a bare creative request to converse", () => {
    const block = SRC.slice(SRC.indexOf("AD CREATIVE is not"));
    expect(block).toMatch(/"generate an ad"[^\n]*converse/i);
  });

  it("still routes a spend request to plan", () => {
    const block = SRC.slice(SRC.indexOf("AD CREATIVE is not"));
    expect(block).toMatch(/"run ads"[^\n]*plan/i);
  });

  // ⚠️ THE TIE-BREAK IS THE FIX. Without it the model has a distinction but no rule
  // for the genuinely ambiguous case, which is the exact input that broke.
  it("carries the tie-break for an ambiguous 'ad'", () => {
    expect(SRC).toMatch(/THE TIE-BREAK/);
    expect(SRC).toMatch(/NO budget, NO audience, NO schedule and NO launch/i);
  });

  /**
   * ⚠️ THE LINE THAT CAUSED IT. "The key distinction between plan and converse is
   * ACTION INTENT vs QUESTION" is what forced every imperative about an ad into
   * plan. It must stay explicitly corrected, not merely absent — a future edit that
   * re-adds the binary without re-adding the correction rebuilds the bug.
   */
  it("explicitly corrects the action-intent-vs-question framing", () => {
    expect(SRC).toMatch(/NOT "action intent vs question"/i);
    expect(SRC).toMatch(/is CAMPAIGN vs everything else/i);
  });

  it("does not settle this with a keyword regex", () => {
    // The fix is the model's understanding. A regex on "generate an ad" would pass
    // the live cases and fail every phrasing nobody thought of.
    const fastPath = SRC.slice(SRC.indexOf("Deterministic CONVERSE fast-path"));
    expect(fastPath).not.toMatch(/generate|creative|\bad\b/i);
  });
});
