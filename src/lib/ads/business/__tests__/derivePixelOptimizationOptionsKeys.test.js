import { describe, it, expect } from "vitest";
import { derivePixelOptimizationOptions } from "../derivePixelOptimizationOptions";
import { SAAS_FUNNEL_TAXONOMY_ID } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

/**
 * ⚠️ THE WRITER AND THE READER SPELLED THE EVENTS DIFFERENTLY, AND A MISS LOOKS
 * EXACTLY LIKE A ZERO.
 *
 * getPixelEventBreakdown returns canonical keys (PURCHASE, ADDTOCART,
 * COMPLETEREGISTRATION). This module read PascalCase ones (Purchase, AddToCart,
 * CompleteRegistration). Every lookup would have come back undefined → 0, and
 * the "no volume" branch does not error — it states, specifically and
 * confidently, that the pixel fired nothing in 28 days and may be misconfigured.
 * A pixel doing hundreds of purchases would have been reported as dead.
 */
describe("event volumes are matched by canonical name", () => {
  it("reads the canonical keys the pixel fetcher actually returns", () => {
    const r = derivePixelOptimizationOptions({ PURCHASE: 40, ADDTOCART: 300 });
    expect(r.recommended_event).toBe("PURCHASE");
  });

  it("still reads the PascalCase keys any older cached row may hold", () => {
    const r = derivePixelOptimizationOptions({ Purchase: 40, AddToCart: 300 });
    expect(r.recommended_event).toBe("PURCHASE");
  });

  it("matches the multi-word signup events, which is where casing bit hardest", () => {
    const r = derivePixelOptimizationOptions(
      { COMPLETEREGISTRATION: 60 },
      { funnelTaxonomyId: SAAS_FUNNEL_TAXONOMY_ID },
    );
    expect(r.recommended_event).toBe("COMPLETE_REGISTRATION");
  });

  it("still reports genuinely empty as empty", () => {
    const r = derivePixelOptimizationOptions({ PAGEVIEW: 5000 });
    expect(r.recommended_event).toBe(null);
  });

  it("sums two spellings of the same event rather than letting one win", () => {
    // A row half-written in each casing must not silently report only one.
    const r = derivePixelOptimizationOptions({ Purchase: 6, PURCHASE: 6 });
    expect(r.available_events_with_volume.find((e) => e.event === "PURCHASE").events_28d).toBe(12);
  });
});
