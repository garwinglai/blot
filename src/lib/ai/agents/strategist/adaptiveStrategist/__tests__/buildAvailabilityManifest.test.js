import { describe, it, expect } from "vitest";
import { buildAvailabilityManifest } from "../buildAvailabilityManifest";

const FULL = {
  business: {
    aov_cents: 4500,
    margin_pct: 55,
    has_cohort: true,
    products: [{ id: "p1" }],
    brand_kit: { voice: "warm, plain-spoken", value_props: ["sustainable"] },
  },
  meta: { connected: true, ad_account_id: "act_1", pixel_id: "px_1", pixels: [{ id: "px_1" }] },
  snapshot_at: "2026-06-01T00:00:00.000Z",
};

describe("buildAvailabilityManifest", () => {
  it("marks every dimension present for a fully-loaded snapshot", () => {
    const m = buildAvailabilityManifest(FULL, { asOf: "2026-06-02T00:00:00.000Z" });
    expect(m.brand_voice).toBe("present");
    expect(m.products).toBe("present");
    expect(m.product_economics).toBe("present");
    expect(m.past_customers).toBe("present");
    expect(m.meta_connection).toBe("present");
    expect(m.pixel).toBe("present");
    expect(m.snapshot_age_days).toBe(1);
    expect(m.stale).toBe(false);
  });

  it("marks everything absent for an empty/new-user snapshot (no false 'present')", () => {
    const m = buildAvailabilityManifest({}, { asOf: "2026-06-02T00:00:00.000Z" });
    expect(m).toMatchObject({
      brand_voice: "absent",
      products: "absent",
      product_economics: "absent",
      past_customers: "absent",
      meta_connection: "absent",
      pixel: "absent",
      snapshot_age_days: null,
      stale: false,
    });
  });

  it("null/undefined snapshot does not throw", () => {
    expect(() => buildAvailabilityManifest(null)).not.toThrow();
    expect(() => buildAvailabilityManifest(undefined)).not.toThrow();
  });

  it("economics needs BOTH aov and margin > 0", () => {
    expect(buildAvailabilityManifest({ business: { aov_cents: 4500, margin_pct: 0 } }).product_economics).toBe("absent");
    expect(buildAvailabilityManifest({ business: { aov_cents: 0, margin_pct: 55 } }).product_economics).toBe("absent");
    expect(buildAvailabilityManifest({ business: { aov_cents: 4500, margin_pct: 55 } }).product_economics).toBe("present");
  });

  it("brand_voice present from description alone", () => {
    expect(buildAvailabilityManifest({ business: { brand_kit: { description: "we sell candles" } } }).brand_voice).toBe("present");
  });

  it("pixel present from pixels[] even without pixel_id", () => {
    expect(buildAvailabilityManifest({ meta: { pixels: [{ id: "x" }] } }).pixel).toBe("present");
  });

  it("flags stale when the snapshot is older than a week", () => {
    const m = buildAvailabilityManifest(
      { snapshot_at: "2026-06-01T00:00:00.000Z" },
      { asOf: "2026-06-10T00:00:00.000Z" },
    );
    expect(m.snapshot_age_days).toBe(9);
    expect(m.stale).toBe(true);
  });
});
