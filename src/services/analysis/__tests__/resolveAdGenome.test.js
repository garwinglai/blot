import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/metaAds/loadLaunchedAds", () => ({ loadLaunchedAds: vi.fn() }));

import { resolveAdGenome } from "../resolveAdGenome";
import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";

describe("resolveAdGenome", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns empty map for no ids / missing args", async () => {
    expect((await resolveAdGenome(null, "u", ["a"])).size).toBe(0);
    expect((await resolveAdGenome({}, "u", [])).size).toBe(0);
    expect(loadLaunchedAds).not.toHaveBeenCalled();
  });

  // The old join read hook, headline and button off a copy field the launch never filled,
  // so a genome carried the angle and nothing else. They come from the creative now.
  it("reads the words from the creative and the tags from the launch stamp", async () => {
    loadLaunchedAds.mockResolvedValue([
      {
        meta_ad_id: "m1",
        strategy: { creative_tags: { picture: "contrast" } },
        creative: { angle_id: "urgency", hook: "Only 3 left", headline: "Grab it", cta: "SHOP_NOW", media_type: "image" },
      },
    ]);
    const map = await resolveAdGenome({}, "u", ["m1", "m1"]);
    expect(loadLaunchedAds).toHaveBeenCalledWith({}, "u", { metaAdIds: ["m1"] });
    expect(map.get("m1")).toEqual({
      angle: "urgency",
      persona: null,
      hook: "Only 3 left",
      headline: "Grab it",
      cta: "SHOP_NOW",
      format: "image",
      tags: { picture: "contrast" },
    });
  });

  it("still returns the ad when its draft is gone, just without words", async () => {
    loadLaunchedAds.mockResolvedValue([{ meta_ad_id: "m2", strategy: null, creative: null }]);
    const map = await resolveAdGenome({}, "u", ["m2"]);
    expect(map.get("m2")).toMatchObject({ angle: null, hook: null, tags: null });
  });

  it("returns empty map when Blot made none of the ads (imported campaign)", async () => {
    loadLaunchedAds.mockResolvedValue([]);
    expect((await resolveAdGenome({}, "u", ["x", "y"])).size).toBe(0);
  });
});
