import { describe, it, expect } from "vitest";
import { dispatchUnmeasured } from "../dispatchUnmeasured";
import { VIDEO_STAGES, STATIC_STAGES } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

const FRESH_DATE = "2026-04-29";
const STALE_DATE = "2026-04-01";
const NOW = new Date("2026-04-30T00:00:00Z").getTime();

const goodSnapshot = {
  snapshot_date: FRESH_DATE,
  emq_scores: { PageView: 6, AddToCart: 6, Purchase: 7 },
};

describe("dispatchUnmeasured — master §5 + §17 prereq dispatch", () => {
  it("impression / hook / click are always measured (no prereqs)", () => {
    const r = dispatchUnmeasured({ stages: VIDEO_STAGES, pixelHealth: null, shopifyConnected: false, now: NOW });
    expect(r.impression.state).toBe("measured");
    expect(r.hook.state).toBe("measured");
    expect(r.click.state).toBe("measured");
  });

  it("lpv requires pixel + EMQ ≥ 4 — passes when both present", () => {
    const r = dispatchUnmeasured({ stages: ["lpv"], pixelHealth: goodSnapshot, shopifyConnected: false, now: NOW });
    expect(r.lpv.state).toBe("measured");
  });

  it("lpv flips to unmeasured when no pixel snapshot at all", () => {
    const r = dispatchUnmeasured({ stages: ["lpv"], pixelHealth: null, shopifyConnected: false, now: NOW });
    expect(r.lpv.state).toBe("unmeasured");
    expect(r.lpv.reason).toBeTruthy();
  });

  it("lpv flips to unmeasured when EMQ PageView < 4", () => {
    const r = dispatchUnmeasured({
      stages: ["lpv"],
      pixelHealth: { snapshot_date: FRESH_DATE, emq_scores: { PageView: 3 } },
      shopifyConnected: true,
      now: NOW,
    });
    expect(r.lpv.state).toBe("unmeasured");
    expect(r.lpv.reason).toMatch(/PageView/);
  });

  it("atc requires shopify_or_woo_connected — fails when not connected", () => {
    const r = dispatchUnmeasured({ stages: ["atc"], pixelHealth: goodSnapshot, shopifyConnected: false, now: NOW });
    expect(r.atc.state).toBe("unmeasured");
    expect(r.atc.reason).toMatch(/Shopify/i);
  });

  it("atc passes when shopify connected + EMQ AddToCart ≥ 5", () => {
    const r = dispatchUnmeasured({ stages: ["atc"], pixelHealth: goodSnapshot, shopifyConnected: true, now: NOW });
    expect(r.atc.state).toBe("measured");
  });

  it("purchase requires EMQ Purchase ≥ 6 — fails at 5", () => {
    const r = dispatchUnmeasured({
      stages: ["purchase"],
      pixelHealth: { snapshot_date: FRESH_DATE, emq_scores: { Purchase: 5, PageView: 6, AddToCart: 6 } },
      shopifyConnected: true,
      now: NOW,
    });
    expect(r.purchase.state).toBe("unmeasured");
  });

  it("stale snapshot (>14d) flips all pixel-dependent stages to unmeasured", () => {
    const r = dispatchUnmeasured({
      stages: VIDEO_STAGES,
      pixelHealth: { snapshot_date: STALE_DATE, emq_scores: { PageView: 9, AddToCart: 9, Purchase: 9 } },
      shopifyConnected: true,
      now: NOW,
    });
    expect(r.lpv.state).toBe("unmeasured");
    expect(r.atc.state).toBe("unmeasured");
    expect(r.purchase.state).toBe("unmeasured");
    expect(r.lpv.reason).toMatch(/stale/i);
    expect(r.click.state).toBe("measured"); // no pixel prereq
  });

  it("static stages (no hook) — full mix passes when prereqs OK", () => {
    const r = dispatchUnmeasured({ stages: STATIC_STAGES, pixelHealth: goodSnapshot, shopifyConnected: true, now: NOW });
    expect(r.hook).toBeUndefined();
    expect(r.purchase.state).toBe("measured");
  });

  it("null pixelHealth → all pixel-dependent stages unmeasured (master §17)", () => {
    const r = dispatchUnmeasured({ stages: VIDEO_STAGES, pixelHealth: null, shopifyConnected: true, now: NOW });
    expect(r.lpv.state).toBe("unmeasured");
    expect(r.atc.state).toBe("unmeasured");
    expect(r.purchase.state).toBe("unmeasured");
  });

  it("empty stages list returns empty map", () => {
    expect(dispatchUnmeasured({ stages: [], pixelHealth: goodSnapshot, shopifyConnected: true, now: NOW })).toEqual({});
  });
});
