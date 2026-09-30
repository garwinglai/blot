import { describe, it, expect } from "vitest";
import { resolveAdGenome } from "../resolveAdGenome";

// Minimal Supabase query-builder stub: resolves to { data } for whichever table.
function fakeAdmin({ generated_ads = [], creative_experiments = [] }) {
  const tables = { generated_ads, creative_experiments };
  return {
    from(table) {
      const b = {
        _rows: tables[table] || [],
        select() { return b; },
        eq() { return b; },
        in() { return Promise.resolve({ data: b._rows }); },
      };
      return b;
    },
  };
}

describe("resolveAdGenome", () => {
  it("returns empty map for no ids / missing args", async () => {
    expect((await resolveAdGenome(null, "u", ["a"])).size).toBe(0);
    expect((await resolveAdGenome(fakeAdmin({}), "u", [])).size).toBe(0);
  });

  it("joins meta_ad_id → generated_ads → creative_experiments for the genome", async () => {
    const admin = fakeAdmin({
      generated_ads: [
        { meta_ad_id: "m1", experiment_id: "e1", format: "Image", copy_data: { hookText: "Only 3 left", headline: "Grab it", ctaText: "Shop" } },
        { meta_ad_id: "m3", experiment_id: null, format: "Image", copy_data: {}, metadata: { creative_tags: { picture: "contrast" } } },
      ],
      creative_experiments: [{ id: "e1", angle_id: "urgency", persona_inferred: "deal-seeker" }],
    });
    const map = await resolveAdGenome(admin, "u", ["m1", "m3"]);
    expect(map.get("m3").tags).toEqual({ picture: "contrast" });
    expect(map.get("m1")).toEqual({
      angle: "urgency",
      persona: "deal-seeker",
      hook: "Only 3 left",
      headline: "Grab it",
      cta: "Shop",
      format: "Image",
      tags: null,
    });
  });

  it("resolves genome even when the ad has no experiment link (imported-into-Blot edge)", async () => {
    const admin = fakeAdmin({
      generated_ads: [{ meta_ad_id: "m2", experiment_id: null, format: "Video", copy_data: { hookText: "20% off" } }],
    });
    const map = await resolveAdGenome(admin, "u", ["m2"]);
    expect(map.get("m2").angle).toBeNull();
    expect(map.get("m2").hook).toBe("20% off");
    expect(map.get("m2").format).toBe("Video");
  });

  it("returns empty map when no generated_ads match (imported campaign)", async () => {
    const map = await resolveAdGenome(fakeAdmin({ generated_ads: [] }), "u", ["x", "y"]);
    expect(map.size).toBe(0);
  });
});
