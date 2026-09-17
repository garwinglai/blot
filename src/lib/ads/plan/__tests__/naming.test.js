import { describe, it, expect } from "vitest";
import {
  formatLabel,
  buildCampaignName,
  buildAdSetName,
  adSetNavLabel,
  buildAdName,
  audienceLabel,
  geoLabel,
  formatNameDate,
  ANGLE_LABELS,
} from "../naming";
import { ANGLE_STRATEGIES, RETIRED_ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";

describe("buildCampaignName", () => {
  it("renders Objective | Product [by Blot]", () => {
    expect(buildCampaignName({ productName: "Leo Bed", objective: "OUTCOME_SALES" }))
      .toBe("Sales | Leo Bed [by Blot]");
    expect(buildCampaignName({ productName: "Leo Bed", objective: "TRAFFIC" }))
      .toBe("Traffic | Leo Bed [by Blot]");
  });

  it("leaves out what it does not know rather than guessing", () => {
    expect(buildCampaignName({ productName: "", objective: "LEADS" })).toBe("Leads [by Blot]");
    expect(buildCampaignName({ productName: "Campaign", objective: "LEADS" })).toBe("Leads [by Blot]");
    expect(buildCampaignName({ productName: "Leo Bed", objective: null })).toBe("Leo Bed [by Blot]");
    expect(buildCampaignName({})).toBe("New campaign [by Blot]");
  });
});

describe("buildAdSetName", () => {
  const US = { countries: ["US"] };

  it("renders Event | Audience | Location", () => {
    const adSet = { optimization_event: "PURCHASE", targeting: { advantage_audience: true, ...US } };
    expect(buildAdSetName(adSet, { planData: { objective: "SALES" } })).toBe("Purchase | Adv+ | US");
  });

  it("reads Advantage+ in the shape the deterministic builders store it", () => {
    const adSet = { role: "prospecting", targeting: { geo_locations: US, targeting_automation: { advantage_audience: 1 } } };
    expect(audienceLabel(adSet)).toBe("Adv+");
  });

  it("names a retargeting set as retargeting, even with Advantage+ on", () => {
    const adSet = { role: "retention", retention_window_days: 30, targeting: { advantage_audience: true, ...US } };
    expect(audienceLabel(adSet)).toBe("Retargeting 30d");
  });

  it("names interests when they bind delivery", () => {
    const adSet = {
      role: "prospecting",
      targeting_core: { interests: [{ name: "Home Decor" }, { name: "Interior Design" }], geo_locations: US },
    };
    expect(buildAdSetName(adSet)).toBe("Interest: Home Decor, Interior Design | US");
  });

  it("names a local radius and states in short form", () => {
    const local = {
      conversion_location: "INSTANT_FORM",
      targeting: { advantage_audience: true, custom_locations: [{ radius: 20, distance_unit: "mile" }] },
    };
    expect(buildAdSetName(local, { planData: { objective: "LEADS" } }))
      .toBe("Lead | Adv+ | 20mi");
    expect(geoLabel({ targeting: { regions: ["CA", "NY"] } })).toBe("CA, NY");
  });

  it("names the event push will send, not a stale one", () => {
    // A Leads plan carrying a leftover PURCHASE optimizes on LEAD at push.
    const stale = { optimization_event: "PURCHASE", conversion_location: "WEBSITE", targeting: US };
    expect(buildAdSetName(stale, { planData: { objective: "LEADS" } })).toBe("Lead | Broad | US");
    const signup = { optimization_event: "COMPLETE_REGISTRATION", conversion_location: "WEBSITE", targeting: US };
    expect(buildAdSetName(signup, { planData: { objective: "LEADS" } })).toBe("Signup | Broad | US");
    const traffic = { optimization_event: "LANDING_PAGE_VIEWS", targeting: US };
    expect(buildAdSetName(traffic, { planData: { objective: "OUTCOME_TRAFFIC" } })).toBe("Landing page views | Broad | US");
    expect(buildAdSetName({ targeting: US }, { planData: { objective: "TRAFFIC" } })).toBe("Link click | Broad | US");
  });

  it("names the owner's own pixel event, without its pipes", () => {
    const adSet = { optimization_custom_event: "Lead | Try Free", conversion_location: "WEBSITE", targeting: US };
    expect(buildAdSetName(adSet, { planData: { objective: "LEADS" } })).toBe("Lead - Try Free | Broad | US");
  });

  it("leaves the event out until the plan has an objective", () => {
    expect(buildAdSetName({ targeting: US }, { planData: {} })).toBe("Broad | US");
  });

  it("honors a user override", () => {
    expect(buildAdSetName({ name_override: "My Set", role: "prospecting" })).toBe("My Set");
  });

  it("geoLabel falls back to US", () => {
    expect(geoLabel({}, {})).toBe("US");
  });
});

describe("adSetNavLabel", () => {
  it("prefixes the ordinal so two sets sharing a name are distinguishable", () => {
    const a = { role: "prospecting", targeting_core: { geo_locations: { countries: ["US"] } } };
    expect(adSetNavLabel(a, 0)).toBe("Ad set 1 | Broad | US");
    expect(adSetNavLabel(a, 1)).toBe("Ad set 2 | Broad | US");
  });

  it("keeps a user override after the ordinal", () => {
    expect(adSetNavLabel({ name_override: "My Set", role: "prospecting" }, 2)).toBe("Ad set 3 | My Set");
  });
});

describe("buildAdName", () => {
  // Noon UTC is the same calendar day in every zone the suite could run in.
  const SEPT_16 = new Date("2026-09-16T12:00:00Z");

  it("renders Angle | Format | Launch date", () => {
    const c = { ad_index: 0, angle: { label: "Bleeding budget", angle_strategy: "pain" }, media_type: "image" };
    expect(buildAdName(c, { date: SEPT_16 })).toBe("Pain | Image | 09-16-2026");
    const video = { ad_index: 1, angle: { label: "Founder story", angle_strategy: "identity" }, format: "video" };
    expect(buildAdName(video, { date: SEPT_16 })).toBe("Identity | Video | 09-16-2026");
  });

  it("has a label for every motivation an angle can carry", () => {
    for (const id of [...ANGLE_STRATEGIES, ...RETIRED_ANGLE_STRATEGIES]) expect(ANGLE_LABELS[id]).toBeTruthy();
  });

  it("falls back to the angle's own words when it has no motivation", () => {
    const c = { ad_index: 0, angle: { label: "problem-led" } };
    expect(buildAdName(c, { date: SEPT_16 })).toBe("Problem led | Image | 09-16-2026");
  });

  it("keeps the date a launched plan went live with", () => {
    const c = { ad_index: 0, angle: { angle_strategy: "cost_value" } };
    const planData = { game_plan: { launch_date: "2026-08-20T12:00:00Z" } };
    expect(buildAdName(c, { planData, date: SEPT_16 })).toBe("Value | Image | 08-20-2026");
  });

  it("dates the launch on the owner's calendar, not the server's", () => {
    // 7pm in Los Angeles on the 16th is already the 17th in UTC.
    const evening = new Date("2026-09-17T02:00:00Z");
    expect(formatNameDate(evening, "America/Los_Angeles")).toBe("09-16-2026");
    expect(formatNameDate(evening, "UTC")).toBe("09-17-2026");
  });

  it("never fails a launch over a zone it does not recognize", () => {
    expect(formatNameDate(SEPT_16, "Not/AZone")).toMatch(/^\d{2}-\d{2}-\d{4}$/);
  });

  it("falls back to 'Ad N' for an empty seeded box", () => {
    expect(buildAdName({ ad_index: 2, angle: null })).toBe("Ad 3");
  });

  it("honors a user override", () => {
    expect(buildAdName({ ad_index: 0, name_override: "Hero ad", angle: { angle_strategy: "pain" } })).toBe("Hero ad");
  });
});

describe("formatLabel", () => {
  it("does not call an empty cards array a carousel", () => {
    // Every cohort box carries cards: [] whether or not it is one, and
    // Array.isArray([]) is true — so every single-image ad was named "| Carousel".
    expect(formatLabel({ cards: [], asset_id: "a" })).toBe("Image");
  });

  it("is a carousel once it actually has cards", () => {
    expect(formatLabel({ cards: [{ asset_id: "a" }, { asset_id: "b" }] })).toBe("Carousel");
  });

  it("honors an explicit format", () => {
    expect(formatLabel({ format: "carousel" })).toBe("Carousel");
    expect(formatLabel({ format: "video" })).toBe("Video");
    expect(formatLabel({ is_video: true })).toBe("Video");
  });

  it("falls back to Image", () => {
    expect(formatLabel({})).toBe("Image");
  });
});

/**
 * ⚠️ A video ad must not be named "Image". A cohort box carries media_type and
 * angle.recommended_format, never `format`, so formatLabel must check those or
 * it falls through to its default.
 */
describe("formatLabel on a cohort box", () => {
  it("names a video by its angle's recommended format, before anything is generated", () => {
    expect(formatLabel({ angle: { recommended_format: "video" }, media_type: "image" })).toBe("Video");
  });

  it("names a video by media_type once the asset is bound", () => {
    expect(formatLabel({ media_type: "video" })).toBe("Video");
  });

  it("still names a plain image ad Image", () => {
    expect(formatLabel({ media_type: "image" })).toBe("Image");
    expect(formatLabel({})).toBe("Image");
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
    expect(formatLabel({ media_type: "image", cards: [] })).toBe("Image");
  });

  it("reaches the ad name, which is where it was actually wrong", () => {
    expect(buildAdName({ angle: { label: "Machine Washable", recommended_format: "video" } }))
      .toMatch(/Machine Washable \| Video \| /);
  });
});
