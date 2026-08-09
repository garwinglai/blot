import { describe, it, expect } from "vitest";
import { buildCampaignPicker, toPickerCampaign } from "../buildCampaignPicker";
import { CAMPAIGN_PICKER_PAGE_SIZE } from "@/constants/campaignPicker";

const makeCampaigns = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    name: `Campaign ${i}`,
    status: "Paused",
    objective: "Sales",
    insights: { spend: 400, impressions: 3 },
  }));

describe("buildCampaignPicker", () => {
  it("sends one page and reports the real total when there are more", () => {
    const payload = buildCampaignPicker(makeCampaigns(214), { adAccountId: "act_1" });
    expect(payload.campaigns).toHaveLength(CAMPAIGN_PICKER_PAGE_SIZE);
    expect(payload.total_count).toBe(214);
    expect(payload.has_more).toBe(true);
    expect(payload.ad_account_id).toBe("act_1");
  });

  it("does not claim more when the whole list fits in a page", () => {
    const payload = buildCampaignPicker(makeCampaigns(6));
    expect(payload.campaigns).toHaveLength(6);
    expect(payload.total_count).toBe(6);
    expect(payload.has_more).toBe(false);
    expect(payload).not.toHaveProperty("ad_account_id");
  });

  it("keeps a real zero spend so the picker can show $0.00", () => {
    const [row] = buildCampaignPicker([
      { id: "c0", name: "Never delivered", status: "Paused", insights: { spend: 0, impressions: 0 } },
    ]).campaigns;
    expect(row.spend).toBe(0);
    expect(row.impressions).toBe(0);
  });

  it("reads the transformed camelCase daily budget", () => {
    expect(toPickerCampaign({ id: "c0", name: "A", dailyBudget: 2000 }).daily_budget).toBe(2000);
    expect(toPickerCampaign({ id: "c0", name: "A", daily_budget: 1000 }).daily_budget).toBe(1000);
    expect(toPickerCampaign({ id: "c0", name: "A" }).daily_budget).toBeNull();
  });

  it("falls back to the raw Meta status field", () => {
    expect(toPickerCampaign({ id: "c0", name: "A", effective_status: "ARCHIVED" }).status)
      .toBe("ARCHIVED");
  });
});
