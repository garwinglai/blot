import { describe, it, expect, vi } from "vitest";
import { turnShape } from "../turnShape";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { ONE_BLOT_TIER } from "../../oneBlot/oneBlot";

vi.mock("@/lib/ads/campaignFlow/mergeConversationKey", () => ({ mergeConversationKey: vi.fn(async () => ({})) }));
const { mergeConversationKey } = await import("@/lib/ads/campaignFlow/mergeConversationKey");
const { setupActionTools } = await import("../../tools/campaignSetupActions");

// What a turn is comes from what is on screen, never a guess about the message (step 5, 2026-10-31).
describe("turnShape", () => {
  it("reads a live campaign at the deepest effort", () => {
    expect(turnShape({ hasCampaignContext: true })).toEqual({ situation: "live", mode: "analyze", tier: EFFORT_TIERS.DEEP });
  });

  // The classifier's "analyze" caught drafts too, and bought Opus at max effort on every draft turn.
  it("treats a Blot draft on a pinned campaign as a draft, at medium effort", () => {
    expect(turnShape({ hasCampaignContext: true, draftOpen: true })).toEqual({ situation: "draft", mode: "plan", tier: EFFORT_TIERS.MID });
    expect(turnShape({ draftOpen: true, adFocused: true }).mode).toBe("build");
  });

  it("builds a campaign at the tier campaignRun gives it", () => {
    expect(turnShape({ building: true, buildTier: EFFORT_TIERS.MID })).toEqual({ situation: "building", mode: "plan", tier: EFFORT_TIERS.MID });
    expect(turnShape({ building: true }).tier).toBe(EFFORT_TIERS.HIGH);
  });

  it("is plain chat otherwise", () => {
    expect(turnShape({})).toEqual({ situation: "chat", mode: "converse", tier: ONE_BLOT_TIER });
  });
});

describe("campaign_setup start", () => {
  it("starts a campaign the way the + Campaign button does", async () => {
    const ctx = { conversation: { metadata: {} }, campaignSetup: { productId: "p1" } };
    const out = await setupActionTools(ctx).start.execute({});
    expect(out.started).toBe(true);
    expect(mergeConversationKey).toHaveBeenCalledWith(expect.objectContaining({ key: "build_method" }));
    expect(mergeConversationKey.mock.calls[0][0].mutate(null)).toMatchObject({ choice: "blot" });
    expect(ctx.building).toBe(true);
  });

  it("offers a new chat when a plan or a campaign is already in play", async () => {
    for (const ctx of [{ planId: "p" }, { hasCampaignContext: true }]) {
      const out = await setupActionTools({ ...ctx, campaignSetup: { productTitle: "Switch" } }).start.execute({});
      expect(out).toMatchObject({ suggest_new_chat: true, detected_product: "Switch" });
      expect(ctx.building).toBeUndefined();
    }
  });
});
