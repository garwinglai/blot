/**
 * The same commit step starts a new ad set when Blot names one: the card stays anchored to the
 * ad set it copies, and carries the approved budget in cents.
 */
import { describe, it, expect, vi } from "vitest";

const { resolveAssetMedia } = vi.hoisted(() => ({ resolveAssetMedia: vi.fn() }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetMedia }));

import { createProposeCreativeTool, newAdSetFields } from "../proposeCreative";

const ctx = { hasCampaignContext: true, supabase: {}, userId: "u1", conversationId: "c1" };
const run = (args) => createProposeCreativeTool(ctx).execute({
  ad_set_id: "as_1", ad_set_name: "Broad US", message: "Body copy", reason: "the winner is tiring and this angle needs its own read",
  video_asset_id: "vid1", headline: "See it", ...args,
});

describe("propose_creative — a new angle in its own ad set", () => {
  resolveAssetMedia.mockResolvedValue({ vid1: { url: "https://cdn/clip.mp4", isVideo: true } });

  it("turns the card into a new ad set anchored to the one it copies", async () => {
    const out = JSON.parse(await run({ new_ad_set_name: "Broad US | Before-after", new_ad_set_daily_budget: 60 }));
    expect(out.pending_action.payload).toMatchObject({
      action_type: "add_adset_with_creative",
      entity_type: "adset",
      entity_id: "as_1",
      entity_name: "Broad US",
      new_adset_name: "Broad US | Before-after",
      new_daily_budget_cents: 6000,
    });
    expect(out.pending_action.payload.warnings[0].headline).toMatch(/new ad set starts/i);
  });

  it("stays an ordinary added ad without a new ad set name", async () => {
    const out = JSON.parse(await run({}));
    expect(out.pending_action.payload.action_type).toBe("add_creative");
    expect(out.pending_action.payload.new_adset_name).toBeUndefined();
  });
});

describe("newAdSetFields", () => {
  it("leaves the budget off when the campaign holds it", () => {
    expect(newAdSetFields("Test", undefined)).toEqual({ new_adset_name: "Test" });
  });
  it("is nothing without a name", () => {
    expect(newAdSetFields("  ", 50)).toBeNull();
  });
});
