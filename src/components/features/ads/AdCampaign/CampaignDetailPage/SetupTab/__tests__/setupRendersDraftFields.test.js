import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * The claim this whole change rests on: Setup is the DRAFT'S settings form with Meta's data
 * in it, and the fields Meta fixes at creation have stopped being controls.
 *
 * ⚠️ IT RENDERS THE REAL PANES, NOT A MOCK OF THEM. A test that asserted on
 * liveEditability's table alone would pass just as happily if a pane forgot to pass `locks`
 * through, which is exactly the regression that puts an editable-looking objective on a live
 * campaign. There is no jsdom here, so this uses react-dom/server the way the other render
 * tests in this repo do (see components/ui/__tests__/inputLabelAssociation).
 *
 * A row that can be edited is a <button> carrying the value (DrawerField). A row that cannot
 * is a <div>. That difference IS the affordance, so it is what gets asserted.
 */

// The data hooks reach the network. Only their shapes matter here.
vi.mock("@/hooks/meta/useMetaPages", () => ({ useMetaPages: () => ({ adAccountName: "Acme Ads", adAccountId: "act_9" }) }));
vi.mock("@/hooks/plan/usePixels", () => ({ usePixels: () => ({ pixels: [], defaultPixelId: null, isLoading: false }) }));
vi.mock("@/hooks/brand", () => ({ useBrandKit: () => ({ brandKit: null }) }));
vi.mock("@/hooks/brand/useBrandKit", () => ({ useBrandKit: () => ({ brandKit: null }) }));

const { default: SetupCampaignPane } = await import("../SetupCampaignPane");
const { default: SetupAdSetPane } = await import("../SetupAdSetPane");
const { planShapeFromLive } = await import("@/lib/ads/plan/fromLiveCampaign");
const { getAdSets } = await import("@/lib/ads/plan/adSetAccessors");

const CAMPAIGN = {
  id: "c1", accountId: "act_9", name: "Lead Gen",
  objective: "Leads", objectiveRaw: "OUTCOME_LEADS", specialAdCategories: [],
  // ⚠️ A REAL SPEND CAP, SO THE DISCLOSURE IS OPEN. "More budget options" hides the
  // spending limit by default and only opens itself when one is actually set — which is the
  // rule that stops a live cap being invisible, and the state this test needs in order to
  // assert the field is still a control.
  dailyBudget: 11000, spendCap: 500000, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  startTime: new Date(Date.now() - 86_400_000).toISOString(), endTime: null,
};

const AD_SET = {
  id: "as1", name: "Broad | US", campaignId: "c1",
  optimizationGoal: "OFFSITE_CONVERSIONS", destinationType: "WEBSITE",
  promotedObject: { pixel_id: "px1", custom_event_type: "PURCHASE" },
  attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
  // A language restriction for the same reason: "More audience options" opens itself when
  // something behind it narrows delivery, so the fields under it can be asserted on.
  targeting: { raw: { geo_locations: { countries: ["US"] }, publisher_platforms: ["facebook"], locales: [6] } },
};

const campaignHtml = () =>
  renderToStaticMarkup(createElement(SetupCampaignPane, {
    planShape: planShapeFromLive(CAMPAIGN, [AD_SET]),
    campaignId: "c1", campaign: CAMPAIGN, adSets: [AD_SET], onChanged: () => {},
  }));

const adSetHtml = () =>
  renderToStaticMarkup(createElement(SetupAdSetPane, {
    adSet: AD_SET,
    planAdSet: getAdSets(planShapeFromLive(CAMPAIGN, [AD_SET]))[0],
    campaign: CAMPAIGN, index: 0, onChanged: () => {},
  }));

/**
 * One field's markup, from its own label to the next field's.
 *
 * ⚠️ IT HAS TO STOP AT THE NEXT FIELD. A fixed-length slice runs into the row below and picks
 * up ITS control, so a locked field reads as editable and the test passes on a page where
 * nothing is locked at all. `data-field-label` is on SettingField for exactly this kind of
 * lookup (it exists so parity tests stop matching class strings).
 */
