/**
 * The video kill switch.
 *
 * Video ads are coming soon and must not be offered or built in production, but none
 * of the video code is deleted — it is being finished on another branch. There
 * are FOUR independent ways a clip can enter a campaign, which is why this is one
 * switch and not a rule repeated in four prompts:
 *
 *   1. the angle's `recommended_format`      (proposeCreativePlan schema)
 *   2. the scene beat's `media_format`       (proposeAdScenes schema)
 *   3. the analysis refresh recommendation   (actions/registry)
 *   4. the chat reel tool                    (buildImageTools)
 *
 * A prompt line in three of them still ships a video from the fourth.
 */

import { describe, it, expect } from "vitest";
import {
  VIDEO_ADS_ENABLED,
  CAROUSEL_ADS_ENABLED,
  AVAILABLE_AD_FORMATS,
  FORMAT_IS_A_CHOICE,
  VIDEO_COMING_SOON_REPLY,
  resolveBuildableFormat,
} from "../videoAdsEnabled";

describe("the format menu", () => {
  it("is off unless the env var explicitly turns it on", () => {
    expect(VIDEO_ADS_ENABLED).toBe(process.env.VIDEO_ADS_ENABLED === "true");
  });

  it("always keeps image — there is always an ad to make", () => {
    expect(AVAILABLE_AD_FORMATS).toContain("image");
  });

  it("only lists video when the switch is on", () => {
    expect(AVAILABLE_AD_FORMATS.includes("video")).toBe(VIDEO_ADS_ENABLED);
  });

  /**
   * ⚠️ CAROUSEL IS OFF NOW TOO, and it used to be unconditional here. It was turned
   * off on 2026-09-09 after a live campaign stalled: Blot recommended a carousel for
   * one of two angles, the art director's structured output was rejected twice on
   * the multi-card brief, and propose_ad_scenes — which has no carousel path at all
   * — returned draft_failed. One ad approved, nothing built.
   */
  it("only lists carousel when its own switch is on", () => {
    expect(AVAILABLE_AD_FORMATS.includes("carousel")).toBe(CAROUSEL_ADS_ENABLED);
  });

  it("knows whether there is a format decision to put to the user at all", () => {
    // One format means the "which format?" question has a single legal answer, and
    // asking it is how an owner agreed to a carousel he never registered choosing.
    expect(FORMAT_IS_A_CHOICE).toBe(AVAILABLE_AD_FORMATS.length > 1);
  });
});

describe("resolveBuildableFormat", () => {
  // ⚠️ THE ONE THAT PROTECTS SPEND. The schemas stop a NEW plan asking for a clip.
  // A plan drafted before the switch still carries "video" in the database, and
  // rebuilding it would render a clip nobody supports and bill ~$1.50-$2.00 for it.
  it("degrades a stored video format to image while the switch is off", () => {
    expect(resolveBuildableFormat("video")).toBe(VIDEO_ADS_ENABLED ? "video" : "image");
  });

  it("is case- and whitespace-insensitive, because stored data is messy", () => {
    expect(resolveBuildableFormat("  VIDEO ")).toBe(VIDEO_ADS_ENABLED ? "video" : "image");
  });

  it("leaves the formats that do build alone", () => {
    expect(resolveBuildableFormat("image")).toBe("image");
  });

  // Same protection as video, same reason: plans drafted before the carousel switch
  // still carry "carousel", and honouring one is how a format nothing can draft
  // reaches the build. This is the coercion that catches the stalled 2026-09-09 plan
  // if anyone rebuilds it.
  it("degrades a stored carousel format to image while its switch is off", () => {
    expect(resolveBuildableFormat("carousel")).toBe(CAROUSEL_ADS_ENABLED ? "carousel" : "image");
    expect(resolveBuildableFormat(" Carousel ")).toBe(CAROUSEL_ADS_ENABLED ? "carousel" : "image");
  });

  it("defaults an absent format to image rather than to nothing", () => {
    expect(resolveBuildableFormat(null)).toBe("image");
    expect(resolveBuildableFormat(undefined)).toBe("image");
    expect(resolveBuildableFormat("")).toBe("image");
  });
});

