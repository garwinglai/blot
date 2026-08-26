import { describe, it, expect } from "vitest";
import { buildMonitorSnapshot, readPlanWatchInput, resolveMetaCampaignId } from "../buildMonitorSnapshot";

// Stub the two query chains buildMonitorSnapshot reads:
//   campaign_metrics_daily : .from().select().eq().eq().eq().order()          → { data }
//   campaign_funnel_daily  : .from().select().eq().eq().order().limit(1)      → { data }
// Default funnel is empty, which reads as "no corroborating signal" → not stale.
function clientWithRows(rows, funnelRows = []) {
  return {
    from: (table) => {
      const isFunnel = table === "campaign_funnel_daily";
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => (isFunnel ? chain : Promise.resolve({ data: rows, error: null })),
        limit: () => Promise.resolve({ data: funnelRows, error: null }),
      };
      return chain;
    },
  };
}

const NOW = new Date("2026-07-10T12:00:00Z");

// 10 days of a conversion campaign: $20/day, ~2 conversions/day, freq rising.
function conversionRows() {
  const rows = [];
  for (let i = 0; i < 10; i++) {
    const day = String(i + 1).padStart(2, "0");
    rows.push({ date: `2026-07-${day}`, spend_cents: 2000, conversions: 2, clicks: 40, link_clicks: 30, impressions: 4000, frequency: 1.5 + i * 0.1 });
  }
  return rows;
}

describe("buildMonitorSnapshot", () => {
  it("returns null when there are no synced rows (nothing to monitor)", async () => {
    const snap = await buildMonitorSnapshot(clientWithRows([]), { userId: "u", campaignId: "c", objective: "OUTCOME_SALES", now: NOW });
    expect(snap).toBeNull();
  });

  it("aggregates a conversion campaign into lifetime + 7d + CPA + frequency", async () => {
    const snap = await buildMonitorSnapshot(clientWithRows(conversionRows()), {
      userId: "u", campaignId: "c", objective: "OUTCOME_SALES",
      wentLiveAt: "2026-07-01T00:00:00Z", now: NOW,
    });
    expect(snap.spend_cents_lifetime).toBe(20000); // 10 × $20
    expect(snap.results_lifetime).toBe(20);
    // last 7 calendar days from 2026-07-10 → 07-04..07-10 (7 rows)
    expect(snap.spend_cents_7d).toBe(14000);
    expect(snap.results_7d).toBe(14);
    expect(snap.result_cost_cents_7d).toBe(1000); // 14000 / 14
    expect(snap.days_running).toBe(9); // 07-01 → 07-10
    expect(snap.days_since_delivery).toBe(0); // spent on 07-10
    expect(snap.conversions_sufficient).toBe(true); // 20 >= 10
    expect(snap.frequency_recent).toBeGreaterThan(2); // last 3 days elevated
  });

  it("counts link clicks as results for a TRAFFIC objective", async () => {
    const snap = await buildMonitorSnapshot(clientWithRows(conversionRows()), {
      userId: "u", campaignId: "c", objective: "OUTCOME_TRAFFIC", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW,
    });
    expect(snap.results_lifetime).toBe(300); // 10 × 30 link_clicks
    expect(snap.result_cost_cents_7d).toBe(Math.round(14000 / (7 * 30)));
  });

  it("counts conversions as results for a LEGACY 'Lead Generation' objective (dogfood-surfaced)", async () => {
    // The old display-label form must still track conversions, not fall through to null.
    const snap = await buildMonitorSnapshot(clientWithRows(conversionRows()), {
      userId: "u", campaignId: "c", objective: "Lead Generation", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW,
    });
    expect(snap.results_lifetime).toBe(20); // conversions tracked, not null
    expect(snap.result_cost_cents_7d).toBe(1000);
  });

  it("leaves result fields null for awareness (no cleanly-comparable per-unit result)", async () => {
    const snap = await buildMonitorSnapshot(clientWithRows(conversionRows()), {
      userId: "u", campaignId: "c", objective: "OUTCOME_AWARENESS", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW,
    });
    expect(snap.results_lifetime).toBeNull();
    expect(snap.result_cost_cents_7d).toBeNull();
    expect(snap.conversions_sufficient).toBe(false);
    // spend + frequency + dormancy still tracked
    expect(snap.spend_cents_lifetime).toBe(20000);
    expect(snap.frequency_recent).not.toBeNull();
  });

  it("reports data_age_days from the freshest synced row (stale-data guard)", async () => {
    // rows run 07-01..07-10; against a now of 07-20 the freshest row is 10 days old
    const snap = await buildMonitorSnapshot(clientWithRows(conversionRows()), {
      userId: "u", campaignId: "c", objective: "OUTCOME_SALES", wentLiveAt: "2026-07-01T00:00:00Z",
      now: new Date("2026-07-20T12:00:00Z"),
    });
    expect(snap.data_age_days).toBe(10);
  });

  it("computes days_since_delivery from the last day with spend", async () => {
    const rows = conversionRows().map((r, i) => (i >= 7 ? { ...r, spend_cents: 0 } : r)); // last 3 days dark
    const snap = await buildMonitorSnapshot(clientWithRows(rows), {
      userId: "u", campaignId: "c", objective: "OUTCOME_SALES", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW,
    });
    // last spend was 2026-07-07 → 3 days before 07-10
    expect(snap.days_since_delivery).toBe(3);
    expect(snap.campaign_state).toBe("dormant");
    expect(snap.ledger_stale).toBe(false);
  });

  // Regression: the ledger silently stopped filling while campaign_funnel_daily kept
  // up, so a delivering campaign looked dormant and users got "stopped delivering".
  // A missing row means "we didn't look" whenever the funnel knows about a later day.
  it("withholds days_since_delivery when the funnel is fresher than the ledger", async () => {
    const rows = conversionRows().slice(0, 7); // ledger stops at 2026-07-07
    const snap = await buildMonitorSnapshot(
      clientWithRows(rows, [{ date: "2026-07-09" }]), // funnel saw 07-09
      { userId: "u", campaignId: "c", objective: "OUTCOME_SALES", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW }
    );
    expect(snap.ledger_stale).toBe(true);
    expect(snap.days_since_delivery).toBeNull();
    expect(snap.campaign_state).toBe("unknown");
  });

  it("still reports delivery when the funnel agrees with the ledger", async () => {
    const rows = conversionRows(); // ledger through 2026-07-10
    const snap = await buildMonitorSnapshot(
      clientWithRows(rows, [{ date: "2026-07-10" }]),
      { userId: "u", campaignId: "c", objective: "OUTCOME_SALES", wentLiveAt: "2026-07-01T00:00:00Z", now: NOW }
    );
    expect(snap.ledger_stale).toBe(false);
    expect(snap.days_since_delivery).toBe(0);
  });
});

