"use client";

import ConstraintBanner from "./ConstraintBanner";
import VerdictCard from "./VerdictCard";
import ProductCard from "./ProductCard";
import StatsGrid from "./StatsGrid";
import StrategyParagraph from "./StrategyParagraph";
import AudienceGroups from "./AudienceGroups";
import FunnelChart from "./FunnelChart";
import Timeline from "./Timeline";
import JournalHint from "./JournalHint";
import AdvancedDetails from "./AdvancedDetails";

// LayoutWildcard: hero verdict takes ~60vh. Everything else is below the fold,
// rewarding scroll. Tests whether a brief should feel like a Stripe pricing
// page (one big answer) or a dense report.
export default function LayoutWildcard({ vm, planData, brandKit, funnelVariant, timelineVariant, verdictVariant, strategyVariant = "narrative" }) {
  return (
    <div className="pb-32">
      <section className="min-h-[60vh] flex items-center px-6 border-b border-slate/10 bg-gradient-to-b from-paper to-grape/5">
        <div className="max-w-3xl mx-auto w-full py-12">
          <ConstraintBanner vm={vm} />
          <div className="mt-4 flex items-center justify-between gap-4 mb-6">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate">Plan brief</p>
              <h1 className="text-[28px] font-semibold text-ink leading-tight mt-1">{vm.campaign.name}</h1>
              <p className="text-[13px] text-slate mt-1">{vm.scheduleLabel}</p>
            </div>
            <ProductCard vm={vm} />
          </div>
          <VerdictCard vm={vm} variant={verdictVariant} />
          <div className="mt-6">
            <StatsGrid vm={vm} />
          </div>
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        <div className="space-y-3">
          <h2 className="text-[14px] font-semibold text-ink">Strategy</h2>
          <StrategyParagraph vm={vm} variant={strategyVariant} />
          <AudienceGroups vm={vm} />
        </div>

        <div className="space-y-3">
          <h2 className="text-[14px] font-semibold text-ink">Projections</h2>
          <FunnelChart vm={vm} brandKit={brandKit} variant={funnelVariant} />
        </div>

        <div className="space-y-3">
          <h2 className="text-[14px] font-semibold text-ink">What Blot will watch</h2>
          <Timeline variant={timelineVariant} />
          <JournalHint />
        </div>

        <AdvancedDetails vm={vm} planData={planData} />
      </section>
    </div>
  );
}
