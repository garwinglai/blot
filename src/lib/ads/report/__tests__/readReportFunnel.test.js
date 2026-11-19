/**
 * The table has one job the prose kept failing at: showing each step against what normal is,
 * without claiming a comparison it cannot make.
 *
 * These are built from a REAL fact sheet (campaign 120241902917460310's shape), because the
 * whole reason this exists is that the figures already sit there in a form nothing rendered.
 */
import { describe, it, expect } from "vitest";
import { readReportFunnel } from "../readReportFunnel";

const FACTS = {
  funnel: {
    stages: [
      { key: "impressions", label: "Impressions", count: 2216, rate: null, rateKey: null },
      { key: "clicks", label: "Clicks", count: 63, rate: 0.028429602888086644, rateKey: "ctr" },
      { key: "landing_page_views", label: "Landing page views", count: 44, rate: 0.6984126984126984, rateKey: "lpv_per_click" },
      { key: "leads", label: "Leads", count: 1, rate: 0.022727272727272728, rateKey: "lead_per_lpv" },
    ],
    page_arrival: {
      lost: 19, lost_pct: 30, page_views: 44, link_clicks: 63,
      excess_lost: 0, expected_pct: 30, wasted_cents: 10419,
      excess_wasted_cents: 0, worse_than_expected: false,
    },
  },
  benchmarks: {
    basis_label: "AI estimate for your industry and season",
    metrics: [
      { key: "cpm", low: 850, high: 2100, unit: "cents", your_value: 15590, lower_is_better: true },
      { key: "ctr", low: 0.6, high: 1.7, unit: "pct", your_value: 2.84, lower_is_better: false },
      { key: "result_rate", low: 2.5, high: 11, unit: "pct", your_value: 1.59, lower_is_better: false },
    ],
  },
};

describe("readReportFunnel", () => {
  it("turns the stages into rows, with the first step carrying no rate", () => {
    const { rows } = readReportFunnel(FACTS);
    expect(rows.map((r) => r.label)).toEqual(["Impressions", "Clicks", "Landing page views", "Leads"]);
    // Everyone who saw the ad is where the funnel starts, so a percentage there means nothing.
    expect(rows[0].ratePct).toBeNull();
    expect(rows[0].count).toBe(2216);
    expect(rows[1].ratePct).toBeCloseTo(2.84, 2);
    expect(rows[2].ratePct).toBeCloseTo(69.84, 2);
  });

  it("judges the click rate against its published band", () => {
    const { rows, basisLabel } = readReportFunnel(FACTS);
    const clicks = rows.find((r) => r.key === "clicks");
    expect(clicks.normal).toBe("0.6% to 1.7%");
    expect(clicks.standing).toBe("above"); // 2.84% beats the band, and higher is better here
    expect(basisLabel).toBe("AI estimate for your industry and season");
  });

  it("judges page arrival against what this account normally loses, not against zero", () => {
    // ⚠️ SOME LOSS IS NORMAL ON EVERY CAMPAIGN. Comparing arrival to 100% would flag a leak on
    // a healthy funnel, which is how a report teaches an owner to ignore it.
    const { rows } = readReportFunnel(FACTS);
    const page = rows.find((r) => r.key === "landing_page_views");
    expect(page.normal).toBe("70%");
    expect(page.standing).toBe("within");
  });

  it("never puts a band beside a rate that band does not describe", () => {
    /**
     * ⚠️ THE LAST STEP IS THE TRAP. `result_rate` in the benchmark block is results per CLICK,
     * while the funnel's last stage is results per landing-page view. Pairing them by position
     * would show "2.5% to 11%" next to a number measured on a different base.
     */
    const { rows } = readReportFunnel(FACTS);
    const leads = rows.find((r) => r.key === "leads");
    expect(leads.normal).toBeNull();
    expect(leads.standing).toBeNull();
  });

  it("stays silent under the table when the loss is only the normal one", () => {
    expect(readReportFunnel(FACTS).takeaway).toBeNull();
  });

  it("speaks up in people and dollars when the loss is genuinely worse", () => {
    const leaking = {
      ...FACTS,
      funnel: {
        ...FACTS.funnel,
        page_arrival: {
          ...FACTS.funnel.page_arrival,
          page_views: 214, link_clicks: 336,
          excess_lost: 104, excess_wasted_cents: 25900, worse_than_expected: true,
        },
      },
    };
    const { rows, takeaway } = readReportFunnel(leaking);
    expect(takeaway).toBe("336 people clicked and 214 arrived. That is about $259.00 of clicks you paid for and lost.");
    expect(rows.find((r) => r.key === "landing_page_views").standing).toBe("below");
  });

  it("draws nothing rather than a one-row table", () => {
    // An imported campaign with no funnel, or a run with nothing in it yet.
    expect(readReportFunnel(null)).toBeNull();
    expect(readReportFunnel({})).toBeNull();
    expect(readReportFunnel({ funnel: { stages: [{ key: "impressions", count: 10 }] } })).toBeNull();
  });

  it("prices every step from the spend, so a cost the read names is on the page", () => {
    const facts = { ...FACTS, economics: { spend_cents: 34547 }, benchmarks: { ...FACTS.benchmarks, metrics: FACTS.benchmarks.metrics.map((m) => (m.key === "cpm" ? { ...m, position: "above" } : m)) } };
    const { rows } = readReportFunnel(facts);
    // $345.47 over 2,216 views is $155.90 per 1,000, the same arithmetic Meta uses for CPM.
    expect(rows[0].cost).toEqual({ cents: 15590, per: "per 1,000 views (CPM)", standing: "high", normal: { low: 850, high: 2100 } });
    expect(rows[1].cost).toMatchObject({ cents: 548, per: "per click", standing: null, normal: null });
    expect(rows[3].cost).toMatchObject({ cents: 34547, per: "per lead" });
    expect(rows[1].of).toBe("impressions");
    // No spend on the sheet, no prices.
    expect(readReportFunnel(FACTS).rows[0].cost).toBeNull();
  });
});

