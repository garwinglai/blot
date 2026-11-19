import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import FunnelStep from "../FunnelStep";
import { readReportFunnel } from "@/lib/ads/report/readReportFunnel";

// The Nov 19 screenshot's campaign: $345.47 on 2,216 views, CPM and click rate both above band.
const FACTS = {
  economics: { spend_cents: 34547 },
  funnel: {
    stages: [
      { key: "impressions", label: "Impressions", count: 2216 },
      { key: "clicks", label: "Clicks", count: 63, rate: 0.0284, rateKey: "ctr" },
      { key: "landing_page_views", label: "Landing page views", count: 44, rate: 0.698 },
      { key: "leads", label: "Leads", count: 1, rate: 0.0227 },
    ],
    page_arrival: { expected_pct: 30, worse_than_expected: false },
  },
  benchmarks: { metrics: [
    { key: "cpm", low: 1700, high: 3000, unit: "cents", position: "above" },
    { key: "ctr", low: 0.7, high: 2.4, unit: "pct", position: "above" },
  ] },
};
const cards = readReportFunnel(FACTS).rows.map((r) => renderToStaticMarkup(h(FunnelStep, { r })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

describe("a funnel step card", () => {
  it("says each comparison as one sentence, with the range inside it", () => {
    expect(cards[0]).toBe("Impressions 2,216 $155.90 per 1,000 views (CPM) Above the normal $17 to $30");
    expect(cards[1]).toContain("2.84% of impressions Above the normal 0.7% to 2.4%");
    expect(cards[1]).toContain("$5.48 per click");
    expect(cards[2]).toContain("70% of clicks In the normal range, 70%");
  });

  it("never prints a standing word on its own, the way the old card did", () => {
    for (const c of cards) expect(c).not.toMatch(/· (high|normal|above normal)/);
  });
});
