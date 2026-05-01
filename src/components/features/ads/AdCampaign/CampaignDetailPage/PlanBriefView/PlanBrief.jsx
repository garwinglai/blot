"use client";

import { useMemo, useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";

import ConstraintBanner from "./ConstraintBanner";
import VerdictCard from "./VerdictCard";
import ProductCard from "./ProductCard";
import StatsPanels from "./StatsPanels";
import StrategyParagraph from "./StrategyParagraph";
import AudienceGroups from "./AudienceGroups";
import FunnelChart from "./FunnelChart";
import MonitoringSection from "./MonitoringSection";
import AdvancedDetails from "./AdvancedDetails";
import WizardFooter from "./WizardFooter";
import PlanBriefV5 from "./v5/PlanBriefV5";

// Phase 5 plan brief. Tight layout · Panels hero · Glance verdict · Narrative
// strategy · Table funnel · Banded timeline. Reads the v4.0 plan_data shape
// via buildV4ViewModel exposed on dashboard.v4 by usePlanDashboardData.
//
// Layout: rendered inside CampaignDetailContent's scroll container. We wrap
// in a min-h-full flex column so the WizardFooter (sticky bottom-0) flushes
// to the bottom of the scroll viewport even when plan content is short.
export default function PlanBrief({ plan, onApprove, onPush }) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [pushBlocked, setPushBlocked] = useState(null);

  const { brandKit } = useBrandKit();
  const pd = plan?.plan_data || {};
  const dashboard = usePlanDashboardData(pd, brandKit);
  const vm = dashboard?.v4;
  const v5 = dashboard?.isV5 ? dashboard.v5 : null;

  // Compliance gate. Push stays blocked when the industry requires SAC or
  // has restricted flags AND the user hasn't acknowledged. Clean industries
  // skip the gate entirely.
  const [complianceAck, setComplianceAck] = useState(false);
  const complianceBlocksPush = useMemo(() => {
    const industryLabel = brandKit?.business?.industry || null;
    const industry = getIndustryByLabel(industryLabel);
    const categories = resolveMetaSpecialCategories(industryLabel, pd.sub_niche || null);
    const hasRestricted = (industry?.restrictedFlags?.length || 0) > 0;
    const requiresAck = !industry || categories.length > 0 || hasRestricted;
    return requiresAck && !complianceAck;
  }, [brandKit?.business?.industry, pd.sub_niche, complianceAck]);

  if (!plan || !vm) return null;

  async function handleApprove() {
    setActionError(null);
    setBusy(true);
    try {
      await onApprove();
    } catch (err) {
      setActionError(err?.message || "Failed to approve plan.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePush() {
    setActionError(null);
    setPushBlocked(null);
    if (complianceBlocksPush) {
      setPushBlocked("Acknowledge the special category notice before launching.");
      return;
    }
    setBusy(true);
    try {
      const result = await onPush();
      if (result?.blocked) setPushBlocked(result.blocked || "Push was blocked. Check the campaign panel for details.");
    } catch (err) {
      setActionError(err?.message || "Failed to push to Meta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col min-h-full">
      <div className="flex-1 min-w-0 max-w-2xl mx-auto w-full pb-8">
        {v5 ? <PlanBriefV5 vm={vm} v5={v5} metaCampaignId={plan.campaign_id} planId={plan.id} auditLog={plan.audit_log} /> : (
          <>
            <Hero vm={vm} />
            <div className="mt-10 space-y-10">
              <section id="strategy" className="scroll-mt-6">
                <h2 className="text-[15px] font-semibold text-ink mb-2">Strategy</h2>
                <StrategyParagraph vm={vm} />
                <div className="mt-3">
                  <AudienceGroups vm={vm} />
                </div>
              </section>
              <section id="projections" className="scroll-mt-6">
                <h2 className="text-[15px] font-semibold text-ink mb-2">Projections</h2>
                <FunnelChart vm={vm} benchmarks={dashboard?.benchmarks} />
              </section>
              <section id="monitoring" className="scroll-mt-6">
                <MonitoringSection />
              </section>
              <section id="advanced" className="scroll-mt-6">
                <AdvancedDetails vm={vm} auditLog={plan.audit_log} />
              </section>
            </div>
          </>
        )}
        {complianceBlocksPush && plan.status === "approved" && (
          <div className="mt-6"><ComplianceAck onAck={() => setComplianceAck(true)} /></div>
        )}
      </div>

      <WizardFooter
        status={plan.status || "draft"}
        onApprove={handleApprove}
        onPush={handlePush}
        busy={busy}
        error={actionError}
        blocked={pushBlocked}
      />
    </div>
  );
}

// Hero block — top-of-page band with constraint banner, header, verdict,
// and the Per sale / Per customer panels.
function Hero({ vm }) {
  return (
    <section id="overview" className="pb-6 border-b border-slate/10 scroll-mt-6 space-y-3.5">
      <ConstraintBanner vm={vm} />

      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[20px] font-semibold text-ink leading-tight">{vm.campaign.name}</h1>
          <ScheduleLine vm={vm} />
        </div>
        <ProductCard vm={vm} />
      </header>

      <VerdictCard vm={vm} />

      <StatsPanels vm={vm} />
    </section>
  );
}

// Schedule line under the campaign name. The dollar amount is the eye-anchor
// so the user always knows the daily spend at a glance; duration / "ongoing"
// stays in slate so the line doesn't compete with the campaign title.
function ScheduleLine({ vm }) {
  const dailyDollars = vm.dailyCents != null ? Math.round(vm.dailyCents / 100).toLocaleString() : null;
  const durationDays = vm.durationDays;

  if (dailyDollars == null && durationDays == null) return null;

  return (
    <p className="text-[13px] mt-1 text-slate flex items-baseline gap-1.5 flex-wrap">
      {dailyDollars != null && (
        <span className="text-ink font-medium tabular-nums">${dailyDollars}/day</span>
      )}
      {dailyDollars != null && (durationDays != null || vm.dailyCents != null) && (
        <span className="text-slate/40">·</span>
      )}
      <span>
        {durationDays != null ? `${durationDays}-day plan` : "runs until you pause"}
      </span>
    </p>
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
            if (next) onAck();
          }}
          className="rounded border-slate/35 text-plum focus:ring-plum"
        />
        I understand and want to proceed.
      </label>
    </div>
  );
}
