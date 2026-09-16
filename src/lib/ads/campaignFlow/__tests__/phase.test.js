import { describe, it, expect } from "vitest";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

const research = (over = {}) => ({ product_id: "p1", gaps: [], continued_without_at: null, ...over });
const ads = [{ creative_source: "owner_asset", asset_id: "a1" }, { creative_source: "generate" }];
const strategy = (over = {}) => ({ version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], agreed_at: null, agreed_version: null, ...over });
const base = { campaignIntent: true, activeProductId: "p1" };

describe("resolveCampaignPhase", () => {
  it("walks intake, gaps, strategy, creatives, build on saved artifacts", () => {
    expect(resolveCampaignPhase({ ...base })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: null } })).toBe(PHASES.PRODUCT);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: "t" } })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, activeProductId: null, research: research() })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }] }) })).toBe(PHASES.GAPS);
    // A lead campaign settles where leads go first, then the questions.
    const leads = { sections: { economics: { leads_likely: true } }, gaps: [{ id: "margin" }] };
    expect(resolveCampaignPhase({ ...base, research: research(leads) })).toBe(PHASES.DESTINATION);
    expect(resolveCampaignPhase({ ...base, research: research({ ...leads, intake: { lead_destination: "INSTANT_FORM" } }) })).toBe(PHASES.GAPS);
    expect(resolveCampaignPhase({ ...base, research: research({ ...leads, destination_waived_at: "t" }) })).toBe(PHASES.GAPS);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }], continued_without_at: "t" }) })).toBe(PHASES.STRATEGY);
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: strategy() })).toBe(PHASES.STRATEGY);

    const agreed = strategy({ agreed_at: "t", agreed_version: 1 });
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: agreed })).toBe(PHASES.CREATIVES);
    // Ad 0 is the owner's own image, so only ad 1 needs a picture approved.
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: agreed, scenes: [{ ad_index: 1, approved_at: "t" }] })).toBe(PHASES.BUILD);
  });

  it("reopens the strategy when a new version replaces the agreed one", () => {
    const revised = strategy({ current: 2, versions: [{ n: 1, strategy: { ads } }, { n: 2, strategy: { ads } }], agreed_at: "t", agreed_version: 1 });
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: revised })).toBe(PHASES.STRATEGY);
  });

  it("leaves a live campaign, a plan, and a picture request alone", () => {
    expect(resolveCampaignPhase({ ...base, hasCampaignContext: true })).toBe(PHASES.MANAGING);
    expect(resolveCampaignPhase({ ...base, activePlanId: "plan" })).toBe(PHASES.REVIEW);
    expect(resolveCampaignPhase({ activeProductId: "p1" })).toBe(PHASES.CREATIVE);
    expect(resolveCampaignPhase({})).toBeNull();
  });
});

describe("hasCampaignIntent", () => {
  it("reads artifacts only", () => {
    expect(hasCampaignIntent({ conversation: { metadata: { active_product_id: "p1" } } })).toBe(false);
    expect(hasCampaignIntent({ conversation: { metadata: { build_method: { choice: "blot" } } } })).toBe(true);
    expect(hasCampaignIntent({ research: research() })).toBe(true);
  });
});

describe("phaseSettings", () => {
  it("puts the whole strategy step on Opus: the proposal, and the answers and revisions after it", () => {
    expect(phaseSettings(PHASES.STRATEGY)).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: true });
    expect(phaseSettings(PHASES.STRATEGY, { strategy: strategy() })).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: false });
    expect(phaseSettings(PHASES.INTAKE).effortTier).toBe(EFFORT_TIERS.BASE);
    expect(phaseSettings(PHASES.GAPS).restingStatus).toBe("Going over what's missing...");
  });

  it("says how long the strategy takes, since it follows turns that answered in seconds", () => {
    expect(phaseSettings(PHASES.STRATEGY).restingStatus).toContain("2-3 minutes");
    // Answers and revisions come back far quicker, so they don't promise minutes.
    expect(phaseSettings(PHASES.STRATEGY, { strategy: strategy() }).restingStatus).not.toContain("minutes");
  });
});
