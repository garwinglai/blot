import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveAovOverrideForPlan } from "../resolveAovOverrideForPlan";

const VALID_REQUEST = {
  optIn: true,
  campaignId: "120210000000000000",
  campaignName: "Spring Sale 2026",
};

const VALID_INTEGRATION = { access_token: "EAAtest" };

const VALID_RESULT = {
  cents: 7300,
  sample: 47,
  window_days: 90,
  synced_at: "2026-05-04T20:00:00.000Z",
};

let computeCampaignAov;

beforeEach(() => {
  computeCampaignAov = vi.fn().mockResolvedValue(VALID_RESULT);
});

describe("resolveAovOverrideForPlan", () => {
  describe("happy path", () => {
    it("returns override when all gates pass", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toEqual({
        cents: 7300,
        sample: 47,
        window_days: 90,
        synced_at: "2026-05-04T20:00:00.000Z",
        campaign_id: "120210000000000000",
        campaign_name: "Spring Sale 2026",
      });
      expect(computeCampaignAov).toHaveBeenCalledWith("EAAtest", "120210000000000000", 90);
    });

    it("falls back to campaign_id when campaignName missing", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: { optIn: true, campaignId: "12345" },
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out.campaign_name).toBe("12345");
    });

    it("respects custom windowDays", async () => {
      await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
        windowDays: 30,
      });
      expect(computeCampaignAov).toHaveBeenCalledWith("EAAtest", "120210000000000000", 30);
    });
  });

  describe("opt-in gate", () => {
    it("returns null when overrideRequest is null", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: null,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });

    it("returns null when optIn is false", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: { ...VALID_REQUEST, optIn: false },
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });

    it("returns null when campaignId is missing", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: { optIn: true },
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });
  });

  describe("objective gate", () => {
    it("returns null for OUTCOME_LEADS (purchase action_values are Sales-only)", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_LEADS",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });

    it("returns null for OUTCOME_TRAFFIC", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_TRAFFIC",
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });

    it("returns null when objective is missing", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });
  });

  describe("integration gate", () => {
    it("returns null when integration is null (no Meta connection)", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: null,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });

    it("returns null when access_token is missing", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: { access_token: null, ad_account_id: "act_123" },
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
      expect(computeCampaignAov).not.toHaveBeenCalled();
    });
  });

  describe("sample-size gate", () => {
    it("returns null when sample < 20 (default floor)", async () => {
      computeCampaignAov.mockResolvedValueOnce({ ...VALID_RESULT, sample: 19 });
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });

    it("accepts when sample == 20 (boundary)", async () => {
      computeCampaignAov.mockResolvedValueOnce({ ...VALID_RESULT, sample: 20 });
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).not.toBeNull();
      expect(out.sample).toBe(20);
    });

    it("respects custom minSample threshold", async () => {
      computeCampaignAov.mockResolvedValueOnce({ ...VALID_RESULT, sample: 5 });
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
        minSample: 5,
      });
      expect(out).not.toBeNull();
    });
  });

  describe("fetch failure modes", () => {
    it("returns null when computeCampaignAov returns null (no purchase data)", async () => {
      computeCampaignAov.mockResolvedValueOnce(null);
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });

    it("returns null when result has zero cents", async () => {
      computeCampaignAov.mockResolvedValueOnce({ ...VALID_RESULT, cents: 0 });
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });

    it("returns null when computeCampaignAov throws (defense in depth)", async () => {
      computeCampaignAov.mockRejectedValueOnce(new Error("token expired"));
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toBeNull();
    });
  });

  describe("payload field-name contract (catches drift)", () => {
    // These assertions lock in the field shape that buildSalesPlan reads, so a
    // rename in one layer without the other gets caught here.
    it("emits campaign_id (snake_case) for buildSalesPlan provenance", async () => {
      const out = await resolveAovOverrideForPlan({
        overrideRequest: VALID_REQUEST,
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).toHaveProperty("campaign_id");
      expect(out).toHaveProperty("campaign_name");
      expect(out).toHaveProperty("cents");
      expect(out).toHaveProperty("sample");
      expect(out).toHaveProperty("window_days");
      expect(out).toHaveProperty("synced_at");
    });

    it("reads camelCase optIn/campaignId/campaignName from intake payload", async () => {
      // Intake-side payload uses camelCase (CampaignSelector → answers.historical_data.aovOverride).
      // This test will fail if the helper accidentally starts looking for snake_case fields.
      const out = await resolveAovOverrideForPlan({
        overrideRequest: { optIn: true, campaignId: "abc", campaignName: "Test" },
        integration: VALID_INTEGRATION,
        objective: "OUTCOME_SALES",
        computeCampaignAov,
      });
      expect(out).not.toBeNull();
    });
  });
});
