import { describe, it, expect } from "vitest";
import { campaignRows, adSetRows, budgetOwnerRow, placementsValue, audienceValue, attributionValue } from "../setupRows";
import { toPreviewProps } from "../SetupAdPane";

const row = (rows, label) => rows.find((r) => r.label === label)?.value;

describe("budgetOwnerRow — where a scale would actually act", () => {
  it("reads a campaign-only budget as Advantage+ campaign budget", () => {
    expect(budgetOwnerRow({ dailyBudget: 5000 }, [{ id: "a" }]).value).toMatch(/Campaign/);
  });
  it("reads per-ad-set budgets as ad set level", () => {
    expect(budgetOwnerRow({}, [{ dailyBudget: 2000 }]).value).toBe("Each ad set");
  });
  it("says nothing when neither carries one", () => {
    expect(budgetOwnerRow({}, [{}]).value).toBeNull();
  });
});

describe("campaignRows", () => {
  const campaign = {
    name: "Lead Gen", objective: "OUTCOME_LEADS", effectiveStatus: "ACTIVE",
    dailyBudget: 11000, bidStrategy: "LOWEST_COST_WITHOUT_CAP", spendCap: null,
    startTime: "2026-08-01T00:00:00+0000", endTime: null,
  };
  it("says the objective and budget in plain words", () => {
    const rows = campaignRows(campaign, []);
    expect(row(rows, "Objective")).toBe("Leads");
    expect(row(rows, "Budget")).toBe("$110 per day");
    expect(row(rows, "Bid strategy")).toBe("Lowest Cost Without Cap");
  });
  it("says 'None' for no spend cap and 'No end date' for an open run, never a blank", () => {
    const rows = campaignRows(campaign, []);
    expect(row(rows, "Spend limit")).toBe("None");
    expect(row(rows, "Ends")).toBe("No end date");
  });
  it("drops rows Meta gave us nothing for rather than showing an empty label", () => {
    expect(campaignRows({ name: "x" }, []).some((r) => r.value == null)).toBe(false);
  });
});

describe("placements + audience", () => {
  it("names an empty platform list as Advantage+, which is what it means", () => {
    // No publisher_platforms is Meta choosing, not a missing setting.
    expect(placementsValue({ publisherPlatforms: [] })).toMatch(/Advantage\+/);
  });
  it("lists pinned platforms", () => {
    expect(placementsValue({ publisherPlatforms: ["facebook", "instagram"] })).toBe("Facebook, Instagram");
  });
  it("reads an empty gender array as all genders", () => {
    expect(audienceValue({ ageMin: 18, ageMax: 65, genders: [] })).toMatch(/Age 18-65 · All genders/);
  });
  it("includes countries when targeting has them", () => {
    expect(audienceValue({ ageMin: 25, ageMax: 45, genders: [1], raw: { geo_locations: { countries: ["US"] } } }))
      .toBe("Age 25-45 · Men · US");
  });
});

describe("attributionValue", () => {
  it("renders Meta's spec as the window a person would say", () => {
    expect(attributionValue([{ event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 }]))
      .toBe("7-day click, 1-day view");
  });
  it("returns null on an absent spec instead of an empty string", () => {
    expect(attributionValue(null)).toBeNull();
    expect(attributionValue([])).toBeNull();
  });
});

describe("toPreviewProps — what the placement preview is fed", () => {
  it("reads the copy off ad.creative, where transformAd actually puts it", () => {
    // ⚠️ The regression this guards: reading headline/body off the AD returns undefined for
    // every field, and the preview renders an empty card that reads as a broken ad rather
    // than a mapping mistake.
    const p = toPreviewProps({
      creative: {
        title: "Get 20% off", body: "Ends Sunday", description: "Free shipping",
        callToAction: "SHOP_NOW", linkUrl: "https://x.com/p", imageUrl: "https://cdn/img.jpg",
      },
    }, { name: "Acme", avatar_url: null });
    expect(p.copy).toEqual({ primary_text: "Ends Sunday", headline: "Get 20% off", description: "Free shipping" });
    expect(p.destinationUrl).toBe("https://x.com/p");
    expect(p.cta).toBe("SHOP_NOW");
    expect(p.asset).toEqual({ url: "https://cdn/img.jpg", mime_type: "image/jpeg" });
    expect(p.brand.name).toBe("Acme");
  });

  it("falls back to the thumbnail, so a video ad still previews its first frame", () => {
    const p = toPreviewProps({ creative: { videoId: "v1", thumbnailUrl: "https://cdn/thumb.jpg" } }, {});
    expect(p.asset.url).toBe("https://cdn/thumb.jpg");
    expect(p.asset.mime_type).toBe("image/jpeg");
  });

  it("survives an ad with no creative at all", () => {
    const p = toPreviewProps({}, {});
    expect(p.asset).toBeNull();
    expect(p.copy.headline).toBe("");
    expect(p.brand.name).toBe("Your Brand");
  });
});

describe("adSetRows", () => {
  it("names the conversion event, since it is the identity of a result", () => {
    const rows = adSetRows({
      effectiveStatus: "ACTIVE", dailyBudget: 6000,
      optimizationGoalDisplay: "Conversions",
      promotedObject: { custom_event_type: "PURCHASE" },
      targeting: { ageMin: 18, ageMax: 65, genders: [], publisherPlatforms: [] },
      attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
    });
    expect(row(rows, "Conversion event")).toBe("Purchase");
    expect(row(rows, "Budget")).toBe("$60 per day");
    expect(row(rows, "Attribution")).toBe("7-day click");
  });
});

describe("info tooltips — the plan page teaches these terms, so Setup uses the same words", () => {
  it("explains the settings a self-taught advertiser would not know", () => {
    const rows = adSetRows({
      effectiveStatus: "ACTIVE",
      promotedObject: { custom_event_type: "LEAD" },
      optimizationGoalDisplay: "Conversions",
      targeting: { ageMin: 18, ageMax: 65, genders: [], publisherPlatforms: [] },
      attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
      billingEventDisplay: "Per 1,000 Impressions (CPM)",
    });
    for (const label of ["Optimizing for", "Conversion event", "Placements", "Attribution", "Billing"]) {
      expect(rows.find((r) => r.label === label)?.info, label).toBeTruthy();
    }
  });

  it("warns that the budget level decides where a change lands", () => {
    // Scaling the level that does not hold the money is a silent no-op on Meta.
    expect(budgetOwnerRow({ dailyBudget: 5000 }, []).info).toMatch(/does nothing/);
  });
});
