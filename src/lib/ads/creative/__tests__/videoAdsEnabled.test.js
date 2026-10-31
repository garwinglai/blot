/**
 * Video is coming soon, and the code that made it is gone (owner call 2026-10-05).
 *
 * Every way a video could enter a campaign is checked here, so none quietly comes back:
 *   1. the angle's `recommended_format`      (proposeCreativePlan schema)
 *   2. the format list every picture is built from
 *   3. the analysis refresh recommendation   (actions/registry)
 *   4. the chat tools                        (buildImageTools)
 */

import { describe, it, expect } from "vitest";
import {
  CAROUSEL_ADS_ENABLED,
  AVAILABLE_AD_FORMATS,
  FORMAT_IS_A_CHOICE,
  VIDEO_COMING_SOON_REPLY,
  resolveBuildableFormat,
} from "../videoAdsEnabled";

describe("the format menu", () => {
  it("always keeps image — there is always an ad to make", () => {
    expect(AVAILABLE_AD_FORMATS).toContain("image");
  });

  it("never lists video: Blot makes none yet", () => {
    expect(AVAILABLE_AD_FORMATS).not.toContain("video");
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
  // A plan drafted earlier can still carry "video" in the database.
  it("degrades a stored video format to image", () => {
    expect(resolveBuildableFormat("video")).toBe("image");
  });

  it("is case- and whitespace-insensitive, because stored data is messy", () => {
    expect(resolveBuildableFormat("  VIDEO ")).toBe("image");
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
    expect(out.success).toBe(false);
  });

  // The scene tool this used to read through is gone — nothing in chat drafts a
  // picture now — so the format list is asserted directly.
  it("2. the format list every picture is built from", async () => {
    const { AVAILABLE_AD_FORMATS: formats } = await import("../videoAdsEnabled");
    expect(formats.includes("video")).toBe(false);
  });

  it("3. the analysis refresh recommendation", async () => {
    const { ACTION_REGISTRY } = await import("@/lib/ads/actions/registry");
    const how = ACTION_REGISTRY.refresh_creative.chat.how;
    expect(how).not.toMatch(/generate_reel|IMAGE OR VIDEO/);
  });

  it("4. no chat tool makes a video, whatever the env says", async () => {
    process.env.REEL_GENERATION_ENABLED = "true";
    const { buildImageTools } = await import("@/lib/ai/agents/blot/imageTools/buildImageTools");
    const names = Object.keys(buildImageTools({}));
    delete process.env.REEL_GENERATION_ENABLED;
    expect(names.some((n) => /reel|video/.test(n))).toBe(false);
  });

  it("the coming-soon answer ships on every path, not just the planning one", async () => {
    const { BLOT_PROMPT } = await import("@/lib/ai/agents/blot/blotPrompt");
    expect(BLOT_PROMPT).toMatch(/cannot make video or UGC ads yet: that is coming soon/);
  });

  // Said once: BLOT_PROMPT and the campaign block ship in the same prompt.
  it("says it in exactly one place, not in both blocks of the same prompt", async () => {
    const { CAMPAIGN_BLOCK } = await import("@/lib/ads/campaignFlow/prompt/campaignBlock");
    expect(CAMPAIGN_BLOCK).not.toMatch(/COMING SOON/i);
    expect(CAMPAIGN_BLOCK).not.toMatch(/not built yet/i);
  });
});
