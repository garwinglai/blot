import { describe, it, expect } from "vitest";
import { recordAddedAd, addedAdBody } from "../recordAddedAd";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";

const params = {
  angle: "Proof", hook: "4,000 owners switched", headline: "See the numbers", message: "Real results.",
  cta_type: "LEARN_MORE", link: "https://blot.dev", image_url: "https://cdn/pic.jpg", reason: "Proof never ran here",
};
const result = { adId: "m9", adSetId: "as1", creativeId: "cr9" };

function db({ campaign = { id: "camp-1" }, plan = null } = {}) {
  return fakeDraftDb({
    other: (table) => {
      const data = table === "campaigns" ? campaign : table === "campaign_plans" ? plan : null;
      const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data }) };
      return q;
    },
  });
}

describe("recordAddedAd", () => {
  it("records the ad's content, its Meta ad and its first version", async () => {
    const supabase = db({ plan: { id: "plan-1" } });
    const res = await recordAddedAd({ supabase, userId: "u", result, actionParams: params, parentMetaCampaignId: "meta-camp" });
    expect(res).toEqual({ recorded: true });

    const [creative] = supabase.rows("ad_creatives");
    // Under the CAMPAIGN, not the plan's drafts, so it never shows as an unfinished box there.
    expect(creative).toMatchObject({ campaign_id: "camp-1", plan_id: null, ad_index: 0 });
    expect(creative.body).toMatchObject({ angle: { label: "Proof", hook: "4,000 owners switched" }, added_from_chat: true });

    // Its Meta record still names the plan, so the analyzer knows Blot made it.
    expect(supabase.rows("meta_ads")[0]).toMatchObject({ meta_ad_id: "m9", plan_id: "plan-1", source: "chat_add", meta_adset_id: "as1" });
    expect(supabase.rows("meta_ad_versions")[0]).toMatchObject({ meta_ad_id: "m9", creative_id: creative.id, changed_by: "blot" });
  });

  it("takes the next free number when the campaign already has chat-added ads", async () => {
    const supabase = db();
    await recordAddedAd({ supabase, userId: "u", result, actionParams: params, parentMetaCampaignId: "meta-camp" });
    await recordAddedAd({ supabase, userId: "u", result: { ...result, adId: "m10" }, actionParams: params, parentMetaCampaignId: "meta-camp" });
    expect(supabase.rows("ad_creatives").map((r) => r.ad_index)).toEqual([0, 1]);
  });

  it("does nothing for a campaign Blot does not track", async () => {
    const supabase = db({ campaign: null });
    expect(await recordAddedAd({ supabase, userId: "u", result, actionParams: params, parentMetaCampaignId: "x" }))
      .toEqual({ recorded: false, reason: "campaign_not_tracked" });
    expect(supabase.writes).toHaveLength(0);
  });
});

describe("addedAdBody", () => {
  it("is shaped like a drafted ad, so every reader reads it the same way", () => {
    expect(addedAdBody(params, 3)).toMatchObject({
      ad_index: 3,
      copy: { headlines: [{ text: "See the numbers" }], primary_texts: [{ text: "Real results." }], descriptions: [] },
      cta: "LEARN_MORE",
      landing_url: "https://blot.dev",
      live_image_url: "https://cdn/pic.jpg",
    });
  });
});
