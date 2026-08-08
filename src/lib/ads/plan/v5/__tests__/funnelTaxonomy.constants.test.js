import { describe, it, expect } from "vitest";
import {
  FUNNEL_TAXONOMY_ID,
  SAAS_FUNNEL_TAXONOMY_ID,
  FUNNEL_TAXONOMY_IDS,
  ALL_BAND_METRICS,
  SAAS_BAND_METRICS,
  EVERY_BAND_METRIC,
  bandMetricsForCreativeMix,
  bandMetricSchema,
  stagesForCreativeMix,
  resolveFunnelTaxonomyId,
  funnelTaxonomy,
} from "../funnelTaxonomy.constants";

const keys = (list) => list.map((m) => m.metric);

describe("saas_signup_v1 catalog", () => {
  it("carries no ecommerce-only metrics", () => {
    const saas = keys(SAAS_BAND_METRICS);
    for (const ecomOnly of ["atc", "purchase", "ic_per_atc", "purchase_per_ic", "aov"]) {
      expect(saas).not.toContain(ecomOnly);
    }
  });

  it("replaces them with signup-funnel equivalents", () => {
    const saas = keys(SAAS_BAND_METRICS);
    for (const metric of ["signup", "paid", "signup_to_paid", "ltv"]) {
      expect(saas).toContain(metric);
    }
  });

  it("shares the top of funnel with ecom verbatim so Tier 1 readers keep working", () => {
    const shared = ["impression", "hook", "click", "lpv", "cpm", "frequency", "hold_rate", "cpc"];
    for (const metric of shared) {
      expect(bandMetricSchema(metric, SAAS_FUNNEL_TAXONOMY_ID))
        .toEqual(bandMetricSchema(metric, FUNNEL_TAXONOMY_ID));
    }
  });

  it("keeps roas keys identical so addSyntheticPlanLevelBands stays funnel-agnostic", () => {
    expect(keys(SAAS_BAND_METRICS)).toContain("roas");
    expect(keys(SAAS_BAND_METRICS)).toContain("margin_adjusted_roas");
  });

  it("does not require a pixel to state lifetime value", () => {
    const ltv = SAAS_BAND_METRICS.find((m) => m.metric === "ltv");
    expect(ltv.requires).toEqual([]);
  });
});

describe("bandMetricsForCreativeMix", () => {
  it("defaults to the ecom catalog when no taxonomy is named", () => {
    expect(bandMetricsForCreativeMix("mixed")).toBe(ALL_BAND_METRICS);
  });

  it("returns the saas catalog when asked for it", () => {
    expect(keys(bandMetricsForCreativeMix("mixed", SAAS_FUNNEL_TAXONOMY_ID))).toContain("signup");
  });

  it("drops video-only metrics for static_only in both taxonomies", () => {
    for (const id of FUNNEL_TAXONOMY_IDS) {
      const staticKeys = keys(bandMetricsForCreativeMix("static_only", id));
      expect(staticKeys).not.toContain("hook");
      expect(staticKeys).not.toContain("hold_rate");
    }
  });

  it("falls back to ecom for an unknown taxonomy rather than returning nothing", () => {
    expect(bandMetricsForCreativeMix("mixed", "not_a_taxonomy")).toBe(ALL_BAND_METRICS);
  });
});

describe("EVERY_BAND_METRIC", () => {
  it("is the deduped union of both catalogs", () => {
    const union = keys(EVERY_BAND_METRIC);
    expect(new Set(union).size).toBe(union.length);
    for (const m of [...keys(ALL_BAND_METRICS), ...keys(SAAS_BAND_METRICS)]) {
      expect(union).toContain(m);
    }
  });
});

describe("stagesForCreativeMix", () => {
  it("ends the ecom funnel on purchase and the saas funnel on paid", () => {
    expect(stagesForCreativeMix("mixed", FUNNEL_TAXONOMY_ID).at(-1)).toBe("purchase");
    expect(stagesForCreativeMix("mixed", SAAS_FUNNEL_TAXONOMY_ID).at(-1)).toBe("paid");
  });

  it("keeps its old single-argument behaviour", () => {
    expect(stagesForCreativeMix("static_only")).not.toContain("hook");
    expect(stagesForCreativeMix("static_only")).toContain("atc");
  });
});

describe("resolveFunnelTaxonomyId", () => {
  it("routes subscription and service products to the signup funnel", () => {
    expect(resolveFunnelTaxonomyId({ productType: "subscription" })).toBe(SAAS_FUNNEL_TAXONOMY_ID);
    expect(resolveFunnelTaxonomyId({ productType: "service" })).toBe(SAAS_FUNNEL_TAXONOMY_ID);
  });

  it("routes physical and digital products to the ecom funnel", () => {
    expect(resolveFunnelTaxonomyId({ productType: "physical_product" })).toBe(FUNNEL_TAXONOMY_ID);
    expect(resolveFunnelTaxonomyId({ productType: "digital_product" })).toBe(FUNNEL_TAXONOMY_ID);
  });

  it("lets an explicit conversion event outrank the product type", () => {
    // A SaaS-industry brand running a genuine one-off sale, and a physical
    // product run as a signup campaign. Both should follow the event.
    expect(resolveFunnelTaxonomyId({ productType: "subscription", conversionEvent: "PURCHASE" }))
      .toBe(FUNNEL_TAXONOMY_ID);
    expect(resolveFunnelTaxonomyId({ productType: "physical_product", conversionEvent: "COMPLETE_REGISTRATION" }))
      .toBe(SAAS_FUNNEL_TAXONOMY_ID);
  });

  it("falls back to business model when the product row has no type", () => {
    expect(resolveFunnelTaxonomyId({ businessModel: "saas" })).toBe(SAAS_FUNNEL_TAXONOMY_ID);
    expect(resolveFunnelTaxonomyId({ businessModel: "product" })).toBe(FUNNEL_TAXONOMY_ID);
  });

  it("defaults to ecom when it knows nothing", () => {
    expect(resolveFunnelTaxonomyId({})).toBe(FUNNEL_TAXONOMY_ID);
    expect(resolveFunnelTaxonomyId()).toBe(FUNNEL_TAXONOMY_ID);
  });
});

describe("funnelTaxonomy", () => {
  it("resolves both ids and defaults unknown ones to ecom", () => {
    expect(funnelTaxonomy(SAAS_FUNNEL_TAXONOMY_ID).id).toBe(SAAS_FUNNEL_TAXONOMY_ID);
    expect(funnelTaxonomy("nope").id).toBe(FUNNEL_TAXONOMY_ID);
  });
});
