import { describe, it, expect } from "vitest";
import { derivePixelOptimizationOptions } from "../derivePixelOptimizationOptions";
import { SAAS_FUNNEL_TAXONOMY_ID } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

const signup = (volumes) => derivePixelOptimizationOptions(volumes, { funnelTaxonomyId: SAAS_FUNNEL_TAXONOMY_ID });

describe("derivePixelOptimizationOptions — signup ladder", () => {
  it("recommends CompleteRegistration for a signup-led pixel", () => {
    // The bug this covers: with only the ecom ladder, a pixel firing hundreds
    // of registrations a month reported "no pixel events fired in last 28 days"
    // because nothing ever looked at CompleteRegistration.
    const r = signup({ PageView: 5000, CompleteRegistration: 120, Purchase: 0 });
    expect(r.recommended_event).toBe("COMPLETE_REGISTRATION");
  });

  it("prefers Subscribe over CompleteRegistration when both clear their bars", () => {
    const r = signup({ Subscribe: 15, CompleteRegistration: 200 });
    expect(r.recommended_event).toBe("SUBSCRIBE");
  });

  it("holds a higher bar for registrations than the revenue event", () => {
    // 15 subscribes clears (≥10); 15 registrations does not (needs ≥25).
    expect(signup({ Subscribe: 15 }).recommended_event).toBe("SUBSCRIBE");
    expect(signup({ CompleteRegistration: 15 }).recommended_event).toBeNull();
  });

  it("falls back to Lead, then View Content", () => {
    expect(signup({ Lead: 40 }).recommended_event).toBe("LEAD");
    expect(signup({ ViewContent: 90 }).recommended_event).toBe("VIEW_CONTENT");
  });

  it("never surfaces checkout events on the signup ladder", () => {
    const events = signup({ AddToCart: 999, Purchase: 999 }).available_events_with_volume.map((e) => e.event);
    expect(events).not.toContain("ADD_TO_CART");
    expect(events).not.toContain("PURCHASE");
  });

  it("reports the ladder's own floor in the not-enough-volume message", () => {
    const r = signup({ CompleteRegistration: 3 });
    expect(r.recommended_event).toBeNull();
    expect(r.recommended_reason).toMatch(/≥10 events\/28d/);
  });
});

describe("derivePixelOptimizationOptions — ecom ladder is untouched", () => {
  it("still defaults to the checkout ladder with no taxonomy given", () => {
    const r = derivePixelOptimizationOptions({ Purchase: 20, AddToCart: 100 });
    expect(r.recommended_event).toBe("PURCHASE");
  });

  it("does not see signup events when running the ecom ladder", () => {
    const r = derivePixelOptimizationOptions({ CompleteRegistration: 500 });
    expect(r.recommended_event).toBeNull();
  });
});
