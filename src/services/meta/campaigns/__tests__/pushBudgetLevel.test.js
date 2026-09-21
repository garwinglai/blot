import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * What a launch sends Meta about money, under each of Meta's two budget models.
 *
 * ⚠️ THE BID STRATEGY IS THE ONE THAT USED TO GO MISSING. Under ABO the ad sets
 * went out with no bid strategy at all, so a cost cap set in campaign settings
 * never reached Meta and every ad set launched on highest volume — the campaign
 * spent its budget at whatever the auction charged. Every Meta write is mocked;
 * the money is read off what each write was given.
 */
const createCampaign = vi.fn(async () => ({ id: "c1" }));
const createAdSet = vi.fn(async () => ({ id: "as1" }));

vi.mock("../write", () => ({ createCampaign: (...a) => createCampaign(...a), archiveCampaign: vi.fn() }));
vi.mock("@/services/meta/adsets/write", () => ({ createAdSet: (...a) => createAdSet(...a) }));
vi.mock("@/services/meta/ads/write", () => ({
  createAd: vi.fn(async () => ({ id: "ad1" })),
  createCreative: vi.fn(async () => ({ id: "cr1" })),
  buildLinkAdSpec: () => ({}), buildCarouselAdSpec: () => ({}), buildVideoAdSpec: () => ({}),
  uploadAdImage: vi.fn(), uploadAdVideo: vi.fn(), fetchVideoThumbnail: vi.fn(), fetchImageBytes: vi.fn(),
}));
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: vi.fn() }));
vi.mock("@/services/meta/customAudiences", () => ({ getOrCreateWebsiteAudience: vi.fn() }));
vi.mock("@/services/meta/geo/resolveRegionKeys", () => ({ resolveUsStateRegionKeys: vi.fn() }));
vi.mock("@/services/meta/geo/resolveCityKeys", () => ({ resolveCityKeys: vi.fn() }));

const { pushPlanToMeta } = await import("../push");

const adSet = (extra = {}) => ({
  optimization_event: "PURCHASE",
  targeting: { advantage_audience: true, countries: ["US"] },
  ...extra,
});

const plan = ({ campaign = {}, adSets = [adSet()], ...rest } = {}) => ({
  objective: "SALES",
  campaign_name: "Sales | Leo Bed [by Blot]",
  daily_budget_cents: 5000,
  campaigns: [{ purpose: "combined", budget_cents: 5000, ad_sets: adSets, ...campaign }],
  ...rest,
});

const experiments = [{ id: "e1", angle_id: "pain", headlines: ["H"], primary_text: ["B"] }];
const ads = [{
  id: "g1", experiment_id: "e1", image_url: "https://img", status: "generated",
  metadata: { media_type: "image", landing_url: "https://leobed.com", ad_set_id_local: "local_ad_set_0", angle_key: "pain" },
}];

const push = (planData) => pushPlanToMeta({
  accessToken: "t", adAccountId: "act_1", planData, campaignName: planData.campaign_name,
  experiments, generatedAds: ads, pixelId: "px1", pageId: "pg1", instagramUserId: "ig1",
  timeZone: "America/Los_Angeles",
});

describe("pushPlanToMeta — ad set budgets (ABO)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends each ad set its own daily budget and the campaign's bid strategy", async () => {
    await push(plan({
      campaign: { budget_level: "adset", bid_strategy: "COST_CAP", bid_amount_cents: 2500 },
      adSets: [adSet({ budget_cents: 3000 }), adSet({ budget_cents: 2000 })],
    }));

    const [first, second] = createAdSet.mock.calls.map((c) => c[2]);
    expect(first.dailyBudget).toBe(3000);
    expect(second.dailyBudget).toBe(2000);
    // The cap the owner set actually reaches Meta, on the object that takes it.
    expect(first.bidStrategy).toBe("COST_CAP");
    expect(first.bidAmount).toBe(2500);
    // And never on the campaign, which has no budget to bid with.
    expect(createCampaign.mock.calls[0][2].dailyBudget).toBeUndefined();
    expect(createCampaign.mock.calls[0][2].bidStrategy).toBeUndefined();
  });

  it("answers Meta's budget sharing question from the plan", async () => {
    await push(plan({ campaign: { budget_level: "adset", adset_budget_sharing: true }, adSets: [adSet({ budget_cents: 5000 })] }));
    expect(createCampaign.mock.calls[0][2].adsetBudgetSharing).toBe(true);

    vi.clearAllMocks();
    await push(plan({ campaign: { budget_level: "adset" }, adSets: [adSet({ budget_cents: 5000 })] }));
    expect(createCampaign.mock.calls[0][2].adsetBudgetSharing).toBe(false);
  });

  it("uses the ad set's own amount on a lifetime campaign, not its split", async () => {
    await push(plan({
      budget_period: "lifetime",
      budget_cents: 70000,
      schedule: { duration_days: 14, end_date: "2026-10-01" },
      campaign: { budget_level: "adset" },
      adSets: [adSet({ budget_cents: 40000, budget_split_pct: 50 })],
    }));
    expect(createAdSet.mock.calls[0][2].lifetimeBudget).toBe(40000);
  });

  // ⚠️ THE OLD FALLBACK GAVE EVERY SPLIT-LESS AD SET 100% OF THE PLAN BUDGET, so
  // a two-set plan launched at double the approved spend. Legacy plans that
  // carry a split still get it; the rest divide.
  it("splits the plan budget evenly when an ad set carries neither amount nor split", async () => {
    await push(plan({
      campaign: { budget_level: "adset" },
      adSets: [adSet(), adSet()],
    }));
    const budgets = createAdSet.mock.calls.map((c) => c[2].dailyBudget);
    expect(budgets).toEqual([2500, 2500]);
  });

  it("refuses to launch an ad set with nothing to spend", async () => {
    await expect(push(plan({
      daily_budget_cents: 0,
      campaign: { budget_level: "adset", budget_cents: 0 },
      adSets: [adSet()],
    }))).rejects.toThrow(/Daily budget is \$0/);
  });
});