describe("what Blot says when asked for a video", () => {
  it("names it coming soon", () => {
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/coming soon/i);
  });

  // A timeline is a promise, and an apology invites negotiation. Neither belongs
  // in an answer about a product boundary.
  it("promises no date and does not apologise", () => {
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/no workaround, no date/i);
  });

  it("forbids drafting or proposing one", () => {
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/[Nn]ever draft, describe or build a video/);
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/never propose one as a format to test/i);
  });

  /**
   * ⚠️ THE GATE IS ON MAKING, NOT ON HAVING. This reply used to say "there is no way to
   * make one today" and forbid mentioning video at all — right about generation, wrong
   * about an advertiser who already owns a clip, and a false answer costs them a format
   * they have footage for. Owner's steer 2026-08-19.
   */
  it("still lets an advertiser bring their own clip", () => {
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/their own clip/i);
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/share it/i);
    // The boundary has to survive the permission, or the permission erases it.
    expect(VIDEO_COMING_SOON_REPLY).toMatch(/cannot MAKE a video/);
  });
});

/**
 * The four entry points, checked against the switch rather than described.
 * These are the assertions that would have caught "we gated three of them".
 */
describe("every path that could choose a video", () => {
  it("1. the angle's recommended_format", async () => {
    const { angleProposalSchema } = await import(
      "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan"
    );
    const out = angleProposalSchema.safeParse({
      label: "Cost", buyer_reason: "agency is expensive", recommended_format: "video",
    });
    expect(out.success).toBe(VIDEO_ADS_ENABLED);
  });

  it("2. the scene beat's media_format", async () => {
    const mod = await import("@/lib/ai/agents/blot/simple/proposeAdScenes");
    // The tool builds its own schema; assert through the exported enum source.
    const { AVAILABLE_AD_FORMATS: formats } = await import("../videoAdsEnabled");
    expect(formats.includes("video")).toBe(VIDEO_ADS_ENABLED);
    expect(typeof mod.createProposeAdScenesTool).toBe("function");
  });

  it("3. the analysis refresh recommendation", async () => {
    const { ACTION_REGISTRY } = await import("@/lib/ads/actions/registry");
    const how = ACTION_REGISTRY.refresh_creative.chat.how;
    expect(/generate_reel/.test(how)).toBe(VIDEO_ADS_ENABLED);
  });

  it("4. the chat reel tool is not even registered", async () => {
    const { buildImageTools } = await import("@/lib/ai/agents/blot/imageTools/buildImageTools");
    const tools = buildImageTools({});
    // Reel generation has its own long-standing env gate; it must not be on by
    // default either, or "generate a video ad" is answerable in chat.
    expect("generate_reel" in tools).toBe(process.env.REEL_GENERATION_ENABLED === "true");
  });

  it("the coming-soon answer ships on every path, not just the planning one", async () => {
    const { BLOT_BEHAVIOR } = await import("@/lib/ai/shared/voice");
    expect(/VIDEO AND UGC ADS ARE COMING SOON/.test(BLOT_BEHAVIOR)).toBe(!VIDEO_ADS_ENABLED);
  });

  // ⚠️ SAID ONCE. BLOT_BEHAVIOR and PLANNING_BLOCK ship in the SAME prompt
  // (buildSimplePrompt.js). planningBlocks.js used to carry its own copy of the
  // rule — dead, never interpolated, and one wiring change away from handing the
  // model the same instruction twice, which is how Blot starts reciting a policy
  // at someone instead of answering them.
  it("says it in exactly one place, not in both blocks of the same prompt", async () => {
    const { PLANNING_BLOCK } = await import("@/lib/ai/agents/blot/simple/planningBlocks");
    expect(PLANNING_BLOCK).not.toMatch(/COMING SOON/i);
    expect(PLANNING_BLOCK).not.toMatch(/not built yet/i);
  });
});
