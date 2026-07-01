/**
 * run_campaign_report tool — the primary "analyze my campaign" path.
 *
 * Runs the analyzer (analyzeCampaign) for one Meta campaign: live fetch →
 * gatherFacts → reason (1 LLM) → guard → persist into campaign_health_scores +
 * diagnosis_results + lifecycle_actions. Returns a `campaign_report` payload; the
 * stream layer turns that into a clickable ReportLinkCard that opens the Report tab.
 */

import { tool } from "ai";
import { z } from "zod";

function createRunCampaignReportTool({ timeZone = null } = {}) {
  return tool({
    description:
      "Run a full analysis of one Meta campaign and produce a report the user can open. " +
      "This is the primary way to answer 'analyze my campaign', 'how is my campaign doing', " +
      "'should I scale/kill', or 'what should I do'. It pulls live Meta data, diagnoses the " +
      "acquisition funnel against benchmarks, judges scale/kill/refresh, and saves the report " +
      "plus recommended actions. Get the campaign_id from list_campaigns first if you don't have it. " +
      "After calling this, tell the user the headline verdict in one or two sentences and point them " +
      "to the report link that appears. (Not available when the owner is already viewing a campaign's " +
      "report — there a re-read happens via the panel's Reanalyze control, not in chat.)",
    inputSchema: z.object({
      campaign_id: z.string().describe("Meta campaign ID to analyze (from list_campaigns)."),
    }),
    execute: async ({ campaign_id }) => {
      try {
        const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
        const { user, integration, error: metaError } = await getMetaIntegration();
        if (metaError || !integration || !user) {
          return JSON.stringify({ error: metaError || "No Meta account connected." });
        }

        const { createAdminClient } = await import("@/services/database/admin");
        const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
        const adminClient = createAdminClient();

        const result = await analyzeCampaign({
          adminClient,
          userId: user.id,
          accessToken: integration.access_token,
          metaCampaignId: campaign_id,
          timeZone,
        });

        if (!result.ok) {
          // No data / unreachable — surface the message, no card.
          return JSON.stringify({ type: "campaign_report", status: "no_data", message: result.error });
        }

        return JSON.stringify({
          type: "campaign_report",
          campaign_id: result.campaign_id,
          campaign_entity_id: result.campaign_entity_id,
          composite_health: result.composite_health,
          headline: result.headline,
          summary: result.summary,
          status: result.status,
        });
      } catch (err) {
        console.error("[run_campaign_report] Error:", err.message);
        return JSON.stringify({ error: err.message || "Analysis failed" });
      }
    },
  });
}

export { createRunCampaignReportTool };
