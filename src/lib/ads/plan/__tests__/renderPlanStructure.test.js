import { describe, it, expect } from "vitest";
import { renderPlanStructure } from "../renderPlanStructure";

describe("renderPlanStructure", () => {
  it("returns empty for no plan / no ad sets", () => {
    expect(renderPlanStructure(null)).toBe("");
    expect(renderPlanStructure({})).toBe("");
    expect(renderPlanStructure({ ad_sets: [] })).toBe("");
  });

  it("renders the live ad-set count + each set's audience/geo/destination", () => {
    const plan = {
      campaign_name: "Leo Bed | Traffic | Prospecting | 2026-07",
      objective: "OUTCOME_TRAFFIC",
      budget_cents: 5000,
      budget_period: "daily",
      budget_level: "campaign",
      schedule: { duration_days: 14 },
      ad_sets: [
        { role: "prospecting", targeting: { advantage_audience: true, countries: ["US"] } },
        { role: "prospecting", targeting: { interests: [{ name: "Pets" }], countries: ["US"] } },
      ],
    };
    const out = renderPlanStructure(plan);
    expect(out).toContain("[CURRENT PLAN STRUCTURE");
    expect(out).toMatch(/ONLY correct source|answer from here/i);
    expect(out).toMatch(/NEVER count or infer from earlier messages/);
    // Default is DRAFT — no live-campaign advice, block is the truth.
    expect(out).toMatch(/STAGE: DRAFT/);
    expect(out).toMatch(/do NOT talk about learning-phase/i);
    expect(out).toContain("Campaign: Leo Bed | Traffic | Prospecting | 2026-07");
    expect(out).toContain("Traffic");
    expect(out).toContain("$50/day (campaign budget)");
    expect(out).toContain("14 days");
    expect(out).toContain("Ad sets (2):");
    // Set 1 Advantage+, set 2 interest — distinct, from the live targeting. Non-leads
    // objective, so no destination noise.
    expect(out).toMatch(/1\. Ad set 1 \| Link click \| Adv\+ \| US — Adv\+, US$/m);
    expect(out).toMatch(/2\. Ad set 2 \| Link click \| Interest: Pets \| US — Interest: Pets, US$/m);
  });

  it("shows the destination only for a LEADS campaign (Instant Form vs Website)", () => {
    const leads = renderPlanStructure({
      objective: "OUTCOME_LEADS",
      ad_sets: [
        { role: "prospecting", conversion_location: "INSTANT_FORM", targeting: { countries: ["US"] } },
        { role: "prospecting", conversion_location: "WEBSITE", targeting: { countries: ["US"] } },
      ],
    });
    expect(leads).toMatch(/Ad set 1 \| Lead \| Broad \| US — Broad, US, Instant Form/);
    expect(leads).toMatch(/Ad set 2 \| Lead \| Broad \| US — Broad, US, Website/);
  });

  it("reflects a set added/removed (count follows the array, not chat history)", () => {
    const three = renderPlanStructure({
      objective: "OUTCOME_SALES",
      ad_sets: [{ role: "prospecting" }, { role: "prospecting" }, { role: "retargeting" }],
    });
    expect(three).toContain("Ad sets (3):");
    expect(three).toMatch(/3\. Ad set 3 \| Purchase \| Retargeting/);
  });

  it("marks a LIVE campaign differently — defers to live Meta, no draft authority", () => {
    const plan = { objective: "OUTCOME_SALES", ad_sets: [{ role: "prospecting" }] };
    const live = renderPlanStructure(plan, { isLive: true });
    expect(live).toMatch(/STAGE: LIVE/);
    expect(live).toMatch(/live Meta data.*CURRENT truth/i);
    expect(live).not.toMatch(/do NOT talk about learning-phase/i);
    // Draft keeps the strict "answer from here" authority; live doesn't.
    expect(renderPlanStructure(plan, { isLive: false })).toMatch(/NEVER count or infer from earlier messages/);
    expect(live).not.toMatch(/NEVER count or infer from earlier messages/);
  });

  it("shows per-set budget share only under ad-set budgets (ABO)", () => {
    const abo = renderPlanStructure({
      objective: "OUTCOME_SALES",
      budget_level: "adset",
      ad_sets: [{ role: "prospecting", budget_split_pct: 60 }, { role: "prospecting", budget_cents: 4000 }],
    });
    expect(abo).toContain("60% of budget");
    expect(abo).toContain("$40");
  });
});
