import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../insights", () => ({
  getInsightsWithBreakdowns: vi.fn(),
  ACTION_TYPES: {
    PURCHASE: "purchase",
    OMNI_PURCHASE: "omni_purchase",
  },
}));

import { computeCampaignAov } from "../aovFromActionValues";
import { getInsightsWithBreakdowns } from "../insights";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("computeCampaignAov", () => {
  describe("input validation", () => {
    it("returns null without accessToken", async () => {
      const result = await computeCampaignAov(null, "12345");
      expect(result).toBeNull();
      expect(getInsightsWithBreakdowns).not.toHaveBeenCalled();
    });

    it("returns null without campaignId", async () => {
      const result = await computeCampaignAov("token", null);
      expect(result).toBeNull();
      expect(getInsightsWithBreakdowns).not.toHaveBeenCalled();
    });
  });

  describe("happy path — sums omni_purchase action_values", () => {
    it("computes AOV = totalValue / totalCount across rows", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [{ action_type: "omni_purchase", value: "10" }],
            actionValues: [{ action_type: "omni_purchase", value: "500" }],
          },
          {
            actions: [{ action_type: "omni_purchase", value: "5" }],
            actionValues: [{ action_type: "omni_purchase", value: "300" }],
          },
        ],
      });

      const result = await computeCampaignAov("token", "12345");
      // total: $800 / 15 purchases = $53.33 → 5333 cents
      expect(result).toEqual({
        cents: 5333,
        sample: 15,
        window_days: 90,
        synced_at: expect.any(String),
      });
    });

    it("respects custom windowDays argument", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [{ action_type: "omni_purchase", value: "1" }],
            actionValues: [{ action_type: "omni_purchase", value: "100" }],
          },
        ],
      });

      const result = await computeCampaignAov("token", "12345", 30);
      expect(result.window_days).toBe(30);
    });

    it("falls back to raw.actions / raw.action_values when camelCase fields absent", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            raw: {
              actions: [{ action_type: "omni_purchase", value: "8" }],
              action_values: [{ action_type: "omni_purchase", value: "400" }],
            },
          },
        ],
      });

      const result = await computeCampaignAov("token", "12345");
      expect(result.cents).toBe(5000); // 400/8 = 50 → 5000 cents
      expect(result.sample).toBe(8);
    });
  });

  describe("purchase entry preference", () => {
    it("prefers omni_purchase over plain purchase when both present", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [
              { action_type: "purchase", value: "5" },
              { action_type: "omni_purchase", value: "10" },
            ],
            actionValues: [
              { action_type: "purchase", value: "200" },
              { action_type: "omni_purchase", value: "500" },
            ],
          },
        ],
      });

      const result = await computeCampaignAov("token", "12345");
      // Uses omni_purchase: $500 / 10 = $50
      expect(result.cents).toBe(5000);
      expect(result.sample).toBe(10);
    });

    it("falls back to purchase when omni_purchase is absent", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [{ action_type: "purchase", value: "5" }],
            actionValues: [{ action_type: "purchase", value: "200" }],
          },
        ],
      });

      const result = await computeCampaignAov("token", "12345");
      expect(result.cents).toBe(4000); // 200/5 = 40
    });
  });

  describe("null cases", () => {
    it("returns null when totalCount is zero", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({ data: [] });
      const result = await computeCampaignAov("token", "12345");
      expect(result).toBeNull();
    });

    it("returns null when no purchase action exists in any row", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [{ action_type: "link_click", value: "1000" }],
            actionValues: [],
          },
        ],
      });
      const result = await computeCampaignAov("token", "12345");
      expect(result).toBeNull();
    });

    it("returns null when totalValue is zero (free orders edge case)", async () => {
      getInsightsWithBreakdowns.mockResolvedValueOnce({
        data: [
          {
            actions: [{ action_type: "omni_purchase", value: "5" }],
            actionValues: [{ action_type: "omni_purchase", value: "0" }],
          },
        ],
      });
      const result = await computeCampaignAov("token", "12345");
      expect(result).toBeNull();
    });

    it("returns null on insights fetch failure (network/auth)", async () => {
      getInsightsWithBreakdowns.mockRejectedValueOnce(new Error("token expired"));
      const result = await computeCampaignAov("token", "12345");
      expect(result).toBeNull();
    });
  });
});
