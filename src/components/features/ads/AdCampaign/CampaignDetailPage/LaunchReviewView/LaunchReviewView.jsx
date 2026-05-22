"use client";

import { useCreatives } from "@/hooks/plan";
import { usePlanDashboardData } from "@/hooks/plan";
import { useBrandKit } from "@/hooks/brand";
import ExpectedOutcomes from "../PlanBriefView/v5/ExpectedOutcomes";
import PreLaunchAudienceRow from "../PlanBriefView/PreLaunchAudienceRow";
import BudgetDurationHeadline from "./BudgetDurationHeadline";
import AudiencePerAdSet from "./AudiencePerAdSet";
import CreativeThumbnailGrid from "./CreativeThumbnailGrid";
import PreLaunchGates from "./PreLaunchGates";
import { countLaunchStructure } from "./utils";

// Pre-launch confirmation page. Last read of what's about to be created on
// Meta — budget, structure, audience, creatives, projected outcomes. Edits
// happen by navigating back to Plan or Creatives via the wizard footer.
export default function LaunchReviewView({
  plan,
  planAudience,
  complianceBlocksPush,
  onComplianceAck,
  onAudienceRefresh,
}) {
  const planData = plan?.plan_data || null;
  const { generatedAds } = useCreatives(plan?.id || null);
  const { brandKit } = useBrandKit();
  const dashboard = usePlanDashboardData(planData, brandKit);
  const { campaignsCount, adSetsCount, adsCount } = countLaunchStructure(planData, generatedAds);

  if (!planData) return null;

  return (
    <div className="max-w-3xl mx-auto space-y-10 pb-10">
      <section>
        <BudgetDurationHeadline planData={planData} />
        <p className="mt-2 text-[13px] text-slate">
          {campaignsCount} campaign{campaignsCount === 1 ? "" : "s"} · {adSetsCount} ad set{adSetsCount === 1 ? "" : "s"} · {adsCount} ad{adsCount === 1 ? "" : "s"} will be created on Meta.
        </p>
      </section>

      <PreLaunchGates planId={plan?.id} />

      <section>
        <h3 className="text-[15px] font-semibold text-ink mb-3">Audience</h3>
        <AudiencePerAdSet planData={planData} />
      </section>

      <section>
        <h3 className="text-[15px] font-semibold text-ink mb-3">Creatives</h3>
        <CreativeThumbnailGrid planData={planData} generatedAds={generatedAds} />
      </section>

      {dashboard?.v5 && (
        <section>
          <h3 className="text-[15px] font-semibold text-ink mb-1">Projected outcomes</h3>
          <p className="text-[12px] text-slate leading-relaxed mb-3">
            Estimates from the data Blot has now. They'll update with real performance once your campaign launches.
          </p>
          <ExpectedOutcomes v5={dashboard.v5} />
        </section>
      )}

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

      {complianceBlocksPush && (
        <section>
          <ComplianceAckBlock onAck={onComplianceAck} />
        </section>
      )}

      <p className="text-[12px] text-slate leading-relaxed">
        Campaigns are created paused on Meta. Review and turn them on in Meta Ads Manager when you're ready.
      </p>
    </div>
  );
}

function ComplianceAckBlock({ onAck }) {
  return (
    <div className="rounded-lg border border-amber-200/60 bg-amber-50/60 p-3">
      <p className="text-[13px] font-medium text-amber-900">Special category acknowledgment</p>
      <p className="mt-1 text-[12px] text-amber-900/80 leading-relaxed">
        Your industry or product may fall under Meta's special ad categories. Acknowledging confirms you'll comply with the relevant policies.
      </p>
      <button
        type="button"
        onClick={onAck}
        className="mt-2 inline-flex items-center px-3 py-1.5 rounded-md bg-amber-700 text-paper text-[12px] font-medium hover:bg-amber-700/90 transition-colors"
      >
        I acknowledge
      </button>
    </div>
  );
}
