import { describe, it, expect } from "vitest";
import { isCampaignBuildTurn, HELD_DURING_BUILD } from "../holdStudioToolsDuringBuild";
import { createEditImageMergedTool } from "@/lib/ai/agents/blot/tools/editImage";
import { createMakeAdsMergedTool } from "@/lib/ai/agents/blot/tools/makeAdsMerged";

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

/** Held by action since step 3 (2026-10-31): the tools that held whole were merged. */
describe("the ad-making actions held mid-build", () => {
  const building = { mode: "plan" };

  it("hold edit and compose, and say where the change goes instead", async () => {
    const tool = createEditImageMergedTool(building);
    for (const action of ["edit", "compose"]) {
      const out = JSON.parse(await tool.execute({ action, image_url: "https://x/y.png", instruction: "z" }));
      expect(out.why).toBe(HELD_DURING_BUILD);
    }
    expect(HELD_DURING_BUILD).toMatch(/angle, hook and copy/);
    expect(HELD_DURING_BUILD).toMatch(/Nothing was made/);
  });

  it("hold a chat ad and a reference copy", async () => {
    const tool = createMakeAdsMergedTool(building);
    for (const action of ["chat", "copy_reference"]) {
      const out = JSON.parse(await tool.execute({ action, ads: [{ angle: "a" }] }));
      expect(out.why).toBe(HELD_DURING_BUILD);
    }
  });

  it("never hold the utilities that make no ad", async () => {
    const tool = createEditImageMergedTool(building);
    const out = await tool.execute({ action: "remove_background" }).catch((e) => e);
    expect(JSON.stringify(out)).not.toContain(HELD_DURING_BUILD);
  });
});
