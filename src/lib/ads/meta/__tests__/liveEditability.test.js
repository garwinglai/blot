import { describe, it, expect } from "vitest";
import { campaignLocks, adSetLocks, adLocks, CAMPAIGN_FIELDS, AD_SET_FIELDS, AD_FIELDS } from "../liveEditability";

const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString();
const NEXT_WEEK = new Date(Date.now() + 7 * 86_400_000).toISOString();

describe("campaignLocks — what Meta fixes when a campaign is created", () => {
  const cbo = { dailyBudget: 11000, startTime: YESTERDAY };

  it("locks the objective and the special ad category, which decide everything under them", () => {
    const locks = campaignLocks(cbo);
    expect(locks[CAMPAIGN_FIELDS.OBJECTIVE]).toBeTruthy();
    expect(locks[CAMPAIGN_FIELDS.SPECIAL_AD_CATEGORIES]).toBeTruthy();
  });

  it("leaves the amount and the spending limit editable, because Meta takes those back", () => {
    const locks = campaignLocks(cbo);
    expect(locks[CAMPAIGN_FIELDS.BUDGET_AMOUNT]).toBeUndefined();
    expect(locks[CAMPAIGN_FIELDS.SPEND_CAP]).toBeUndefined();
    expect(locks[CAMPAIGN_FIELDS.BID_STRATEGY]).toBeUndefined();
  });

  it("locks the budget MODEL and the CADENCE, and says which way round this campaign is", () => {
    expect(campaignLocks(cbo)[CAMPAIGN_FIELDS.BUDGET_LEVEL]).toMatch(/campaign holds the budget/i);
    expect(campaignLocks({})[CAMPAIGN_FIELDS.BUDGET_LEVEL]).toMatch(/each ad set holds/i);
    expect(campaignLocks(cbo)[CAMPAIGN_FIELDS.BUDGET_CADENCE]).toMatch(/daily budget cannot become/i);
    expect(campaignLocks({ lifetimeBudget: 50000 })[CAMPAIGN_FIELDS.BUDGET_CADENCE]).toMatch(/lifetime budget cannot become/i);
  });

  /**
   * ⚠️ ALWAYS LOCKED NOW, WHETHER OR NOT IT HAS STARTED. Meta's campaign start_time is
   * read-only and merged from the ad sets, so the campaign-level write never landed — it
   * only looked like it had, because nothing read it back. A campaign that has not started
   * is still not the object that takes the dates, so the field is a record either way and
   * the sentence has to send the owner to the ad set.
   */
  it("locks the schedule on every campaign, and points at the ad set", () => {
    expect(campaignLocks(cbo)[CAMPAIGN_FIELDS.SCHEDULE]).toMatch(/already started/i);
    const notStarted = campaignLocks({ dailyBudget: 1, startTime: NEXT_WEEK })[CAMPAIGN_FIELDS.SCHEDULE];
    expect(notStarted).toBeTruthy();
    expect(notStarted).toMatch(/ad set/i);
  });

  it("says why the buying type cannot move, rather than blaming Meta's other settings", () => {
    expect(campaignLocks(cbo)[CAMPAIGN_FIELDS.BUYING_TYPE]).toMatch(/auction/i);
  });

  it("locks the budget on a campaign Meta manages, which accepts the write and ignores it", () => {
    expect(campaignLocks({ ...cbo, isSkadnetworkAttribution: true })[CAMPAIGN_FIELDS.BUDGET_AMOUNT])
      .toMatch(/Ads Manager/);
  });

  it("every reason is a sentence the owner can act on, not a code", () => {
    for (const reason of Object.values(campaignLocks(cbo))) {
      expect(typeof reason).toBe("string");
      expect(reason.length).toBeGreaterThan(20);
    }
  });
});

describe("adSetLocks — the conversion is immutable, the audience is not", () => {
  it("locks the four Meta refuses on a published ad set", () => {
    const locks = adSetLocks({ dailyBudget: 5000 }, { campaignHoldsBudget: false });
    for (const key of [AD_SET_FIELDS.CONVERSION_EVENT, AD_SET_FIELDS.PIXEL,
      AD_SET_FIELDS.CONVERSION_LOCATION, AD_SET_FIELDS.ATTRIBUTION]) {
      expect(locks[key], key).toBeTruthy();
    }
  });

  it("leaves every targeting field open, because Ads Manager does", () => {
    const locks = adSetLocks({ dailyBudget: 5000 }, { campaignHoldsBudget: false });
    for (const key of [AD_SET_FIELDS.ADVANTAGE_AUDIENCE, AD_SET_FIELDS.LOCATIONS, AD_SET_FIELDS.AGE,
      AD_SET_FIELDS.LANGUAGES, AD_SET_FIELDS.INTERESTS, AD_SET_FIELDS.CUSTOM_AUDIENCES,
      AD_SET_FIELDS.PLACEMENTS, AD_SET_FIELDS.NAME]) {
      expect(locks[key], key).toBeUndefined();
    }
  });

  it("under a campaign budget the ad set has limits, not an amount, and not a bid strategy", () => {
    const locks = adSetLocks({}, { campaignHoldsBudget: true });
    expect(locks[AD_SET_FIELDS.BUDGET]).toBeTruthy();
    expect(locks[AD_SET_FIELDS.BID_STRATEGY]).toBeTruthy();
    expect(locks[AD_SET_FIELDS.SPEND_LIMITS]).toBeUndefined();
  });

  it("under its own budget the ad set has an amount, and Meta takes no limits", () => {
    const locks = adSetLocks({ dailyBudget: 5000 }, { campaignHoldsBudget: false });
    expect(locks[AD_SET_FIELDS.BUDGET]).toBeUndefined();
    expect(locks[AD_SET_FIELDS.BID_STRATEGY]).toBeUndefined();
    expect(locks[AD_SET_FIELDS.SPEND_LIMITS]).toBeTruthy();
  });

  it("the hours grid needs a lifetime budget, which is Meta's rule not ours", () => {
    expect(adSetLocks({ dailyBudget: 5000 })[AD_SET_FIELDS.DAYPARTING]).toMatch(/lifetime budget/);
    expect(adSetLocks({ lifetimeBudget: 50000 })[AD_SET_FIELDS.DAYPARTING]).toBeUndefined();
  });
});

describe("adLocks — Ads Manager edits an ad's words, not its format", () => {
  it("locks the format, the identity and the picture on an ordinary ad", () => {
    const locks = adLocks({ creative: { objectStorySpec: {} } });
    expect(locks[AD_FIELDS.FORMAT]).toBeTruthy();
    expect(locks[AD_FIELDS.IDENTITY]).toBeTruthy();
    expect(locks[AD_FIELDS.ASSET]).toBeTruthy();
  });

  it("leaves the copy, the destination and the button editable", () => {
    const locks = adLocks({ creative: { objectStorySpec: {} } });
    for (const key of [AD_FIELDS.HEADLINE, AD_FIELDS.PRIMARY_TEXT, AD_FIELDS.DESCRIPTION,
      AD_FIELDS.DESTINATION, AD_FIELDS.BUTTON, AD_FIELDS.NAME]) {
      expect(locks[key], key).toBeUndefined();
    }
  });

  it("locks every line on an Advantage+ creative, where one box would throw the others away", () => {
    const locks = adLocks({ creative: { assetFeedSpec: { titles: [{ text: "a" }] } } });
    expect(locks[AD_FIELDS.HEADLINE]).toMatch(/flexible creative/);
    expect(locks[AD_FIELDS.BUTTON]).toBeTruthy();
  });
});
