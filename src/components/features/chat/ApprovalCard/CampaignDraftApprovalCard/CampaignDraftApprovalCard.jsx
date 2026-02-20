"use client";

import { Button } from "@/components/ui/Button";
import { useExecuteBlotAction } from "@/hooks";
import ThinkingIndicator from "../../ChatMessage/ThinkingIndicator";

const GOAL_LABELS = {
  Sales: "Drive sales",
  Leads: "Generate leads",
  Traffic: "Drive traffic",
  Engagement: "Boost engagement",
  Awareness: "Build awareness",
};

/** Explains why the approval card makes its decisions and why it works for testing:
 * - Reason: AI's reason or fallback rationale (goal, budget, audience choices)
 * - Testing benefit: approving runs the proposal as a real campaign so the user can see performance and adjust or scale
 */
export default function CampaignDraftApprovalCard({ pendingAction, onSuccess, onReject, conversationId }) {
  const { execute, isExecuting, error, data } = useExecuteBlotAction(conversationId);

  const summary = pendingAction?.payload?.draft_summary;
  const reason = pendingAction?.reason;
  const hasSummary = summary && typeof summary === "object";

  const rationale =
    reason ||
    "This structure matches your goal and budget. We use broad audiences so the platform can find your best customers, or interest-based segments when you've asked for them.";
  const rationaleFormatted = rationale.endsWith(".") ? rationale : `${rationale}.`;
  const proposalDescription = `${rationaleFormatted} Approving lets you run this as a real campaign and see how it performs—you can then adjust or scale based on the results.`;

  const handleApprove = async () => {
    const result = await execute(pendingAction);
    if (result) onSuccess?.(result);
  };

  // While confirm API runs (draft confirm + creative generation), show streaming thinking
  if (isExecuting) {
    return (
      <div className="mt-2">
        <ThinkingIndicator step="Generating creative batch..." />
      </div>
    );
  }

  if (data) {
    return (
      <div className="mt-2 rounded-lg border border-grape/40 bg-grape/10 px-3 py-2 text-xs text-ink">
        Done.
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-slate/20 bg-slate/5 overflow-hidden">
      <div className="px-3 py-2.5 space-y-2 text-xs">
        {hasSummary ? (
          <>
            <p className="font-medium text-ink">{summary.campaign_name}</p>

            <div className="space-y-1.5 rounded-md bg-slate/10 px-2.5 py-2">
              <p className="font-medium text-ink text-[11px] uppercase tracking-wide">What we're proposing</p>
              <dl className="space-y-1">
                <div>
                  <dt className="text-slate/70">Goal</dt>
                  <dd className="text-ink">{GOAL_LABELS[summary.objective] || summary.objective}</dd>
                </div>
                <div>
                  <dt className="text-slate/70">Budget</dt>
                  <dd className="text-ink">{summary.budget_display}</dd>
                </div>
                {summary.ad_sets?.length > 0 && (
                  <div>
                    <dt className="text-slate/70">Audiences ({summary.ad_sets.length})</dt>
                    <dd className="mt-0.5 space-y-0.5">
                      {summary.ad_sets.map((as, i) => (
                        <div key={i} className="text-ink flex justify-between gap-2">
                          <span className="truncate">{as.name}</span>
                          <span className="text-slate/80 shrink-0">{as.budget}</span>
                        </div>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="space-y-1">
              <p className="font-medium text-slate/80 text-[11px] uppercase tracking-wide">Why we're proposing this</p>
              <p className="text-slate/70 text-[11px]">{proposalDescription}</p>
            </div>

            {summary.warnings?.length > 0 && (
              <div className="space-y-1">
                <p className="font-medium text-slate/80 text-[11px] uppercase tracking-wide">Suggestions</p>
                <ul className="text-slate/70 text-[11px] italic space-y-0.5 border-l-2 border-amber/50 pl-2">
                  {summary.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                <p className="text-slate/60 text-[10px]">You can proceed—these are recommendations for best results.</p>
              </div>
            )}
          </>
        ) : (
          <p className="text-slate">Confirm campaign draft</p>
        )}
      </div>
      <div className="px-3 py-2 flex justify-end gap-1.5 border-t border-slate/15 bg-slate/5">
        <Button variant="ghost" size="sm" className="!px-2 !py-1 !text-xs" onClick={onReject} disabled={isExecuting}>
          Reject
        </Button>
        <Button variant="primary" size="sm" className="!px-2 !py-1 !text-xs" onClick={handleApprove} loading={isExecuting} disabled={isExecuting}>
          Approve
        </Button>
      </div>
      {error && <p className="px-3 pb-2 text-[11px] text-apricot">{error}</p>}
    </div>
  );
}
