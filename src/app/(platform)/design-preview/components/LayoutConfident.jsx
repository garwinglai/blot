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

// LayoutConfident: same atoms as Tight but with the cohort callout open by default,
// banded timeline forced on, and a wider 2-column grid for verdict + stats so the
// numbers feel like proof rather than supporting text.
export default function LayoutConfident({ vm, planData, brandKit, funnelVariant, verdictVariant, strategyVariant = "narrative" }) {
  return (
    <div className="max-w-3xl mx-auto px-6 pt-6 pb-32 space-y-5">
      <ConstraintBanner vm={vm} />

      <header className="flex items-end justify-between gap-4 pb-1 border-b border-slate/10">
        <div>
          <h1 className="text-[22px] font-semibold text-ink leading-tight">{vm.campaign.name}</h1>
          <p className="text-[12px] text-slate mt-0.5">{vm.scheduleLabel}</p>
        </div>
        <ProductCard vm={vm} />
      </header>

      <div className="grid grid-cols-[1.3fr_1fr] gap-5 items-start">
        <VerdictCard vm={vm} variant={verdictVariant} />
        <StatsGrid vm={vm} />
      </div>

      <div className="space-y-3">
        <StrategyParagraph vm={vm} variant={strategyVariant} />
        <AudienceGroups vm={vm} />
      </div>

      <FunnelChart vm={vm} brandKit={brandKit} variant={funnelVariant} />

      <div className="space-y-3">
        <Timeline variant="banded" />
        <JournalHint />
      </div>

      <AdvancedDetails vm={vm} planData={planData} />
    </div>
  );
}
