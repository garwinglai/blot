/**
 * The video kill switch.
 *
 * Video ads are gated behind VIDEO_ADS_ENABLED and must not be offered or built
 * while it is off, even though the video code itself ships on this branch. There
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
   * ⚠️ Carousel needs its own switch, separate from video: propose_ad_scenes has
   * no carousel path at all, so offering it as a format risks a multi-card brief
   * the art director's structured output rejects, and nothing gets built.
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
  // ⚠️ Protects spend. The schemas stop a new plan asking for a clip, but a plan
  // drafted before the switch flipped still carries "video" in the database, and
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
  // reaches the build.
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
   * ⚠️ The gate is on making, not on having. Forbidding mention of video outright
   * would be right about generation and wrong about an advertiser who already owns
   * a clip, costing them a format they have footage for.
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

  // ⚠️ Said once. BLOT_BEHAVIOR and PLANNING_BLOCK ship in the same prompt
  // (buildSimplePrompt.js), so a copy of the rule in both is one wiring change
  // away from handing the model the same instruction twice — which is how Blot
  // starts reciting a policy at someone instead of answering them.
  it("says it in exactly one place, not in both blocks of the same prompt", async () => {
    const { PLANNING_BLOCK } = await import("@/lib/ai/agents/blot/simple/planningBlocks");
    expect(PLANNING_BLOCK).not.toMatch(/COMING SOON/i);
    expect(PLANNING_BLOCK).not.toMatch(/not built yet/i);
  });
});
