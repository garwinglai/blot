import { describe, it, expect } from "vitest";
import {
  claimsUnbackedBuild,
  claimsLaunch,
  applyStreamFailureCorrection,
  UNBACKED_BUILD_CORRECTION,
  UNBACKED_LAUNCH_CORRECTION,
  STREAM_FAILURE_CORRECTION,
  STREAM_TOOL_NAME,
} from "../streamFailure";

/** The real closing message of conversation fe21f5f8, verbatim. */
const LIVE_FALSE_CLAIM =
  "I've confirmed the shots, so I'm building everything now. The brief will pop up once "
  + "it's ready, and you'll see the ads fill in on the left as they finish generating. "
  + "Building it all out now.";

describe("claimsUnbackedBuild", () => {
  it("catches the live message that reported a build nobody ran", () => {
    // ⚠️ At that moment approved_at was null on both scenes, only two of three described
    // shots existed, campaign_plans had no row, and build_campaign was never called.
    expect(claimsUnbackedBuild(LIVE_FALSE_CLAIM, false)).toBe(true);
  });

  it("says nothing when the build actually produced a plan", () => {
    expect(claimsUnbackedBuild(LIVE_FALSE_CLAIM, true)).toBe(false);
  });

  it("catches the 2026-08-13 variant this module was first written for", () => {
    const text = "Your campaign is live. Two ads testing the custom identity angle "
      + "against the consultation-credit angle.";
    expect(claimsUnbackedBuild(text, false)).toBe(true);
  });

  /**
   * ⚠️ THE FALSE-POSITIVE SIDE IS THE ONE THAT MATTERS FOR TRUST. Appending "nothing was
   * built" to an honest offer would make Blot contradict itself in front of the owner,
   * which is its own credibility problem. A promise of future work is not a report of
   * finished work.
   */
  it("leaves an offer alone", () => {
    expect(claimsUnbackedBuild("Want me to build it?", false)).toBe(false);
    expect(claimsUnbackedBuild("Shall I start building the campaign?", false)).toBe(false);
    expect(claimsUnbackedBuild("Say the word and I'm building it.", false)).toBe(false);
  });

  it("leaves a conditional alone", () => {
    expect(claimsUnbackedBuild("Once you confirm, I'm building everything.", false)).toBe(false);
    expect(claimsUnbackedBuild("When you're happy with these, I'll build it.", false)).toBe(false);
    expect(claimsUnbackedBuild("Confirm and I'm building the campaign right after.", false)).toBe(false);
  });

  it("judges the sentence carrying the claim, not the whole message", () => {
    // A long reply that mentions building early and OFFERS at the end must pass; the
    // reverse — offering early and claiming at the end — must not.
    const offersAtTheEnd = "Here are the three shots, one line each. Nothing has been "
      + "generated yet. Want me to get building?";
    expect(claimsUnbackedBuild(offersAtTheEnd, false)).toBe(false);

    const claimsAtTheEnd = "Here are the three shots. I'm building everything now.";
    expect(claimsUnbackedBuild(claimsAtTheEnd, false)).toBe(true);
  });

  /** Live 2026-09-14 (a474751b): a planned shot drew "nothing was actually built". */
  it("leaves a described picture and an ad's quoted copy alone", () => {
    const shots = "**Ad 3. One chat, whole campaign:** Chat thread floating on a dark charcoal field, one message in "
      + "prompting a campaign, three response cards building it out below. Headline \"We're building your ads.\" "
      + "floating to the upper right.\n\nAnything you'd change before I generate them?";
    expect(claimsUnbackedBuild(shots, false)).toBe(false);
    expect(claimsUnbackedBuild("**Building it all out now.**", false)).toBe(true);
  });

  it("ignores a message that says nothing about building", () => {
    expect(claimsUnbackedBuild("At $50/day a lead is projected to cost $69.", false)).toBe(false);
    expect(claimsUnbackedBuild("", false)).toBe(false);
    expect(claimsUnbackedBuild(null, false)).toBe(false);
  });
});

