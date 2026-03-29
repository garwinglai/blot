import { describe, it, expect, vi } from "vitest";

// Mock the Meta API write services
vi.mock("@/services/meta/ads/write", () => ({
  updateAd: vi.fn().mockResolvedValue({ success: true }),
  copyAd: vi.fn().mockResolvedValue({ copiedAdId: "new_ad_123" }),
}));
vi.mock("@/services/meta/adsets/write", () => ({
  updateAdSet: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/services/meta/campaigns/write", () => ({
  updateCampaign: vi.fn().mockResolvedValue({ success: true }),
}));

import { runLifecycleAction } from "../runLifecycleAction";
import { updateAd, copyAd } from "@/services/meta/ads/write";
import { updateAdSet } from "@/services/meta/adsets/write";
import { updateCampaign } from "@/services/meta/campaigns/write";

const TOKEN = "test_access_token";

describe("runLifecycleAction", () => {
  it("kill_ad calls updateAd with PAUSED status", async () => {
    const action = { action_type: "kill_ad", entity_id: "ad_123", campaign_id: "c1" };
    const result = await runLifecycleAction(action, TOKEN);

    expect(updateAd).toHaveBeenCalledWith(TOKEN, "ad_123", { status: "PAUSED" });
    expect(result.success).toBe(true);
  });

  it("kill_adset calls updateAdSet with PAUSED status", async () => {
    const action = { action_type: "kill_adset", entity_id: "adset_123", campaign_id: "c1" };
    const result = await runLifecycleAction(action, TOKEN);

    expect(updateAdSet).toHaveBeenCalledWith(TOKEN, "adset_123", { status: "PAUSED" });
    expect(result.success).toBe(true);
  });

  it("scale_budget calls updateCampaign with new daily budget", async () => {
    const action = {
      action_type: "scale_budget", entity_id: "c1", campaign_id: "c1",
      proposed_value: { budget: "5000" },
    };
    const result = await runLifecycleAction(action, TOKEN);

    expect(updateCampaign).toHaveBeenCalledWith(TOKEN, "c1", { dailyBudget: "5000" });
    expect(result.success).toBe(true);
  });

  it("scale_budget throws if no budget in proposed_value", async () => {
    const action = { action_type: "scale_budget", entity_id: "c1", campaign_id: "c1", proposed_value: {} };
    await expect(runLifecycleAction(action, TOKEN)).rejects.toThrow("No budget value");
  });

  it("promote_winner calls copyAd with target adset", async () => {
    const action = {
      action_type: "promote_winner", entity_id: "ad_winner",
      campaign_id: "c1", proposed_value: { target_adset_id: "scaling_adset" },
    };
    const result = await runLifecycleAction(action, TOKEN);

    expect(copyAd).toHaveBeenCalledWith(TOKEN, "ad_winner", { adsetId: "scaling_adset" });
    expect(result.success).toBe(true);
  });

  it("promote_winner throws if no target_adset_id", async () => {
    const action = { action_type: "promote_winner", entity_id: "ad_1", campaign_id: "c1", proposed_value: {} };
    await expect(runLifecycleAction(action, TOKEN)).rejects.toThrow("No target_adset_id");
  });

  it("refresh_creative returns creative brief without calling Meta", async () => {
    const brief = { angles: ["benefit", "social_proof"] };
    const action = { action_type: "refresh_creative", entity_id: "c1", campaign_id: "c1", proposed_value: brief };
    const result = await runLifecycleAction(action, TOKEN);

    expect(result.success).toBe(true);
    expect(result.meta_response).toBeNull();
    expect(result.creative_brief).toEqual(brief);
  });

  it("throws for unknown action type", async () => {
    const action = { action_type: "unknown_action", entity_id: "x", campaign_id: "c1" };
    await expect(runLifecycleAction(action, TOKEN)).rejects.toThrow("Unknown action type");
  });
});
