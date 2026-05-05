import { describe, it, expect, vi } from "vitest";
import { prefillPlanFields } from "../prefillPlanFields";

// Mock dependencies that do network calls or complex computations
vi.mock("@/playbooks/objectivePlacementPlaybook", () => ({
  inferUserGoal: () => "sales",
  recommendObjective: () => ({ metaObjective: "OUTCOME_SALES", userFacingReason: null }),
  EVENT_NAMES: {
    OUTCOME_SALES: "sales",
    OUTCOME_LEADS: "leads",
    OUTCOME_TRAFFIC: "clicks",
    OUTCOME_AWARENESS: "impressions (x1000)",
    OUTCOME_ENGAGEMENT: "engagements",
  },
}));
vi.mock("@/playbooks/businessModelMap", () => ({
  inferBusinessModel: () => "product",
}));

describe("prefillPlanFields", () => {
  const baseBrandKit = { business_name: "TestBrand", website_url: "https://test.com" };

  describe("image_status", () => {
    it("counts ready and needs_work from imageStatus", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        products: {
          imageStatus: { a: "ready", b: "needs_work", c: "ready", d: "needs_work" },
          imageUrls: [],
          productGroups: [],
        },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.image_status).toEqual({ ready: 2, needs_work: 2 });
    });

    it("defaults to zero counts when imageStatus is missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.image_status).toEqual({ ready: 0, needs_work: 0 });
    });

    it("defaults to zero counts when products answer is missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.image_status).toEqual({ ready: 0, needs_work: 0 });
    });
  });

  describe("product_name", () => {
    it("uses productName from answers when present", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { productName: "Coffee Mug", imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.product_name).toBe("Coffee Mug");
    });

    it("falls back to brandKit business_name", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.product_name).toBe("TestBrand");
    });

    it("falls back to 'Product' when both are missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, {});
      expect(result.product_name).toBe("Product");
    });
  });

  describe("existing behavior preserved", () => {
    it("returns correct budget fields from daily budget", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 10000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.budget_cents).toBe(10000);
      expect(result.budget_period).toBe("daily");
      expect(result.schedule.duration_days).toBe(14);
    });

    it("returns landing_page from answers", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        landing_page: { label: "https://shop.com/product" },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.landing_page).toBe("https://shop.com/product");
    });

    it("returns landing_page from brandKit when answers missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.landing_page).toBe("https://test.com");
    });
  });

  describe("aov_cents and predictions", () => {
    const brandKitWithBenchmarks = {
      ...baseBrandKit,
      industry_benchmarks: {
        cpm_low_cents: 1000,
        cpm_high_cents: 2000,
        ctr_pct: 1.8,
        conversion_rate_pct: 1.6,
      },
    };

    it("returns aov_cents from selected product price", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        product_details: {
          products: [{ price_cents: 5000, margin_percent: 50 }],
          averageMargin: 50,
        },
      };
      const result = prefillPlanFields(answers, brandKitWithBenchmarks);
      expect(result.aov_cents).toBe(5000);
    });

    it("averages aov_cents across multiple selected products", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        product_details: {
          products: [
            { price_cents: 4000, margin_percent: 50 },
            { price_cents: 6000, margin_percent: 50 },
          ],
          averageMargin: 50,
        },
      };
      const result = prefillPlanFields(answers, brandKitWithBenchmarks);
      expect(result.aov_cents).toBe(5000);
    });

    it("returns null aov_cents when no products selected (no Shopify fallback)", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      // Brand kit has aov_cents but it should NOT be used
      const brandKit = { ...brandKitWithBenchmarks, aov_cents: 9999 };
      const result = prefillPlanFields(answers, brandKit);
      expect(result.aov_cents).toBeNull();
    });

    it("computes predictions when aov, margin, and benchmarks are all available", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        product_details: {
          products: [{ price_cents: 5000, margin_percent: 50 }],
          averageMargin: 50,
        },
      };
      const result = prefillPlanFields(answers, brandKitWithBenchmarks);
      expect(result.predictions).not.toBeNull();
      expect(result.predictions.verdict).toMatch(/green|amber|red/);
      expect(result.predictions.breakEvenRoas).toBe(2.0); // 100 / 50
      expect(result.predictions.totalSpendCents).toBe(70000); // 5000 × 14
    });

    it("returns null predictions when aov is missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, brandKitWithBenchmarks);
      expect(result.predictions).toBeNull();
    });

    it("returns null predictions when industry benchmarks are missing", () => {
      const answers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        product_details: {
          products: [{ price_cents: 5000, margin_percent: 50 }],
          averageMargin: 50,
        },
      };
      const result = prefillPlanFields(answers, baseBrandKit); // no industry_benchmarks
      expect(result.predictions).toBeNull();
    });

    describe("aovOverride (per-plan past Meta AOV)", () => {
      const overrideAnswers = {
        objective: "OUTCOME_SALES",
        budget: { dailyCents: 5000, durationDays: 14 },
        product_details: {
          products: [{ id: "p1", name: "Candle", price_cents: 4500, margin_percent: 55 }],
          averageMargin: 55,
        },
      };
      const override = {
        cents: 7300,
        sample: 47,
        window_days: 90,
        synced_at: "2026-05-04T20:00:00.000Z",
        campaign_id: "120210000000000000",
        campaign_name: "Spring Sale 2026",
      };

      it("aov_cents resolves to override when supplied", () => {
        const result = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks, {
          aovOverride: override,
        });
        expect(result.aov_cents).toBe(7300);
      });

      it("aov_cents falls back to product price when override absent", () => {
        const result = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks);
        expect(result.aov_cents).toBe(4500);
      });

      it("predictions reflect override AOV (higher break-even, higher revenue)", () => {
        const withOverride = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks, {
          aovOverride: override,
        });
        const withoutOverride = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks);
        // Higher AOV → higher break-even CPA AND higher projected revenue.
        expect(withOverride.predictions.breakEvenCpaCents).toBeGreaterThan(
          withoutOverride.predictions.breakEvenCpaCents
        );
        expect(withOverride.predictions.projectedRevenueCents).toBeGreaterThan(
          withoutOverride.predictions.projectedRevenueCents
        );
      });

      it("v5 source_inputs_snapshot.aov_provenance carries past_meta_campaign metadata", () => {
        const result = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks, {
          aovOverride: override,
        });
        const snapshot = result.source_inputs_snapshot;
        expect(snapshot.aov_cents).toBe(7300);
        expect(snapshot.aov_provenance).toEqual({
          source: "past_meta_campaign",
          campaign_id: "120210000000000000",
          campaign_name: "Spring Sale 2026",
          sample: 47,
          window_days: 90,
          synced_at: "2026-05-04T20:00:00.000Z",
        });
      });

      it("v5 source_inputs_snapshot.aov_provenance defaults to product_price when no override", () => {
        const result = prefillPlanFields(overrideAnswers, brandKitWithBenchmarks);
        expect(result.source_inputs_snapshot.aov_provenance).toEqual({ source: "product_price" });
      });
    });
  });

  describe("calibrated metrics fallback chain", () => {
    const validAnswers = {
      objective: "OUTCOME_SALES",
      budget: { dailyCents: 5000, durationDays: 14 },
      product_details: {
        products: [{ price_cents: 5000, margin_percent: 50 }],
        averageMargin: 50,
      },
    };
    const industryBenchmarks = {
      cpm_low_cents: 1000,
      cpm_high_cents: 2000,
      ctr_pct: 1.8,
      conversion_rate_pct: 1.6,
    };
    // Note: the inferUserGoal mock returns "sales" → metaObjective = OUTCOME_SALES.
    // Calibrated metrics must have a matching objective field to be used.
    // total_events drives the Bayesian half-point — high events = past dominates.
    const calibratedFromPlan = {
      meta_cpm_cents: 1200,
      meta_ctr_pct: 2.5,
      meta_cvr_pct: 3.0,
      objective: "OUTCOME_SALES",
      source: "past_campaigns",
      total_events: 500, // way past the 50 half-point → ~91% past weight
    };

    it("uses plan-specific calibrated metrics when objective matches AND has enough events", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: calibratedFromPlan,
      });
      // 500 events → effective weight ~0.91 → "past_campaigns" label
      expect(result.metrics_source).toBe("past_campaigns");
      expect(result.predictions).not.toBeNull();
    });

    it("blends past with industry when sample is small (Bayesian half-point)", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: { ...calibratedFromPlan, total_events: 25 },
      });
      // 25 events → effective weight ~0.33 → "blend" label
      expect(result.metrics_source).toBe("blend");
    });

    it("falls back to industry when past data has near-zero events", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: { ...calibratedFromPlan, total_events: 2 },
      });
      // 2 events → effective weight ~0.04 → "industry_benchmark" label (below 0.1 threshold)
      expect(result.metrics_source).toBe("industry_benchmark");
    });

    it("ignores calibrated metrics when objective does NOT match", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: {
          ...calibratedFromPlan,
          objective: "OUTCOME_TRAFFIC", // mismatch
        },
      });
      expect(result.metrics_source).toBe("industry_benchmark");
    });

    it("ignores calibrated metrics with no objective field (legacy untagged data)", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: {
          meta_cpm_cents: 1200,
          meta_ctr_pct: 2.5,
          meta_cvr_pct: 3.0,
          source: "past_campaigns",
          total_events: 500,
          // no objective field — old row from before the strict-matching fix
        },
      });
      expect(result.metrics_source).toBe("industry_benchmark");
    });

    it("ignores brandKit.calibrated_metrics — no cross-product fallback", () => {
      // brandKit.calibrated_metrics exists from a prior product but should NOT
      // be used. New plans without their own calibration fall through to industry.
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
        calibrated_metrics: {
          meta_cpm_cents: 9999, // wildly different — would change verdict if used
          meta_ctr_pct: 0.1,
          meta_cvr_pct: 0.1,
          source: "past_campaigns",
        },
      };
      const result = prefillPlanFields(validAnswers, brandKit);
      // Should fall through to industry, NOT use the brand-level calibration
      expect(result.metrics_source).toBe("industry_benchmark");
    });

    it("falls back to industry benchmarks when no calibration is passed", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit);
      expect(result.metrics_source).toBe("industry_benchmark");
    });

    it("returns metrics_source 'none' when nothing is available", () => {
      const result = prefillPlanFields(validAnswers, baseBrandKit);
      expect(result.metrics_source).toBe("none");
      expect(result.predictions).toBeNull();
    });

    it("treats calibrated metrics with all-null fields as missing", () => {
      const brandKit = {
        ...baseBrandKit,
        industry_benchmarks: industryBenchmarks,
      };
      const result = prefillPlanFields(validAnswers, brandKit, {
        calibratedMetrics: { meta_cpm_cents: null, meta_ctr_pct: null, meta_cvr_pct: null },
      });
      // Should fall through to industry, not get stuck on the empty object
      expect(result.metrics_source).toBe("industry_benchmark");
    });
  });

  describe("product learnings integration (Phase 4C)", () => {
    const brandKitWithBenchmarks = {
      ...baseBrandKit,
      industry_benchmarks: {
        cpm_low_cents: 1000,
        cpm_high_cents: 2000,
        ctr_pct: 1.8,
        conversion_rate_pct: 1.6,
      },
    };
    const baseAnswers = {
      objective: "OUTCOME_SALES",
      budget: { dailyCents: 5000, durationDays: 14, totalBudgetCents: 70000, budgetType: "lifetime" },
      product_details: {
        products: [{ id: "p1", name: "Test", price_cents: 5000, margin_percent: 50 }],
        averageMargin: 50,
      },
      products: { imageUrls: [], productGroups: [] },
    };

    it("no learnings → all learning-derived fields are null/empty", () => {
      const result = prefillPlanFields(baseAnswers, brandKitWithBenchmarks, {});
      expect(result.expected_cpa_cents).toBeNull();
      expect(result.expected_cpa_confidence).toBeNull();
      expect(result.suggested_angle).toBeNull();
      expect(result.audience_priorities).toEqual([]);
      expect(result.learning_summary).toBeNull();
    });

    it("2 SUCCESS learnings → expected CPA blended, confidence computed", () => {
      const pastLearnings = [
        {
          blot_assessment: "complete",
          winning_angles: ["benefit"],
          losing_angles: [],
          variance: { cpa_pct: 10 },
          actual_metrics: { cpa_cents: 2000, conversions: 60, learning_status: "SUCCESS" },
        },
        {
          blot_assessment: "complete",
          winning_angles: ["benefit"],
          losing_angles: [],
          variance: { cpa_pct: 5 },
          actual_metrics: { cpa_cents: 2400, conversions: 40, learning_status: "SUCCESS" },
        },
      ];
      const result = prefillPlanFields(baseAnswers, brandKitWithBenchmarks, { pastLearnings });
      expect(result.expected_cpa_cents).toBeGreaterThan(0);
      expect(result.suggested_angle).toBe("benefit");
      expect(result.learning_summary.campaign_count).toBe(2);
      expect(result.learning_summary.cost_label).toBe("CPA");
    });

    it("audience_priorities flows into audienceConfig.preferredAudienceType", () => {
      const pastLearnings = [
        {
          blot_assessment: "complete",
          winning_angles: ["benefit"],
          variance: { cpa_pct: 10 },
          actual_metrics: { cpa_cents: 2000, conversions: 40, learning_status: "SUCCESS" },
          audience_insights: {
            winning_audiences: [
              { audience_type: "lookalike", cpa_cents: 2000, conversions: 30 },
            ],
            losing_audiences: [],
          },
        },
      ];
      const result = prefillPlanFields(baseAnswers, brandKitWithBenchmarks, { pastLearnings });
      expect(result.audience_config.preferredAudienceType).toBe("lookalike");
      expect(result.audience_priorities[0].audience_type).toBe("lookalike");
    });
  });
});