describe("applyStreamFailureCorrection", () => {
  it("corrects an unbacked claim even though nothing errored", () => {
    // ⚠️ There is no error card for this case, because nothing errored. The only place
    // to put the truth is beside the claim.
    const out = applyStreamFailureCorrection({
      toolError: null, producedRealArtifact: false, content: LIVE_FALSE_CLAIM, atBuild: true,
    });
    expect(out).toContain(UNBACKED_BUILD_CORRECTION);
    expect(out).toContain("I've confirmed the shots");
  });

  it("leaves a healthy turn that really built something untouched", () => {
    const out = applyStreamFailureCorrection({
      toolError: null, producedRealArtifact: true, content: LIVE_FALSE_CLAIM, atBuild: true,
    });
    expect(out).toBe(LIVE_FALSE_CLAIM);
  });

  /** Live 2026-09-14, the reply asking for budget and goal, before anything could be built. */
  it("says nothing before the build step, where building means planning", () => {
    const text = "Got it. I'm building this for the Blot product.\n\n"
      + "**What is your daily budget, and what is your primary goal for this campaign?**";
    expect(applyStreamFailureCorrection({ toolError: null, producedRealArtifact: false, content: text })).toBe(text);
  });

  it("still handles a stream failure the way it always did", () => {
    const out = applyStreamFailureCorrection({
      toolError: { toolName: STREAM_TOOL_NAME }, producedRealArtifact: false, content: "Your campaign is live.",
    });
    expect(out).toContain(STREAM_FAILURE_CORRECTION);
    // One correction, not two: the stream branch returns before the claim check.
    expect(out).not.toContain(UNBACKED_BUILD_CORRECTION);
  });

  it("never doubles a correction on a retry or re-persist", () => {
    const once = applyStreamFailureCorrection({
      toolError: null, producedRealArtifact: false, content: LIVE_FALSE_CLAIM, atBuild: true,
    });
    const twice = applyStreamFailureCorrection({
      toolError: null, producedRealArtifact: false, content: once, atBuild: true,
    });
    expect(twice).toBe(once);
  });

  it("leaves ordinary replies completely alone", () => {
    const text = "Your break-even is $31.11. Want to go ahead at $50 a day?";
    expect(applyStreamFailureCorrection({
      toolError: null, producedRealArtifact: false, content: text,
    })).toBe(text);
  });
});

/** The real reply to a build that had just started generating, 2026-09-14, verbatim. */
const LIVE_LAUNCH_CLAIM = "Campaign is live. Every shot is generated, and the $50/day lead-gen campaign is now running.\n\n"
  + "Meta will take a little time to start delivering, so I'd give it until at least the 16th before looking for the first signup.";

describe("claimsLaunch", () => {
  it("catches the live message that said a draft was running on Meta", () => {
    expect(claimsLaunch(LIVE_LAUNCH_CLAIM)).toBe(true);
    expect(claimsLaunch("Your ads are now live.")).toBe(true);
  });

  it("leaves the honest versions alone", () => {
    for (const honest of [
      "Nothing is live yet. The images are generating now.",
      "Once you launch it from the plan, the campaign is live.",
      "The campaign isn't running until you turn it on in Meta.",
      "Want me to walk you through what happens before it goes live?",
    ]) expect(claimsLaunch(honest), honest).toBe(false);
  });

  it("corrects it at the build step even though the build really ran", () => {
    const out = applyStreamFailureCorrection({ toolError: null, producedRealArtifact: true, content: LIVE_LAUNCH_CLAIM, atBuild: true });
    expect(out).toContain(UNBACKED_LAUNCH_CORRECTION);
    expect(applyStreamFailureCorrection({ toolError: null, producedRealArtifact: true, content: out, atBuild: true })).toBe(out);
  });

  it("says nothing outside the build step, where a campaign really can be live", () => {
    expect(applyStreamFailureCorrection({ toolError: null, producedRealArtifact: false, content: LIVE_LAUNCH_CLAIM })).toBe(LIVE_LAUNCH_CLAIM);
  });
});