describe("pushPlanToMeta — campaign budget (CBO)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the money and the bid on the campaign, and sends the ad set's spend limits", async () => {
    await push(plan({
      campaign: { budget_level: "campaign", bid_strategy: "COST_CAP", bid_amount_cents: 2500 },
      adSets: [adSet({ daily_min_spend_target_cents: 1000, daily_spend_cap_cents: 4000 })],
    }));

    const campaign = createCampaign.mock.calls[0][2];
    expect(campaign.dailyBudget).toBe(5000);
    expect(campaign.bidStrategy).toBe("COST_CAP");
    expect(campaign.bidAmount).toBe(2500);

    const set = createAdSet.mock.calls[0][2];
    expect(set.dailyBudget).toBeUndefined();
    expect(set.bidStrategy).toBeNull(); // explicit null: the campaign owns it
    expect(set.dailyMinSpendTarget).toBe(1000);
    expect(set.dailySpendCap).toBe(4000);
  });
});

describe("pushPlanToMeta — what Advantage+ audience actually takes", () => {
  beforeEach(() => vi.clearAllMocks());

  const targeted = (t) => plan({
    campaign: { budget_level: "campaign" },
    adSets: [{ optimization_event: "PURCHASE", targeting: { countries: ["US"], ...t } }],
  });

  // ⚠️ THE SETTINGS PAGE OFFERS NO MAXIMUM UNDER ADVANTAGE+, so pushing one
  // would launch a narrowing nobody could see. Meta treats it as a suggestion
  // anyway; the minimum is the only age control it promises to respect.
  it("sends the minimum only, dropping a stale maximum and gender", async () => {
    await push(targeted({ advantage_audience: true, age_min: 21, age_max: 40, genders: [2] }));
    const t = createAdSet.mock.calls[0][2].targeting;
    expect(t.age_min).toBe(21);
    expect(t.age_max).toBeUndefined();
    expect(t.genders).toBeUndefined();
  });

  it("holds the minimum to Meta's ceiling of 25", async () => {
    await push(targeted({ advantage_audience: true, age_min: 45 }));
    expect(createAdSet.mock.calls[0][2].targeting.age_min).toBe(25);
  });

  it("sends the whole range and the gender with Advantage+ off, where all three are hard", async () => {
    await push(targeted({ advantage_audience: false, age_min: 30, age_max: 55, genders: [2] }));
    const t = createAdSet.mock.calls[0][2].targeting;
    expect(t.age_min).toBe(30);
    expect(t.age_max).toBe(55);
    expect(t.genders).toEqual([2]);
  });
});

describe("pushPlanToMeta — placements", () => {
  beforeEach(() => vi.clearAllMocks());

  const placed = (t) => plan({
    campaign: { budget_level: "campaign" },
    adSets: [{ optimization_event: "PURCHASE", targeting: { countries: ["US"], ...t } }],
  });

  it("sends the Threads position key alongside the rest", async () => {
    await push(placed({
      publisher_platforms: ["instagram", "threads"],
      instagram_positions: ["stream", "reels"],
      threads_positions: ["threads_stream"],
    }));
    const t = createAdSet.mock.calls[0][2].targeting;
    expect(t.publisher_platforms).toEqual(["instagram", "threads"]);
    expect(t.instagram_positions).toEqual(["stream", "reels"]);
    expect(t.threads_positions).toEqual(["threads_stream"]);
  });

  // ⚠️ ONE RETIRED VALUE FAILS THE WHOLE AD SET CREATE, and a plan stored months
  // ago can still name one. Dropping it widens that platform to all its
  // positions, which is the safe direction.
  it("drops a position Meta has retired instead of failing the launch", async () => {
    await push(placed({ publisher_platforms: ["messenger"], messenger_positions: ["messenger_home"] }));
    const t = createAdSet.mock.calls[0][2].targeting;
    expect(t.publisher_platforms).toEqual(["messenger"]);
    expect(t.messenger_positions).toBeUndefined();
  });
});
