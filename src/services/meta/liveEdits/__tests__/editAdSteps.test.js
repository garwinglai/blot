import { describe, it, expect, vi } from "vitest";

/**
 * The live ad edit reports each Meta call as it starts, so the Setup tab's checklist
 * ticks with the real work (LIVE_AD_EDIT_STEPS) instead of a spinner or a timer.
 */

const spec = { page_id: "pg", link_data: { name: "Old headline", message: "Body", link: "https://blot.dev" } };
const calls = [];
vi.mock("@/services/meta/ads/write", () => ({
  getAdCreative: vi.fn(async () => {
    calls.push("getAdCreative");
    return calls.filter((c) => c === "getAdCreative").length > 1
      ? { id: "cr-new", object_story_spec: { ...spec, link_data: { ...spec.link_data, name: "New headline" } } }
      : { id: "cr-old", account_id: "123", object_story_spec: spec };
  }),
  createCreative: vi.fn(async () => { calls.push("createCreative"); return { id: "cr-new" }; }),
  updateAd: vi.fn(async () => { calls.push("updateAd"); }),
}));

const { executeEditAd } = await import("../editAd");
const { LIVE_AD_EDIT_STEPS, applyLiveEditStep } = await import("@/lib/ads/meta/liveAdEditSteps");

describe("executeEditAd steps", () => {
  it("reports read, build, attach and confirm, each just before its Meta call", async () => {
    const order = [];
    const onStage = (key) => order.push([key, calls.length]);
    const res = await executeEditAd({
      accessToken: "t", adAccountId: "act_1", entity_id: "ad1",
      actionParams: { edit: "copy", field: "headline", value: "New headline" }, onStage,
    });
    expect(order.map(([k]) => k)).toEqual(["read", "build", "attach", "confirm"]);
    // Each step is reported before the call it names, so a slow call shows as that step.
    expect(order.map(([, n]) => calls[n])).toEqual(["getAdCreative", "createCreative", "updateAd", "getAdCreative"]);
    // The confirming read rides back for the version record, so Blot asks Meta four times, not five.
    expect(res.after_creative.id).toBe("cr-new");
    expect(res.creative_id).toBe("cr-new");
  });
});

describe("applyLiveEditStep", () => {
  it("marks every earlier step done, so a step that reported nothing never leaves a gap", () => {
    const stages = applyLiveEditStep({ read: { state: "active" } }, { key: "attach", state: "active" });
    expect(stages).toEqual({ read: { state: "done" }, build: { state: "done" }, attach: { state: "active" } });
  });
  it("ignores a step it does not know", () => {
    expect(applyLiveEditStep({}, { key: "nope", state: "active" })).toEqual({});
  });
  it("ends on saving to Blot, after the four Meta steps", () => {
    expect(LIVE_AD_EDIT_STEPS.map((s) => s.key)).toEqual(["read", "build", "attach", "confirm", "record"]);
  });
});
