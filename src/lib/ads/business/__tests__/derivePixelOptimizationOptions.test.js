import { describe, it, expect } from "vitest";
import { derivePixelOptimizationOptions } from "../derivePixelOptimizationOptions";

describe("derivePixelOptimizationOptions", () => {
  it("returns null when eventVolumes28d is null/undefined/non-object", () => {
    expect(derivePixelOptimizationOptions(null)).toBeNull();
    expect(derivePixelOptimizationOptions(undefined)).toBeNull();
    expect(derivePixelOptimizationOptions("nope")).toBeNull();
    expect(derivePixelOptimizationOptions(123)).toBeNull();
  });

  it("recommends PURCHASE when ≥10 purchase events exist", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 25, InitiateCheckout: 50, AddToCart: 100, ViewContent: 500,
    });
    expect(result.recommended_event).toBe("PURCHASE");
    expect(result.recommended_reason).toMatch(/PURCHASE has 25 events/);
  });

  it("recommends INITIATE_CHECKOUT when purchase below threshold but IC sufficient", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 5, InitiateCheckout: 12, AddToCart: 100, ViewContent: 500,
    });
    expect(result.recommended_event).toBe("INITIATE_CHECKOUT");
  });

  it("recommends ADD_TO_CART when both purchase and IC are below threshold", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 0, InitiateCheckout: 5, AddToCart: 30, ViewContent: 200,
    });
    expect(result.recommended_event).toBe("ADD_TO_CART");
  });

  it("recommends VIEW_CONTENT when only LP_VIEW has sufficient volume", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 0, InitiateCheckout: 0, AddToCart: 10, ViewContent: 100,
    });
    expect(result.recommended_event).toBe("VIEW_CONTENT");
  });

  it("returns null recommended_event when nothing meets threshold", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 1, InitiateCheckout: 2, AddToCart: 5, ViewContent: 30,
    });
    expect(result.recommended_event).toBeNull();
    expect(result.recommended_reason).toMatch(/No event meets/);
  });

  it("returns helpful message when pixel has zero events at all", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 0, InitiateCheckout: 0, AddToCart: 0, ViewContent: 0,
    });
    expect(result.recommended_event).toBeNull();
    expect(result.recommended_reason).toMatch(/No pixel events fired/);
  });

  it("returns full available_events_with_volume list with sufficient flags", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: 15, InitiateCheckout: 5, AddToCart: 30, ViewContent: 200,
    });
    expect(result.available_events_with_volume).toEqual([
      { event: "PURCHASE", events_28d: 15, sufficient: true },
      { event: "INITIATE_CHECKOUT", events_28d: 5, sufficient: false },
      { event: "ADD_TO_CART", events_28d: 30, sufficient: true },
      { event: "VIEW_CONTENT", events_28d: 200, sufficient: true },
    ]);
  });

  it("treats missing event keys as zero volume", () => {
    const result = derivePixelOptimizationOptions({ Purchase: 12 });
    expect(result.recommended_event).toBe("PURCHASE");
    const ic = result.available_events_with_volume.find((e) => e.event === "INITIATE_CHECKOUT");
    expect(ic.events_28d).toBe(0);
    expect(ic.sufficient).toBe(false);
  });

  it("coerces string numerics to integers", () => {
    const result = derivePixelOptimizationOptions({
      Purchase: "15", InitiateCheckout: "5", AddToCart: "30", ViewContent: "200",
    });
    expect(result.recommended_event).toBe("PURCHASE");
    expect(result.available_events_with_volume[0].events_28d).toBe(15);
  });
});
