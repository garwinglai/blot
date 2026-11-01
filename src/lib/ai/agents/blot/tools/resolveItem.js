/**
 * resolve_item: close out something the owner was shown, a report item, a dismissed recommendation
 * or the notification this chat came from (step 3, one tool for three).
 */
import { mergeTool } from "./mergeTool";
import { createRecordAnalysisOutcomeTool } from "@/lib/ai/agents/analyst/tools/recordAnalysisOutcome";
import { createRestoreRecommendationTool } from "@/lib/ai/agents/blot/simple/restoreRecommendation";
import { createMarkNotificationDoneTool } from "@/lib/ai/agents/analyst/tools/markNotificationDone";

/** Which items are in this conversation's context. Pure. */
export function resolvableItems(ctx = {}) {
  return {
    ledger: Boolean(ctx.hasCampaignContext),
    recommendation: Boolean(ctx.focusRecommendationId),
    notification: Boolean(ctx.conversation?.metadata?.notification_context?.notification_id),
  };
}

export function createResolveItemTool(ctx = {}) {
  const on = resolvableItems(ctx);
  return mergeTool({
    description:
      "Close something out. "
      + "ledger: record the owner's answer to a check, question or task from the analysis, only after they agreed to save it in a later message; keep a reusable number as durable_fact, then point them to Reanalyze. "
      + "recommendation: bring back the move in focus that they dismissed, once they say they want it. "
      + "notification: clear the alert this chat was opened from, once they confirm it is handled.",
    actions: {
      ledger: { tool: createRecordAnalysisOutcomeTool(ctx), ...(!(on.ledger) && { why: "No campaign report is open." }) },
      recommendation: { tool: createRestoreRecommendationTool(ctx), ...(!(on.recommendation) && { why: "No recommendation is in focus." }) },
      notification: { tool: createMarkNotificationDoneTool(ctx), ...(!(on.notification) && { why: "This chat wasn't opened from a notification." }) },
    },
  });
}
