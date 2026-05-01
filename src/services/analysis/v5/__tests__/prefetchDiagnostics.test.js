import { describe, it, expect, vi, beforeEach } from "vitest";
import { prefetchDiagnostics } from "../prefetchDiagnostics";
import { _resetCacheForTests } from "@/services/diagnostics/diagnosticCache";

const SOURCE = { layer: "L3", layer_name: "blot", attribution_text: "test", evidence_link: null };
const PLAN = {
  id: "p1", version: 1,
  plan_data: {
    test_structure: { creative_mix: "video_only" },
    product_focus: { landing_page_url: "https://lp.test", handle: "tee", checkout_url: "https://checkout.test" },
    _shopifyConnected: true,
    hypothesis: {
      expected_funnel_bands: [
        { stage: "lpv", low_pct: 80, high_pct: 92, source: SOURCE, confidence: "high", requires: [] },
        { stage: "atc", low_pct: 8,  high_pct: 14, source: SOURCE, confidence: "moderate", requires: [] },
        { stage: "purchase", low_pct: 25, high_pct: 40, source: SOURCE, confidence: "moderate", requires: [] },
      ],
    },
  },
};

// Healthy pixel snapshot — passes all EMQ requirements so stages are measured.
const HEALTHY_PIXEL = {
  snapshot_date: new Date().toISOString().split("T")[0],
  emq_scores: { PageView: 7, AddToCart: 7, Purchase: 7 },
};

describe("prefetchDiagnostics — prophylactic D1-D4 (master §17)", () => {
  beforeEach(() => {
    _resetCacheForTests();
    delete process.env.PSI_API_KEY;
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, url: "https://lp.test", redirected: false }));
  });

  it("returns empty services when all stages pass", async () => {
    const observed = { rates: { lpv_per_click_pct: 90, atc_per_lpv_pct: 12, purchase_per_atc_pct: 35 } };
    const services = await prefetchDiagnostics({ plan: PLAN, observed, pixelHealth: HEALTHY_PIXEL });
    expect(services).toEqual({});
  });

  it("fires D1-D4 stack only when lpv stage is bad", async () => {
    const observed = {
      rates: { lpv_per_click_pct: 40, atc_per_lpv_pct: 12, purchase_per_atc_pct: 35 },
      aggregates: { outbound_clicks: 200, landing_page_views: 80 },
    };
    const services = await prefetchDiagnostics({ plan: PLAN, observed, pixelHealth: HEALTHY_PIXEL });
    expect(services.pixelHealth?.status).toBeDefined();
    expect(services.urlAvailability?.status).toBe("ok");
    expect(services.pageSpeed?.status).toBe("skipped"); // PSI key unset
    // atc & checkout NOT fired (stages pass)
    expect(services.pdpAvailability).toBeUndefined();
    expect(services.checkoutAvailability).toBeUndefined();
  });

  it("fires atc stack when atc stage is bad", async () => {
    const observed = {
      rates: { lpv_per_click_pct: 90, atc_per_lpv_pct: 1, purchase_per_atc_pct: 35 },
      aggregates: { outbound_clicks: 200, landing_page_views: 180 },
    };
    const services = await prefetchDiagnostics({ plan: PLAN, observed, pixelHealth: HEALTHY_PIXEL });
    expect(services.pdpAvailability?.status).toBe("ok");
    expect(services.inventoryCheck?.status).toBe("skipped"); // no admin client
    expect(services.urlAvailability).toBeUndefined();
  });

  it("fires checkout stack when purchase stage is bad", async () => {
    const observed = { rates: { lpv_per_click_pct: 90, atc_per_lpv_pct: 12, purchase_per_atc_pct: 5 } };
    const services = await prefetchDiagnostics({ plan: PLAN, observed, pixelHealth: HEALTHY_PIXEL });
    expect(services.checkoutAvailability?.status).toBe("ok");
  });
});
