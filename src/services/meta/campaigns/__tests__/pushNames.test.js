import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * The names a launch sends to Meta, which is where the owner reads them in Ads Manager.
 * Every Meta write is mocked; the names are read off what each write was given.
 */
const createCampaign = vi.fn(async () => ({ id: "c1" }));
const createAdSet = vi.fn(async () => ({ id: "as1" }));
const createCreative = vi.fn(async () => ({ id: "cr1" }));
const createAd = vi.fn(async () => ({ id: "ad1" }));

vi.mock("../write", () => ({ createCampaign: (...a) => createCampaign(...a), archiveCampaign: vi.fn() }));
vi.mock("@/services/meta/adsets/write", () => ({ createAdSet: (...a) => createAdSet(...a) }));
vi.mock("@/services/meta/ads/write", () => ({
  createAd: (...a) => createAd(...a),
  createCreative: (...a) => createCreative(...a),
  buildLinkAdSpec: () => ({}),
  buildCarouselAdSpec: () => ({}),
  buildVideoAdSpec: () => ({}),
  uploadAdImage: vi.fn(),
  uploadAdVideo: vi.fn(),
  fetchVideoThumbnail: vi.fn(),
  fetchImageBytes: vi.fn(),
}));
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: vi.fn() }));
vi.mock("@/services/meta/customAudiences", () => ({ getOrCreateWebsiteAudience: vi.fn() }));
vi.mock("@/services/meta/geo/resolveRegionKeys", () => ({ resolveUsStateRegionKeys: vi.fn() }));
vi.mock("@/services/meta/geo/resolveCityKeys", () => ({ resolveCityKeys: vi.fn() }));

const { pushPlanToMeta } = await import("../push");

const planData = {
  objective: "SALES",
  campaign_name: "Sales | Leo Bed [by Blot]",
  daily_budget_cents: 30000,
  campaigns: [{
    purpose: "combined",
    budget_level: "campaign",
    budget_cents: 30000,
    ad_sets: [{
      // A name stored at plan build, before the owner changed the region to a radius.
      name: "Prospecting — US",
      optimization_event: "PURCHASE",
      targeting: { advantage_audience: true, custom_locations: [{ radius: 20, distance_unit: "mile", latitude: 1, longitude: 1 }] },
    }],
  }],
};

const experiments = [{ id: "e1", angle_id: "bleeding_budget", headlines: ["Stop the bleed"], primary_text: ["Body"] }];
const ad = (id, metadata) => ({
  id, experiment_id: "e1", image_url: "https://img", status: "generated",
  metadata: { media_type: "image", landing_url: "https://leobed.com", ad_set_id_local: "local_ad_set_0", ...metadata },
});

async function push(generatedAds) {
  await pushPlanToMeta({
    accessToken: "t", adAccountId: "act_1", planData, campaignName: planData.campaign_name,
    experiments, generatedAds, pixelId: "px1", pageId: "pg1", instagramUserId: "ig1",
    timeZone: "America/Los_Angeles",
  });
}

describe("pushPlanToMeta names", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 7pm in Los Angeles on Sep 16, already Sep 17 on the server's UTC clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-17T02:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("sends the campaign name as planned", async () => {
    await push([ad("g1", { angle_key: "pain", angle_key_source: "angle_strategy" })]);
    expect(createCampaign.mock.calls[0][2].name).toBe("Sales | Leo Bed [by Blot]");
  });

  it("names the ad set from what it is at launch, not the name stored at plan build", async () => {
    await push([ad("g1", { angle_key: "pain", angle_key_source: "angle_strategy" })]);
    expect(createAdSet.mock.calls[0][2].name).toBe("Purchase | Adv+ | 20mi");
  });

  it("names the ad and its creative by motivation, format and the owner's launch date", async () => {
    await push([ad("g1", { angle_key: "pain", angle_key_source: "angle_strategy", angle_label: "Bleeding budget" })]);
    expect(createAd.mock.calls[0][2].name).toBe("Pain | Image | 09-16-2026");
    expect(createCreative.mock.calls[0][2].name).toBe("Pain | Image | 09-16-2026");
  });

  it("falls back to the angle's words for an ad stamped before motivations", async () => {
    await push([ad("g1", { angle_key: "bleeding_budget", angle_key_source: "label_slug_unstable" })]);
    expect(createAd.mock.calls[0][2].name).toBe("Bleeding budget | Image | 09-16-2026");
  });

  it("sends the owner's rename from the builder", async () => {
    await push([ad("g1", { angle_key: "pain", angle_key_source: "angle_strategy", name_override: "Hero ad" })]);
    expect(createAd.mock.calls[0][2].name).toBe("Hero ad");
  });
});
