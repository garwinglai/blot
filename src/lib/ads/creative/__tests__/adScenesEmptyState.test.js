import { describe, it, expect } from "vitest";
import { renderAdScenesBlock } from "../approvedScenes";

// On a campaign-building turn with no shots drafted yet, the block must say so
// instead of staying silent, or Blot describes a picture in prose without ever
// calling propose_ad_scenes, then drafts a different one when it finally does.
describe("renderAdScenesBlock — nothing drafted yet", () => {
  it("states the empty beat on a campaign-building turn", () => {
    const block = renderAdScenesBlock([], { building: true });
    expect(block).toMatch(/NONE DRAFTED YET/);
    expect(block).toMatch(/No shot exists/i);
    expect(block).toMatch(/propose_ad_scenes/);
  });

  it("separates the angle from the shot, which is the confusion behind the invention", () => {
    const block = renderAdScenesBlock([], { building: true });
    expect(block).toMatch(/what the ad ARGUES/i);
    expect(block).toMatch(/what it LOOKS LIKE/i);
  });

  it("says what a description written first actually costs", () => {
    const block = renderAdScenesBlock([], { building: true });
    expect(block).toMatch(/is not what gets generated/i);
    expect(block).toMatch(/asked a second time/i);
  });

  it("stays silent off the building path — an analyze turn has no picture beat", () => {
    expect(renderAdScenesBlock([], { building: false })).toBe("");
    expect(renderAdScenesBlock([])).toBe("");
    expect(renderAdScenesBlock(null)).toBe("");
  });

  it("hands over the real state once a shot exists, on either path", () => {
    const scenes = [{ ad_index: 0, scene: "a shot", angle_label: "Automation" }];
    for (const building of [true, false]) {
      const block = renderAdScenesBlock(scenes, { building });
      expect(block).toMatch(/ALREADY BEEN DRAFTED|ALREADY DRAFTED/i);
      expect(block).not.toMatch(/NONE DRAFTED YET/);
    }
  });
});
