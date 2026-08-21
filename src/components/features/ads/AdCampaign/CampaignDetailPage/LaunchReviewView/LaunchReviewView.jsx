"use client";

import PreLaunchAudienceRow from "../PlanBriefView/PreLaunchAudienceRow";
import AiLabelNotice from "./AiLabelNotice";
import BudgetDurationHeadline from "./BudgetDurationHeadline";
import LaunchAdvisories from "./LaunchAdvisories";
import PreLaunchGates from "./PreLaunchGates";
import { countLaunchStructure } from "./utils";

// Pre-launch confirmation page. Last read of what's about to be created on
// Meta — budget, structure, and the hard checks that must pass first. Edits
// happen by navigating back to Plan or Creatives via the wizard footer.
//
// ⚠️ IT KEEPS RENDERING AFTER THE PUSH. CampaignDetailContent leaves this page
// up as the launched campaign's record, so `pushed` flips it read-only. Without
// that, "Change" on the ad account or pixel rewrites the pin on a plan whose
// campaign already exists in the OLD account, which changes nothing at Meta and
// leaves the record disagreeing with the thing it is a record of.
//
// Compliance ack now lives inside the PreLaunchGates checklist (as a row)
// rather than as a separate apricot block — one unified pre-flight list.
//
// Creatives readiness flows in from the parent (computed off the live
// cohort_drafts row), not generated_ads. generated_ads was bridged at the
// approve-creatives moment and goes stale the second the user navigates
// back to Creatives and edits anything — using it here would falsely show
// the gate as checked.
export default function LaunchReviewView({
  plan,
  planAudience,
  complianceRequired = false,
  complianceAck = false,
  onComplianceAck,
  onAudienceRefresh,
  creativesReady = false,
  creativesCompleteCount = 0,
  creativesTotal = 0,
  adSetCoverage = null,
  onGoToForm,
}) {
  const planData = plan?.plan_data || null;
  const { campaignsCount, adSetsCount } = countLaunchStructure(planData);
  // Same signal the rest of the brief locks on (PlanBriefV5's isEditable).
  const pushed = plan?.status === "pushed";

  if (!planData) return null;

  return (
    <div className="max-w-2xl mx-auto space-y-8 pb-10">
      {/* Top of the page because it is the only thing here the owner has to do
          themselves, on a screen they reach after leaving this one. */}
      <AiLabelNotice planId={plan?.id} />

      <section>
        <BudgetDurationHeadline
          planData={planData}
          campaignsCount={campaignsCount}
          adSetsCount={adSetsCount}
          adsCount={creativesCompleteCount}
        />
      </section>

      <PreLaunchGates
        planId={plan?.id}
        planVersion={plan?.updated_at || null}
        locked={pushed}
        complianceRequired={complianceRequired}
        complianceAck={complianceAck}
        onComplianceAck={onComplianceAck}
        creativesReady={creativesReady}
        creativesCompleteCount={creativesCompleteCount}
        creativesTotal={creativesTotal}
        adSetCoverage={adSetCoverage}
        onGoToForm={onGoToForm}
      />

      {/* The non-blocking half: what would cost money but doesn't stop the push, then what
          Blot checked and found fine. One source (buildPreLaunchAdvisories) so the page can't
          report "all clear" while a check it doesn't know about holds something. */}
      <LaunchAdvisories planId={plan?.id} planVersion={plan?.updated_at || null} />

      {planAudience?.list && (
        <section>
          <h3 className="text-[15px] font-semibold text-ink mb-2">Pre-launch audience check</h3>
          <PreLaunchAudienceRow
            list={planAudience.list}
            role={planAudience.role}
            planData={planData}
            onAudienceRefresh={onAudienceRefresh}
          />
        </section>
      )}
    </div>
  );
}