function rowFor(html, label) {
  const marks = [...html.matchAll(/data-field-label/g)].map((m) => m.index);
  for (let i = 0; i < marks.length; i += 1) {
    const end = marks[i + 1] ?? html.length;
    const slice = html.slice(marks[i], end);
    if (slice.includes(`>${label}<`) || slice.includes(`>${label}</label>`)) return slice;
  }
  return "";
}

/**
 * A DrawerField renders a <button> with a chevron when it can be opened and a plain <div>
 * when it cannot, which is the whole affordance on these pages. The label's own "i" is also
 * a button, so the check starts after the label closes.
 */
function isEditable(html, label) {
  const row = rowFor(html, label);
  expect(row, `no field labelled "${label}"`).not.toBe("");
  return /<(button|input|textarea)/.test(row.slice(row.indexOf("</label>")));
}

describe("the live campaign renders the draft's own campaign fields", () => {
  const html = campaignHtml();

  it("shows Meta's own section headings and field labels, not a second vocabulary", () => {
    for (const text of ["Campaign details", "Campaign budget", "Ad account", "Buying type",
      "Campaign objective", "Special ad categories", "Budget level", "Schedule",
      "Campaign spending limit"]) {
      expect(html, text).toContain(text);
    }
  });

  it("reads the campaign's real values rather than falling back to Not set", () => {
    expect(html).toContain("Acme Ads");
    expect(html).toContain("Leads");
    expect(html).toContain("110");
  });

  it("locks the objective, the special ad category and the budget level", () => {
    expect(isEditable(html, "Campaign objective")).toBe(false);
    expect(isEditable(html, "Special ad categories")).toBe(false);
    expect(isEditable(html, "Budget level")).toBe(false);
  });

  it("leaves the spending limit and the bid strategy editable, because Meta takes those back", () => {
    expect(html).toContain('id="campaign-spend-cap"');
    expect(isEditable(html, "Campaign bid strategy")).toBe(true);
  });
});

describe("the live ad set renders the draft's own ad set fields", () => {
  const html = adSetHtml();

  it("shows all four sections in Ads Manager's order", () => {
    const order = ["Conversion", "Budget &amp; schedule", "Audience", "Placements"].map((t) => html.indexOf(t));
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("locks the conversion event and the attribution window, which Meta will not change", () => {
    expect(isEditable(html, "Conversion event")).toBe(false);
    expect(isEditable(html, "Attribution setting")).toBe(false);
  });

  it("leaves every targeting field editable, because Ads Manager does", () => {
    for (const label of ["Locations", "Languages", "Placements", "Custom audiences",
      "Excluded audiences"]) {
      expect(isEditable(html, label), label).toBe(true);
    }
  });

  /**
   * ⚠️ THE DISCLOSURE HIDES, IT DOES NOT DROP. Behind "More audience options" the age,
   * language and exclusion rows are still the draft's own fields — so the guarantee this
   * file exists for (Setup IS the draft's form) has to hold through the collapse, and the
   * collapse has to actually happen when there is nothing set.
   */
  it("tucks the rarely-touched audience fields away when none of them are set", () => {
    const plain = { ...AD_SET, targeting: { raw: { geo_locations: { countries: ["US"] }, publisher_platforms: ["facebook"] } } };
    const collapsed = renderToStaticMarkup(createElement(SetupAdSetPane, {
      adSet: plain,
      planAdSet: getAdSets(planShapeFromLive(CAMPAIGN, [plain]))[0],
      campaign: CAMPAIGN, index: 0, onChanged: () => {},
    }));
    expect(collapsed).toContain("More audience options");
    expect(collapsed).not.toContain(">Languages<");
    expect(collapsed).not.toContain(">Excluded audiences<");
    // Location is the one that stays on the page — it is the field that decides delivery.
    expect(collapsed).toContain(">Locations<");
  });

  it("edits the flight here, because Meta keeps it on the ad set", () => {
    expect(isEditable(html, "Schedule")).toBe(true);
  });

  it("shows the live targeting, not a draft's defaults", () => {
    expect(html).toContain("US");
    expect(html).toContain("Facebook");
  });
});
