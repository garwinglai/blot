/**
 * Shape a Meta campaign list into the chat picker payload.
 *
 * Shared by list_campaigns (ANALYZE) and consult_campaign_summary (CONVERSE) so
 * the two pickers can't drift apart. Only the first page ships: the payload is
 * both what the model reads and what gets persisted on the message, so an
 * account with years of archived campaigns would otherwise be re-paid for on
 * every later turn. `total_count` keeps the model honest about the real number,
 * and `ad_account_id` tells the picker which account to page from.
 */

import { CAMPAIGN_PICKER_PAGE_SIZE } from "@/constants/campaignPicker";

export function toPickerCampaign(campaign) {
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status || campaign.effective_status || null,
    objective: campaign.objective ?? null,
    // transformCampaign returns camelCase dailyBudget; the raw-shape fallback
    // keeps both callers working. `??` (not `||`) so a real 0 spend stays 0 —
    // the picker shows "$0.00 spent" rather than an empty column.
    daily_budget: campaign.daily_budget ?? campaign.dailyBudget ?? null,
    spend: campaign.insights?.spend ?? campaign.spend ?? null,
    impressions: campaign.insights?.impressions ?? campaign.impressions ?? null,
  };
}

export function buildCampaignPicker(campaigns = [], { adAccountId = null } = {}) {
  const page = campaigns.slice(0, CAMPAIGN_PICKER_PAGE_SIZE).map(toPickerCampaign);
  return {
    prompt_for_choice: "campaign_selection",
    campaigns: page,
    total_count: campaigns.length,
    has_more: campaigns.length > page.length,
    ...(adAccountId ? { ad_account_id: adAccountId } : {}),
    display_text: "Which campaign do you want to review?",
  };
}
