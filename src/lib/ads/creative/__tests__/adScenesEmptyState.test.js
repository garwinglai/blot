import { describe, it, expect } from "vitest";
import { renderAdScenesBlock } from "../approvedScenes";

/**
 * ⚠️ THE BLOCK WAS SILENT ON THE TURN THAT MATTERED. With nothing drafted it
 * returned "", so on the one turn where Blot had no shots and was about to invent
 * three, the prompt said nothing about the state of the beat.
 *
 * Live 2026-08-18: three pictures were described in prose, the owner said "Great,
 * build it", and propose_ad_scenes ran for the first time 19 seconds later. The
 * refund ad came back as a different picture, so the owner was asked to approve a
 * second time — the redundancy they reported.
 */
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
    expect(block).toMatch(/is not what gets drawn/i);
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
