/**
 * The one quick question before Blot makes or remakes a draft ad's picture (owner call 2026-10-03).
 */
import { describe, it, expect, vi } from "vitest";

let creatives = [];
vi.mock("../sharedHelpers", () => ({
  resolvePlanId: () => ({ planId: "plan1" }),
  verifyPlan: async () => ({ ok: true, plan: { id: "plan1" } }),
}));
vi.mock("../../generation/regenerateV2", () => ({ resolveAdMediaType: async (_s, _u, box) => box.media || "image" }));

const { createAskRedrawOptionsTool } = await import("../askRedrawOptions");
const { fakeDraftDb } = await import("@/lib/ads/cohortDraft/__tests__/fakeDraftDb");
// The draft store over the current `creatives`, rebuilt per query so each test's ads apply.
const supabase = { from: (table) => fakeDraftDb({ drafts: [{ plan_id: "plan1", user_id: "u1", creatives }] }).from(table) };
const run = (input) => createAskRedrawOptionsTool({ supabase, userId: "u1" }).execute(input).then(JSON.parse);
const built = (i, label, over = {}) => ({ ad_index: i, asset_id: `a${i}`, angle: { label }, cta: "SHOP_NOW", copy: { primary_texts: [{ text: "p" }], headlines: [{ text: "h" }] }, ...over });

describe("redo_ad with action ask", () => {
  it("asks one short question about the picture, with an image or 'you pick' as answers, and nothing about the angle", async () => {
    creatives = [built(0, "Saves time"), built(1, "No retainer")];
    const out = await run({ ad_index: 0 });
    expect(out.suggestion).toMatch(/ONE short message/);
    expect(out.suggestion).toMatch(/drop in an ad they like/);
    expect(out.suggestion).toMatch(/their own finished ad/);
    expect(out.suggestion).toMatch(/ask nothing about its angle/);
    expect(out.suggestion).not.toMatch(/bullets as|keep the words/);
  });

  it("asks about the angle and the picture in one breath for the entire ad", async () => {
    creatives = [built(0, "Saves time"), built(1, "No retainer")];
    const out = await run({ ad_index: 0, whole_ad: true });
    expect(out.suggestion).toMatch(/keep arguing "Saves time"/);
    expect(out.suggestion).toMatch(/new_angle true/);
    expect(out.sibling_angles).toEqual(["No retainer"]);
  });

  it("treats an ad not built yet as a new ad, answered through make_ads with action draft_ad", async () => {
    creatives = [built(0, "Saves time"), { ad_index: 1, status: "empty" }];
    const out = await run({ ad_index: 1 });
    expect(out.new_ad).toBe(true);
    expect(out.suggestion).toMatch(/What should Ad 2 be about/);
    expect(out.suggestion).toMatch(/make_ads with action draft_ad/);
  });

  it("asks a built ad switched to a carousel about its cards, not about a new ad (live test 2026-10-05)", async () => {
    creatives = [{ ad_index: 0, asset_id: "a0", media_type: "carousel", media: "carousel", cards: [{ asset_id: "a0" }], angle: { label: "Saves time" } }];
    const out = await run({ ad_index: 0 });
    expect(out.new_ad).toBeUndefined();
    expect(out.suggestion).toMatch(/needs its cards/);
    expect(out.suggestion).toMatch(/never which card/);
  });

  it("asks a carousel whether to redo one card or the whole swipe", async () => {
    creatives = [built(0, "Saves time", { media: "carousel", media_type: "carousel", cards: [{ asset_id: "c1" }, { asset_id: "c2" }] })];
    const { suggestion } = await run({ ad_index: 0 });
    expect(suggestion).toMatch(/redo one card \(which\) or the whole swipe/);
    expect(suggestion).toMatch(/card_number/);
  });
});
