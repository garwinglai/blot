/**
 * Shared SWR key derivation for a campaign's plan.
 *
 * The plan is loaded by useCampaignPlan() and mutated by the plan editors.
 * Both MUST key on the same string or an edit's cache write lands on a key
 * nobody reads, leaving the UI showing stale values until a full reload.
 * Keeping the derivation in one place is the fix for that class of bug.
 */

// Build the SWR key. `campaignId` is whatever id the plan was loaded under:
// the Blot campaign UUID for unpushed drafts, the Meta numeric id once pushed.
export function campaignPlanKey(campaignId) {
  return campaignId ? `/api/campaigns/${campaignId}/plan` : null;
}

// Resolve the id a plan was loaded under so cache writes hit the loader's key.
// Prefer the explicit id the loader used. Fall back to plan fields: campaign_id
// (Meta id, set only after push) then campaign_entity_id (the draft UUID the
// GET route filters drafts by). Never use plan.campaign_id alone — it is null
// for every editable draft, which silently drops the cache update.
export function planCacheId({ campaignId, plan } = {}) {
  return campaignId ?? plan?.campaign_id ?? plan?.campaign_entity_id ?? null;
}
