import { describe, it, expect } from "vitest";
import {
  formatLabel,
  buildCampaignName,
  buildAdSetName,
  adSetNavLabel,
  buildAdName,
  audienceLabel,
  geoLabel,
  ratioLabel,
  formatCampaignMonth,
} from "../naming";

describe("buildCampaignName", () => {
  it("renders Product | Objective | Funnel | YYYY-MM", () => {
    expect(
      buildCampaignName({ productName: "Leo Bed", objective: "OUTCOME_SALES", startDate: "2026-07-15" }),
    ).toBe("Leo Bed | Sales | Prospecting | 2026-07");
  });

  it("uses Retargeting for a warm audience", () => {
    expect(
      buildCampaignName({ productName: "Leo Bed", objective: "TRAFFIC", audienceType: "warm", startDate: "2026-07-15" }),
    ).toBe("Leo Bed | Traffic | Retargeting | 2026-07");
  });

  it("falls back to 'Campaign' with no real product", () => {
    expect(buildCampaignName({ productName: "", objective: "SALES" })).toBe("Campaign");
    expect(buildCampaignName({ productName: "Campaign", objective: "SALES" })).toBe("Campaign");
  });

  it("formatCampaignMonth parses YYYY-MM-DD without a UTC day shift", () => {
    expect(formatCampaignMonth("2026-01-31")).toBe("2026-01");
  });
});

describe("buildAdSetName", () => {
  it("names a broad prospecting set by audience + geo", () => {
    const adSet = { role: "prospecting", targeting_core: { geo_locations: { countries: ["US"] } } };
    expect(buildAdSetName(adSet)).toBe("Broad | US");
  });

  it("names a retargeting set with its window", () => {
    const adSet = { role: "retention", retention_window_days: 30, targeting: { countries: ["US"] } };
    expect(audienceLabel(adSet)).toBe("Retargeting 30d");
    expect(buildAdSetName(adSet)).toBe("Retargeting 30d | US");
  });

  it("names an interest-targeted set", () => {
    const adSet = {
      role: "prospecting",
      targeting_core: { interests: [{ name: "Home Decor" }, { name: "Interior Design" }], geo_locations: { countries: ["US"] } },
    };
    expect(buildAdSetName(adSet)).toBe("Interest: Home Decor, Interior Design | US");
  });

  it("honors a user override", () => {
    expect(buildAdSetName({ name_override: "My Set", role: "prospecting" })).toBe("My Set");
  });

  it("geoLabel falls back to US", () => {
    expect(geoLabel({}, {})).toBe("US");
  });
});

describe("adSetNavLabel", () => {
  it("prefixes the ordinal so two sets sharing an audience are distinguishable", () => {
    const a = { role: "prospecting", targeting_core: { geo_locations: { countries: ["US"] } } };
    expect(adSetNavLabel(a, 0)).toBe("Ad set 1 | Broad | US");
    expect(adSetNavLabel(a, 1)).toBe("Ad set 2 | Broad | US");
  });

  it("keeps a user override after the ordinal", () => {
    expect(adSetNavLabel({ name_override: "My Set", role: "prospecting" }, 2)).toBe("Ad set 3 | My Set");
  });
});

describe("buildAdName", () => {
  it("names an ad by angle + format, omitting ratio for a multi-ratio set", () => {
    const c = {
      ad_index: 0,
      angle: { label: "Cost vs disposables" },
      asset_variants: { "1:1": { asset_id: "a" }, "4:5": { asset_id: "b" }, "9:16": { asset_id: "c" } },
    };
    expect(buildAdName(c)).toBe("Cost vs disposables | Static");
    expect(ratioLabel(c)).toBe(null);
  });

  it("includes a single pinned ratio", () => {
    const c = { ad_index: 1, angle: { label: "Founder story" }, format: "video", asset_variants: { "9:16": { asset_id: "a" } } };
    expect(buildAdName(c)).toBe("Founder story | Video | 9:16");
  });

  it("falls back to 'Ad N' for an empty seeded box", () => {
    expect(buildAdName({ ad_index: 2, angle: null })).toBe("Ad 3");
  });

  it("honors a user override", () => {
    expect(buildAdName({ ad_index: 0, name_override: "Hero ad" })).toBe("Hero ad");
  });
});

describe("formatLabel", () => {
  it("does not call an empty cards array a carousel", () => {
    // Every cohort box carries cards: [] whether or not it is one, and
    // Array.isArray([]) is true — so every single-image ad was named "| Carousel".
    expect(formatLabel({ cards: [], asset_id: "a" })).toBe("Static");
  });

  it("is a carousel once it actually has cards", () => {
    expect(formatLabel({ cards: [{ asset_id: "a" }, { asset_id: "b" }] })).toBe("Carousel");
  });

  it("honors an explicit format", () => {
    expect(formatLabel({ format: "carousel" })).toBe("Carousel");
    expect(formatLabel({ format: "video" })).toBe("Video");
    expect(formatLabel({ is_video: true })).toBe("Video");
  });

  it("falls back to Static", () => {
    expect(formatLabel({})).toBe("Static");
  });
});

/**
 * ⚠️ A VIDEO AD MUST NOT BE NAMED "Static".
 *
 * Seen live on the campaign path: an ad titled "Machine Washable | Static" sitting directly
 * above a Format field reading "Video — set by the asset", next to a playable clip. The
 * cause is that a cohort box carries media_type and angle.recommended_format, never
 * `format`, so formatLabel fell through to its default.
 */
describe("formatLabel on a cohort box", () => {
  it("names a video by its angle's recommended format, before anything is generated", () => {
    expect(formatLabel({ angle: { recommended_format: "video" }, media_type: "image" })).toBe("Video");
  });

  it("names a video by media_type once the asset is bound", () => {
    expect(formatLabel({ media_type: "video" })).toBe("Video");
  });

  it("still names a plain image ad Static", () => {
    expect(formatLabel({ media_type: "image" })).toBe("Static");
    expect(formatLabel({})).toBe("Static");
  });

  it("keeps honouring the explicit format field", () => {
    expect(formatLabel({ format: "video" })).toBe("Video");
    expect(formatLabel({ is_video: true })).toBe("Video");
  });

  it("names a carousel by its recommended format too", () => {
    expect(formatLabel({ angle: { recommended_format: "carousel" } })).toBe("Carousel");
  });

  // The documented reason cards-length is checked at all: every box carries cards: [].
  it("does not call a single-image ad a carousel", () => {
    expect(formatLabel({ media_type: "image", cards: [] })).toBe("Static");
  });

  it("reaches the ad name, which is where it was actually wrong", () => {
    expect(buildAdName({ angle: { label: "Machine Washable", recommended_format: "video" } }))
      .toMatch(/Machine Washable \| Video/);
  });
});
