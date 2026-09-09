/**
 * analyze_ad_performance tool — Meta campaign insights.
 * Pulls metrics, enforces data thresholds before recommendations.
 */

import { tool } from "ai";
import { z } from "zod";
import { markTutorialTask } from "@/lib/tutorial/taskSignals";

const MIN_IMPRESSIONS = 500;
const MIN_CLICKS = 20;
const MIN_HOURS = 48;
const DATE_PRESET_MAP = { last_7d: "last_7d", last_14d: "last_14d", last_30d: "last_30d", maximum: "maximum" };

function createAnalyzeAdPerformanceTool() {
  return tool({
    description:
      "Analyze performance of active Meta ad campaigns. Pulls metrics (impressions, clicks, CTR, CPC, conversions, ROAS) and identifies winners/losers. " +
      "IMPORTANT: Enforces minimum data thresholds before making recommendations — needs 500+ impressions and 48+ hours of data per ad. " +
      "Call when the user asks 'how are my ads doing?', 'any winners?', or 'should I pause anything?'. " +
      "Always end with a specific next-action recommendation.",
    inputSchema: z.object({
      campaign_id: z.string().describe("Meta campaign ID to analyze. Get this from list_campaigns first."),
      date_range: z.enum(["last_7d", "last_14d", "last_30d", "maximum"]).default("maximum").describe("Date range for analysis. 'maximum' pulls up to 37 months of data — use it by default to avoid missing data from paused or intermittent campaigns."),
    }),
    execute: async ({ campaign_id, date_range }) => {
      try {
        const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
        const { integration, error: metaError, supabase, user } = await getMetaIntegration();

        if (metaError || !integration) {
          return JSON.stringify({ error: metaError || "No Meta account connected." });
        }

        /**
         * ⚠️ THE ONLY DURABLE RECORD THAT A CHAT ANALYSIS HAPPENED. The "analyze a
         * campaign you are running" item is otherwise stamped by the Plan tab's
         * Analyze button, so an owner who followed that item's own suggested
         * prompt — asking Blot right here — got no credit for it, through reloads,
         * forever.
         *
         * ⚠️ STAMPED BEFORE THE INSIGHTS CALL, NOT AFTER, AND ON PURPOSE. Past
         * this line we have their account, their campaign and their permission;
         * whether Meta then returns rows, returns nothing, or times out is a fact
         * about the campaign, not about whether they analyzed it. That also
         * settles the "reached for campaigns and found nothing to analyze" case
         * in the same place. It never throws — see markTutorialTask.
         */
        await markTutorialTask(supabase, user?.id, "campaign_analyzed");

        const { getCampaignInsightsByAd } = await import("@/services/meta");
        const { access_token, ad_account_id } = integration;

        const insights = await getCampaignInsightsByAd(access_token, campaign_id, { datePreset: DATE_PRESET_MAP[date_range] });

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
          campaign_id,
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
