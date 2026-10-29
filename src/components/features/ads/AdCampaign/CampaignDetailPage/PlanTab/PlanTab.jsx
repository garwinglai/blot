"use client";

import { useCampaignPlan } from "@/hooks/campaign";
import PlanBrief from "../PlanBriefView/PlanBrief";
import { ReviewPromptCard } from "@/components/features/feedback";

/**
 * PlanTab — the brief for a campaign Blot is building or built.
 *
 * A campaign built outside Blot has a plan row too, but only as Blot's memory of it
 * (services/analysis/importedPlan): there is no strategy to show, so it reads as no plan.
 */
export default function PlanTab({ campaign, showComplianceAck = false, onComplianceAck, onRenameCampaign = null }) {
  const metaCampaignId = campaign?.id || null;
  const { plan, isLoading } = useCampaignPlan(metaCampaignId);

  if (isLoading) return <LoadingPanel />;
  if (!plan || plan.source === "meta_inferred") return <EmptyPanel />;

  // cacheCampaignId is the SAME id useCampaignPlan keyed the SWR fetch on, so
  // plan edits write back to the key the plan was loaded under (otherwise the
  // PATCH persists but the UI shows stale values until reload).
  // The testimonial ask rides here too: the campaign_analyzed milestone is stamped
  // from this page, so a user can reach it without a chat turn. The card
  // self-hides unless eligible.
  return (
    <>
      <PlanBrief plan={plan} showComplianceAck={showComplianceAck} onComplianceAck={onComplianceAck} cacheCampaignId={metaCampaignId} onRenameCampaign={onRenameCampaign} />
      <ReviewPromptCard />
    </>
  );
}

function EmptyPanel() {
  return (
    <div className="max-w-xl mx-auto pt-12 text-center">
      <p className="text-sm text-slate">No plan for this campaign.</p>
    </div>
  );
}

function LoadingPanel() {
  return (
    <div className="max-w-xl mx-auto pt-12 text-center">
      <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
      <p className="text-sm text-slate">Loading plan…</p>
    </div>
  );
}
