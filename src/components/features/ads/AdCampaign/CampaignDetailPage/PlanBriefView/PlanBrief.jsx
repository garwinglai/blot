"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";

import StrategyParagraph from "./StrategyParagraph";
import AudienceGroups from "./AudienceGroups";
import FunnelChart from "./FunnelChart";
import MonitoringSection from "./MonitoringSection";
import AdvancedDetails from "./AdvancedDetails";
import PlanBriefV5 from "./v5/PlanBriefV5";

// Plan brief content — Summary (paragraph + Campaign structure + Projections),
// Monitoring, Advanced. The wizard footer (Approve plan / Push to Meta) is
// rendered at the panel level by CampaignDetailContent so it can sit flush
// against the panel bottom. ComplianceAck is rendered here inline (it's
// content-flow UI), driven by the lifted ack state passed in via
// showComplianceAck/onComplianceAck.
export default function PlanBrief({ plan, showComplianceAck = false, onComplianceAck, cacheCampaignId, onRenameCampaign = null }) {
  const { brandKit } = useBrandKit();
  const pd = plan?.plan_data || {};
  const dashboard = usePlanDashboardData(pd, brandKit);
  const vm = dashboard?.v4;
  const v5 = dashboard?.isV5 ? dashboard.v5 : null;

  if (!plan || !vm) return null;

  return (
    <div className="min-w-0">
      {v5 ? <PlanBriefV5 plan={plan} vm={vm} v5={v5} cacheCampaignId={cacheCampaignId} onRenameCampaign={onRenameCampaign} /> : (
        <>
          <section id="summary" className="scroll-mt-6">
            <h2 className="text-[15px] font-semibold text-ink mb-2">Summary</h2>
            <StrategyParagraph vm={vm} brandKit={brandKit} />
            <div className="mt-8">
              <AudienceGroups vm={vm} />
            </div>
            <div className="mt-8">
              <h3 className="text-[15px] font-semibold text-ink mb-2">Projections</h3>
              <FunnelChart vm={vm} benchmarks={dashboard?.benchmarks} />
            </div>
          </section>
          <div className="mt-10 space-y-10">
            <section id="monitoring" className="scroll-mt-6">
              <MonitoringSection />
            </section>
            <section id="advanced" className="scroll-mt-6">
              <AdvancedDetails vm={vm} auditLog={plan.audit_log} />
            </section>
          </div>
        </>
      )}
      {showComplianceAck && (
        <div className="mt-6"><ComplianceAck onAck={onComplianceAck} /></div>
      )}
    </div>
  );
}

function ComplianceAck({ onAck }) {
  const [checked, setChecked] = useState(false);
  return (
    <div className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-3">
      <p className="text-[13px] font-medium text-ink mb-1">Confirm before launch</p>
      <p className="text-[12px] text-ink/65 leading-relaxed mb-2">
        Meta requires acknowledgment that this campaign falls under a Special Ad Category. Targeting limits will apply.
      </p>
      <label className="flex items-center gap-2 text-[12px] text-ink cursor-pointer select-none">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => {
            const next = e.target.checked;
            setChecked(next);
            if (next && onAck) onAck();
          }}
          className="rounded border-slate/35 text-plum focus:ring-plum"
        />
        I understand and want to proceed.
      </label>
    </div>
  );
}
