"use client";

import ConstraintBanner from "./ConstraintBanner";
import VerdictCard from "./VerdictCard";
import ProductCard from "./ProductCard";
import { StatsPanels, PlanTargetRow } from "./StatsGrid";
import StrategyParagraph from "./StrategyParagraph";
import AudienceGroups from "./AudienceGroups";
import FunnelChart from "./FunnelChart";
import MonitoringSection from "./MonitoringSection";
import AdvancedDetails from "./AdvancedDetails";
import TableOfContents from "./TableOfContents";

// Hero density variants for the above-the-fold block. Each picks a different
// answer to "how much detail belongs in the first scroll." All four share
// the same constraint banner / header / verdict — only the data surface
// underneath the verdict changes.
function HeroBody({ vm, heroVariant }) {
  if (heroVariant === "minimal") return null;
  if (heroVariant === "panels") return <StatsPanels vm={vm} />;
  if (heroVariant === "plan-target") return <PlanTargetRow vm={vm} />;
  return ( // "full"
    <div className="space-y-3">
      <StatsPanels vm={vm} />
      <PlanTargetRow vm={vm} />
    </div>
  );
}

export default function LayoutTight({ vm, planData, brandKit, funnelVariant, timelineVariant, verdictVariant, heroVariant = "panels", strategyVariant = "narrative", progress = "pristine" }) {
  return (
    <div className="pb-32">
      <TableOfContents />

      <section
        id="overview"
        className="border-b border-slate/10 bg-gradient-to-b from-paper to-grape/5 scroll-mt-16"
      >
        <div className="max-w-2xl mx-auto px-6 pt-6 pb-6 space-y-5">
          <ConstraintBanner vm={vm} />

          <header className="flex items-start justify-between gap-4 pb-1">
            <div>
              <h1 className="text-[20px] font-semibold text-ink leading-tight">{vm.campaign.name}</h1>
              <p className="text-[12px] text-slate mt-0.5">{vm.scheduleLabel}</p>
            </div>
            <ProductCard vm={vm} />
          </header>

          <VerdictCard vm={vm} variant={verdictVariant} />

          <HeroBody vm={vm} heroVariant={heroVariant} />
        </div>
      </section>

      <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
        <section id="strategy" className="scroll-mt-16">
          <h2 className="text-[14px] font-semibold text-ink mb-3">Strategy</h2>
          <StrategyParagraph vm={vm} variant={strategyVariant} />
          <div className="mt-6">
            <AudienceGroups vm={vm} />
          </div>
        </section>

        <section id="projections" className="space-y-3 scroll-mt-16">
          <h2 className="text-[14px] font-semibold text-ink">Projections</h2>
          <FunnelChart vm={vm} brandKit={brandKit} variant={funnelVariant} />
        </section>

        <section id="monitoring" className="scroll-mt-16">
          <MonitoringSection timelineVariant={timelineVariant} progress={progress} />
        </section>

        <section id="advanced" className="scroll-mt-16">
          <AdvancedDetails vm={vm} planData={planData} />
        </section>
      </div>
    </div>
  );
}
