import { describe, it, expect } from "vitest";
import { campaignPlanKey, planCacheId } from "../campaignPlanKey";

const UUID = "11111111-2222-3333-4444-555555555555";
const META_ID = "120210000000000000";

describe("campaignPlanKey", () => {
  it("builds the SWR key from an id", () => {
    expect(campaignPlanKey(UUID)).toBe(`/api/campaigns/${UUID}/plan`);
    expect(campaignPlanKey(META_ID)).toBe(`/api/campaigns/${META_ID}/plan`);
  });

  it("returns null with no id (SWR-disabled fetch)", () => {
    expect(campaignPlanKey(null)).toBeNull();
    expect(campaignPlanKey(undefined)).toBeNull();
  });
});

describe("planCacheId — edit cache key must match the loader key", () => {
  // Regression: an unpushed draft has campaign_id === null. The old editor
  // derived its mutate key from plan.campaign_id alone, so the key was null and
  // the cache write was dropped — edits persisted to the DB but never refreshed
  // the UI. The threaded campaignId (the loader's id) must win.
  it("uses the threaded campaignId for a draft (campaign_id is null)", () => {
    const draftPlan = { campaign_id: null, campaign_entity_id: UUID };
    expect(planCacheId({ campaignId: UUID, plan: draftPlan })).toBe(UUID);
    // and the resulting key matches what useCampaignPlan(UUID) would load under
    expect(campaignPlanKey(planCacheId({ campaignId: UUID, plan: draftPlan }))).toBe(
      campaignPlanKey(UUID),
    );
  });

  it("falls back to campaign_entity_id when no id is threaded (draft)", () => {
    const draftPlan = { campaign_id: null, campaign_entity_id: UUID };
    // never collapses to null the way plan.campaign_id alone did
    expect(planCacheId({ plan: draftPlan })).toBe(UUID);
  });

  it("falls back to campaign_id for a pushed plan when no id is threaded", () => {
    const pushedPlan = { campaign_id: META_ID, campaign_entity_id: UUID };
    expect(planCacheId({ plan: pushedPlan })).toBe(META_ID);
  });

  it("returns null only when there is genuinely no id anywhere", () => {
    expect(planCacheId({ plan: {} })).toBeNull();
    expect(planCacheId()).toBeNull();
  });
});