describe("resolveMetaCampaignId (dogfood-surfaced: v5 plans link via campaign_entity_id)", () => {
  it("prefers the plan's own campaign_id (v4 / imported)", () => {
    expect(resolveMetaCampaignId({ campaign_id: "111" }, { meta_campaign_id: "999" })).toBe("111");
  });

  it("falls back to the joined campaign's meta_campaign_id (v5 pushed — campaign_id is null)", () => {
    expect(resolveMetaCampaignId({ campaign_id: null }, { meta_campaign_id: "120248630908370214" })).toBe("120248630908370214");
  });

  it("is null when neither is set (never launched)", () => {
    expect(resolveMetaCampaignId({ campaign_id: null }, null)).toBeNull();
    expect(resolveMetaCampaignId({}, {})).toBeNull();
  });
});

describe("readPlanWatchInput", () => {
  it("reads objective + break-even (v5 top-level, v4 economics fallback)", () => {
    expect(readPlanWatchInput({ objective: "OUTCOME_SALES", break_even_cpa_cents: 5000 }))
      .toMatchObject({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000, expectedCostPerResultCents: null, projectedWeeklyResults: null });
    expect(readPlanWatchInput({ objective: "OUTCOME_LEADS", economics: { break_even_cpa_cents: 3000 } }).breakEvenCpaCents).toBe(3000);
  });

  it("reads upper-funnel cost-per-result + projected volume", () => {
    const r = readPlanWatchInput({ objective: "OUTCOME_TRAFFIC", expected_cost_per_result_cents: 45, projected_weekly_results: 7000 });
    expect(r.expectedCostPerResultCents).toBe(45);
    expect(r.projectedWeeklyResults).toBe(7000);
  });

  it("reads deadline + pacing inputs (end date, projected CPA, budget, duration)", () => {
    const r = readPlanWatchInput({
      objective: "OUTCOME_SALES",
      daily_budget_cents: 10000,
      schedule: { end_date: "2026-07-20", duration_days: 14 },
      predictions: { totalSpendCents: 140000, projectedConversions: 40 },
    });
    expect(r.endDate).toBe("2026-07-20");
    expect(r.durationDays).toBe(14);
    expect(r.dailyBudgetCents).toBe(10000);
    expect(r.projectedCpaCents).toBe(3500); // 140000 / 40
  });

  it("prefers the offer-adjusted break-even over the pre-offer base (dogfood-surfaced)", () => {
    // A discount comes out of contribution, so the campaign is judged against the
    // POST-offer break-even. The top-level field snapshots the pre-offer base.
    const r = readPlanWatchInput({
      objective: "OUTCOME_SALES",
      break_even_cpa_cents: 8811, // pre-offer base ($99 × 89%)
      offer: { economics: { applied: true, aov_cents: 9900, margin_pct: 69 } },
    });
    expect(r.breakEvenCpaCents).toBe(6831); // $99 × 69% — the real bar after 20% off
  });

  it("keeps the base break-even when the offer didn't move the economics", () => {
    const r = readPlanWatchInput({
      objective: "OUTCOME_SALES",
      break_even_cpa_cents: 8811,
      offer: { economics: { applied: false } }, // a messaging-only offer
    });
    expect(r.breakEvenCpaCents).toBe(8811);
  });
});
