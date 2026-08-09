/**
 * consult_campaign_summary — read-only tool for CONVERSE mode.
 * Lightweight overview of active/paused Meta campaigns.
 * Not the full ANALYZE breakdown — enough for high-level questions.
 */

import { tool } from "ai";
import { z } from "zod";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { buildCampaignPicker } from "@/lib/ads/business/buildCampaignPicker";

const DATE_PRESET_MAP = {
  last_7d: "last_7d",
  last_14d: "last_14d",
  last_30d: "last_30d",
};

export function createConsultCampaignSummaryTool(context) {
  const { metaAccessToken, adAccountId } = context;

  return tool({
    description:
      "Get the user's Meta campaign data. When multiple campaigns exist, returns a campaign " +
      "selection list so the user can pick which one to review. The UI will render a campaign " +
      "picker — relay the selection prompt to the user and wait for their choice.",
    inputSchema: z.object({
      date_range: z.enum(["last_7d", "last_14d", "last_30d"]).default("last_7d")
        .describe("Date range for campaign metrics."),
    }),
    execute: async ({ date_range }) => {
      if (!metaAccessToken || !adAccountId) {
        return JSON.stringify({
          error: "No Meta account connected.",
          suggestion: "Connect Meta in Settings > Integrations to see campaign data.",
        });
      }

      try {
        // No status filter — the shared default (services/meta/statusFilters.js) is the
        // live account, archived left out. Wider than the old hard-coded ACTIVE/PAUSED
        // pair, which hid campaigns that were pushed but not yet live.
        const { getCampaigns } = await import("@/services/meta/campaigns/read");

        const campaigns = await getCampaigns(metaAccessToken, adAccountId);

        if (!campaigns?.length) {
          return JSON.stringify({
            error: "No campaigns found.",
            suggestion: "Create a campaign first — just say 'plan a campaign'.",
          });
        }

        // First page only — the picker pulls the rest on demand.
        const picker = buildCampaignPicker(campaigns, { adAccountId });
        const campaignList = picker.campaigns;

        // Multiple campaigns → ask user to pick one (UI renders CampaignSelectionChoice)
        if (campaignList.length > 1) {
          return JSON.stringify(picker);
        }

        // Single campaign → return its data directly
        const { getAccountInsights } = await import("@/services/meta/insights");
        const accountInsights = await getAccountInsights(
          metaAccessToken, normalizeAdAccountId(adAccountId),
          { datePreset: DATE_PRESET_MAP[date_range] }
        ).catch(() => ({ data: [] }));

        const summary = accountInsights?.data?.[0] || null;
        const accountSummary = summary
          ? (() => {
              const spend_cents = Math.round(parseFloat(summary.spend || 0) * 100);
              const impressions = parseInt(summary.impressions || 0, 10);
              const clicks = parseInt(summary.clicks || 0, 10);
              return {
                spend_cents,
                impressions,
                clicks,
                roas: summary.purchaseRoas || null,
                ctr_pct: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : null,
                cpm_cents: impressions > 0 ? Math.round((spend_cents / impressions) * 1000) : null,
              };
            })()
          : null;

        return JSON.stringify({
          account_summary: accountSummary,
          campaigns: campaignList,
          campaign_count: 1,
          date_range,
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Failed to load campaigns" });
      }
    },
  });
}
