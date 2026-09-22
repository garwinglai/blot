import { describe, it, expect } from "vitest";
import { renderPlanStructure } from "../renderPlanStructure";
import { seedManualPlan } from "../seedManualPlan";

const completeAd = (ad_index = 0, ad_set_index = 0) => ({
  ad_index,
  ad_set_index,
  angle: { label: "Speed" },
  asset_id: "11111111-1111-1111-1111-111111111111",
  cta: "SHOP_NOW",
  copy: { primary_texts: [{ text: "hi" }], headlines: [{ text: "yo" }] },
  landing_url: "https://shop.example.com/speed",
});

const filledPlan = () => {
  const pd = seedManualPlan({ objective: "OUTCOME_SALES" });
  pd.daily_budget_cents = 2500;
  pd.schedule = { start_date: "2026-09-01", duration_days: 14 };
  pd.campaigns[0].ad_sets[0].optimization_event = "PURCHASE";
  pd.campaigns[0].ad_sets[0].targeting.geo_locations = { countries: ["US"] };
  pd.campaigns[0].ad_sets[0].targeting.geo_unresolved = false;
  return pd;
};

describe("renderPlanStructure — STILL MISSING", () => {
  it("names every gap on a fresh hand-built draft", () => {
    const block = renderPlanStructure(seedManualPlan({ objective: "OUTCOME_SALES" }));
    expect(block).toContain("STILL MISSING");
    expect(block).toContain("Campaign: Budget");
    // The flight is the ad set's, so its gap is reported there — Blot must ask for it on
    // the object that takes it, or the owner is sent to a page with nothing to fix.
    expect(block).toMatch(/Ad set 1[^\n]*Schedule/);
    expect(block).toContain("Conversion event");
    expect(block).toContain("Region");
  });

  it("says so plainly when nothing is left", () => {
    const block = renderPlanStructure(filledPlan(), { creatives: [completeAd()] });
    expect(block).toContain("STILL MISSING: nothing");
  });

  // Without the cohort read every ad set reports "needs a finished ad" even
  // when it has three — and Blot would tell the owner to build ads they built.
  it("reads the ad boxes, so a finished ad stops counting as missing", () => {
    const withAd = renderPlanStructure(filledPlan(), { creatives: [completeAd()] });
    expect(withAd).not.toContain("At least one finished ad");

    const withoutAd = renderPlanStructure(filledPlan(), { creatives: [] });
    expect(withoutAd).toContain("At least one finished ad");
  });

  it("names an ad's own gaps, so 'what's left' covers the creative too", () => {
    const halfBuilt = { ...completeAd(), asset_id: null };
    const block = renderPlanStructure(filledPlan(), { creatives: [halfBuilt] });
    expect(block).toContain("Ad 1");
    expect(block).toContain("Media");
  });

  // A live campaign has nothing left to fill in, and Meta is the truth for it.
  it("says nothing about missing fields on a live campaign", () => {
    const block = renderPlanStructure(seedManualPlan({ objective: "OUTCOME_SALES" }), { isLive: true });
    expect(block).not.toContain("STILL MISSING");
  });

  it("still renders the structure it always did", () => {
    const block = renderPlanStructure(filledPlan(), { creatives: [completeAd()] });
    expect(block).toContain("[CURRENT PLAN STRUCTURE");
    expect(block).toContain("Ad sets (1):");
  });
});
