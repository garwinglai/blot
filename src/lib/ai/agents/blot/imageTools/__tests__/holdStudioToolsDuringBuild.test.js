import { describe, it, expect, vi } from "vitest";
import {
  holdStudioToolsDuringBuild,
  isCampaignBuildTurn,
  STUDIO_AD_TOOLS,
} from "../holdStudioToolsDuringBuild";

function studioTools() {
  const make = (name) => ({
    description: `${name} description`,
    inputSchema: { name },
    execute: vi.fn(async () => `${name} ran`),
  });
  return {
    edit_image: make("edit_image"),
    propose_ad_ideas: make("propose_ad_ideas"),
    generate_ad: make("generate_ad"),
    replicate_ad: make("replicate_ad"),
    compose_images: make("compose_images"),
    remove_background: make("remove_background"),
    upscale_image: make("upscale_image"),
  };
}

describe("isCampaignBuildTurn", () => {
  it("is true while planning or building a new campaign", () => {
    expect(isCampaignBuildTurn({ mode: "plan" })).toBe(true);
    expect(isCampaignBuildTurn({ mode: "build" })).toBe(true);
  });

  it("is false with a live campaign in scope — refreshing its ad is the studio's job", () => {
    expect(isCampaignBuildTurn({ mode: "plan", hasCampaignContext: true })).toBe(false);
    expect(isCampaignBuildTurn({ mode: "analyze", hasCampaignContext: true })).toBe(false);
  });

  it("is false on a plain chat turn, so a standalone image still works", () => {
    expect(isCampaignBuildTurn({ mode: "converse" })).toBe(false);
    expect(isCampaignBuildTurn({})).toBe(false);
  });
});

describe("holdStudioToolsDuringBuild", () => {
  it("holds the tools that make an ad, mid-build", async () => {
    const tools = holdStudioToolsDuringBuild(studioTools(), { mode: "plan" });
    for (const name of STUDIO_AD_TOOLS) {
      const result = JSON.parse(await tools[name].execute({}));
      expect(result.error).toContain("build_campaign");
      expect(result.fix).toContain("angle, hook and copy");
      expect(result.fix).toContain("reference");
    }
  });

  it("tells the model not to claim work it did not do", async () => {
    const tools = holdStudioToolsDuringBuild(studioTools(), { mode: "plan" });
    const result = JSON.parse(await tools.edit_image.execute({}));
    expect(result.do_not).toMatch(/Nothing was made/);
  });

  it("keeps each held tool's description and schema so the model still sees a real tool", () => {
    const before = studioTools();
    const after = holdStudioToolsDuringBuild(before, { mode: "plan" });
    expect(after.edit_image.description).toBe(before.edit_image.description);
    expect(after.edit_image.inputSchema).toBe(before.edit_image.inputSchema);
  });

  it("never runs the real tool while held", async () => {
    const before = studioTools();
    const after = holdStudioToolsDuringBuild(before, { mode: "plan" });
    await after.generate_ad.execute({});
    expect(before.generate_ad.execute).not.toHaveBeenCalled();
  });

  it("leaves the utilities alone — they cannot make a campaign creative", async () => {
    const tools = holdStudioToolsDuringBuild(studioTools(), { mode: "plan" });
    expect(await tools.remove_background.execute({})).toBe("remove_background ran");
    expect(await tools.upscale_image.execute({})).toBe("upscale_image ran");
  });

  it("hands every tool back untouched when no campaign is being built", async () => {
    const tools = holdStudioToolsDuringBuild(studioTools(), { mode: "converse" });
    expect(await tools.edit_image.execute({})).toBe("edit_image ran");
  });

  it("leaves the studio available for a live campaign's refresh", async () => {
    const tools = holdStudioToolsDuringBuild(studioTools(), { mode: "plan", hasCampaignContext: true });
    expect(await tools.generate_ad.execute({})).toBe("generate_ad ran");
  });

  it("leaves ad ideas open when a draft is in scope: a pick builds into the draft's own ad", async () => {
    const before = studioTools();
    const after = holdStudioToolsDuringBuild(before, { mode: "build", plan: {}, planId: "plan1" });
    expect(await after.propose_ad_ideas.execute({})).toBe("propose_ad_ideas ran");
    expect(JSON.parse(await after.generate_ad.execute({})).error).toContain("build_campaign");
  });
});
