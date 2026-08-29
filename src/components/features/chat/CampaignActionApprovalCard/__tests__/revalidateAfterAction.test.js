import { describe, it, expect } from "vitest";
import { touchedByAction } from "../revalidateAfterAction";

// The exact keys the app builds (useMetaAdSets / useMetaAds / useMetaCampaign build these
// from URLSearchParams, so a matcher tested against invented strings proves nothing).
const CAMPAIGN = "120249882053350214";
const ADSET = "120249882053690214";
const AD = "120249882054110214";
const KEYS = {
  adsets: `/api/ads/meta/adsets?campaignId=${CAMPAIGN}&includeInsights=false`,
  ads: `/api/ads/meta/ads?campaignId=${CAMPAIGN}&includeInsights=false`,
  campaignDetail: `/api/ads/meta/campaigns/${CAMPAIGN}?datePreset=maximum`,
  campaignList: "/api/ads/meta/campaigns?adAccountId=act_1100910305500762&datePreset=maximum",
  health: `/api/campaigns/health?campaignIds=${CAMPAIGN}`,
  otherCampaign: "/api/ads/meta/adsets?campaignId=999999999999&includeInsights=false",
  unrelated: "/api/products",
};

describe("touchedByAction", () => {
  describe("the bug: a child-level action must refresh its campaign's views", () => {
    // Pausing an ad hands the client an AD id. Every view that should now change is keyed by
    // the CAMPAIGN, so matching on what we sent refreshed nothing and Setup stayed stale.
    it("refreshes the ad-set and ad lists when only the parent campaign is known", () => {
      const ids = [CAMPAIGN, AD];
      expect(touchedByAction(KEYS.adsets, ids)).toBe(true);
      expect(touchedByAction(KEYS.ads, ids)).toBe(true);
      expect(touchedByAction(KEYS.campaignDetail, ids)).toBe(true);
    });

    it("refreshes nothing campaign-scoped when the parent is missing", () => {
      // The regression guard: this is precisely the old behaviour, and it is why the fix
      // had to happen on the SERVER (returning campaign_id) and not in the matcher.
      expect(touchedByAction(KEYS.adsets, [ADSET])).toBe(false);
      expect(touchedByAction(KEYS.ads, [AD])).toBe(false);
    });
  });

  it("always refreshes the campaigns list, which names no campaign of its own", () => {
    // A pause or a budget change shows in its rows, but the key is scoped by ad account.
    expect(touchedByAction(KEYS.campaignList, [])).toBe(true);
  });

  it("always refreshes campaign health", () => {
    expect(touchedByAction(KEYS.health, [])).toBe(true);
  });

  it("leaves other campaigns and unrelated data alone", () => {
    // Not "revalidate everything under /api/ads/meta/": that spends Meta's rate limit
    // re-reading every campaign in the account to refresh one.
    expect(touchedByAction(KEYS.otherCampaign, [CAMPAIGN, ADSET])).toBe(false);
    expect(touchedByAction(KEYS.unrelated, [CAMPAIGN])).toBe(false);
  });

  it("ignores non-string keys and empty ids without throwing", () => {
    expect(touchedByAction(null, [CAMPAIGN])).toBe(false);
    expect(touchedByAction(["a", "b"], [CAMPAIGN])).toBe(false);
    expect(touchedByAction(KEYS.adsets, [null, undefined, ""])).toBe(false);
  });

  it("does not match the stale path the old matcher tested", () => {
    // The old clause looked for "/api/meta/campaigns"; the route is "/api/ads/meta/campaigns",
    // so it had matched nothing since the routes moved. It read as coverage and was dead string.
    expect("/api/ads/meta/campaigns?x=1".includes("/api/meta/campaigns")).toBe(false);
  });
});
