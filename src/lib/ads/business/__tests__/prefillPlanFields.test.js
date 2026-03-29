import { describe, it, expect, vi } from "vitest";
import { prefillPlanFields } from "../prefillPlanFields";

// Mock dependencies that do network calls or complex computations
vi.mock("@/playbooks/objectivePlacementPlaybook", () => ({
  inferUserGoal: () => "sales",
  recommendObjective: () => ({ metaObjective: "OUTCOME_SALES", userFacingReason: null }),
}));
vi.mock("@/playbooks/businessModelMap", () => ({
  inferBusinessModel: () => "product",
}));

describe("prefillPlanFields", () => {
  const baseBrandKit = { business_name: "TestBrand", website_url: "https://test.com" };

  describe("image_status", () => {
    it("counts ready and needs_work from imageStatus", () => {
      const answers = {
        goal: { label: "Drive online sales", objectiveKey: "OUTCOME_SALES" },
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
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.image_status).toEqual({ ready: 0, needs_work: 0 });
    });

    it("defaults to zero counts when products answer is missing", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.image_status).toEqual({ ready: 0, needs_work: 0 });
    });
  });

  describe("product_name", () => {
    it("uses productName from answers when present", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { productName: "Coffee Mug", imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.product_name).toBe("Coffee Mug");
    });

    it("falls back to brandKit business_name", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
        products: { imageUrls: [], productGroups: [] },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.product_name).toBe("TestBrand");
    });

    it("falls back to 'Product' when both are missing", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, {});
      expect(result.product_name).toBe("Product");
    });
  });

  describe("existing behavior preserved", () => {
    it("returns correct budget fields from daily budget", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 10000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.budget_cents).toBe(10000);
      expect(result.budget_period).toBe("daily");
      expect(result.schedule.duration_days).toBe(14);
    });

    it("returns landing_page from answers", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
        landing_page: { label: "https://shop.com/product" },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.landing_page).toBe("https://shop.com/product");
    });

    it("returns landing_page from brandKit when answers missing", () => {
      const answers = {
        goal: { label: "Drive online sales" },
        budget: { dailyCents: 5000, durationDays: 14 },
      };
      const result = prefillPlanFields(answers, baseBrandKit);
      expect(result.landing_page).toBe("https://test.com");
    });
  });
});
