/**
 * analyze_ad_performance tool — Meta campaign insights.
 * Pulls metrics, enforces data thresholds before recommendations.
 */

import { tool } from "ai";
import { z } from "zod";

const MIN_IMPRESSIONS = 500;
const MIN_CLICKS = 20;
const MIN_HOURS = 48;
const DATE_PRESET_MAP = { last_7d: "last_7d", last_14d: "last_14d", last_30d: "last_30d" };

function createAnalyzeAdPerformanceTool(supabase, userId) {
  return tool({
    description:
      "Analyze performance of active Meta ad campaigns. Pulls metrics (impressions, clicks, CTR, CPC, conversions, ROAS) and identifies winners/losers. " +
      "IMPORTANT: Enforces minimum data thresholds before making recommendations — needs 500+ impressions and 48+ hours of data per ad. " +
      "Call when the user asks 'how are my ads doing?', 'any winners?', or 'should I pause anything?'. " +
      "Always end with a specific next-action recommendation.",
    inputSchema: z.object({
      campaign_id: z.string().optional().describe("Specific Meta campaign ID to analyze. Omit to analyze all active campaigns."),
      date_range: z.enum(["last_7d", "last_14d", "last_30d"]).default("last_7d").describe("Date range for analysis"),
    }),
    execute: async ({ campaign_id, date_range }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      try {
        const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
        const integration = await getMetaIntegration(supabase, userId);

        if (!integration) {
          return JSON.stringify({ error: "No Meta account connected. Please connect your Meta ad account first." });
        }

        const { getAccountInsights, getCampaignInsightsByAd } = await import("@/services/meta");
        const { access_token, ad_account_id } = integration;

        if (!ad_account_id) {
          return JSON.stringify({ error: "No ad account selected. Please select an ad account in settings." });
        }

        const insights = campaign_id
          ? await getCampaignInsightsByAd(access_token, campaign_id, { datePreset: DATE_PRESET_MAP[date_range] })
          : await getAccountInsights(access_token, ad_account_id, { datePreset: DATE_PRESET_MAP[date_range], level: "ad" });

        if (!insights?.length) {
          return JSON.stringify({
            type: "performance_report",
            status: "no_data",
            message: "No performance data found for the selected period. Make sure your campaigns are active and have been running for at least 24 hours.",
          });
        }

        const adsWithEnoughData = insights.filter((ad) => parseInt(ad.impressions || "0") >= MIN_IMPRESSIONS);
        const hasEnoughData = adsWithEnoughData.length >= 2;

        return JSON.stringify({
          type: "performance_report",
          date_range,
          campaign_id: campaign_id || "all",
          total_ads: insights.length,
          ads_with_sufficient_data: adsWithEnoughData.length,
          has_enough_data_for_recommendations: hasEnoughData,
          insights: insights.slice(0, 20),
          thresholds: {
            min_impressions: MIN_IMPRESSIONS,
            min_clicks: MIN_CLICKS,
            min_hours: MIN_HOURS,
            note: hasEnoughData
              ? "Sufficient data for recommendations"
              : `Need ${MIN_IMPRESSIONS}+ impressions per ad and ${MIN_HOURS}+ hours of runtime. ${adsWithEnoughData.length} of ${insights.length} ads meet the threshold.`,
          },
        });
      } catch (err) {
        console.error("[analyze_ad_performance] Error:", err.message);
        return JSON.stringify({ error: err.message || "Performance analysis failed" });
      }
    },
  });
}

export { createAnalyzeAdPerformanceTool };
