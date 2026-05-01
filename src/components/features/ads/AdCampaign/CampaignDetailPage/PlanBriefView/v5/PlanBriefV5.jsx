"use client";

import StrategyParagraph from "../StrategyParagraph";
import VerdictCard from "../VerdictCard";
import StatsPanels from "../StatsPanels";
import AudienceGroups from "../AudienceGroups";
import FunnelChart from "../FunnelChart";
import MonitoringSection from "../MonitoringSection";
import AdvancedDetails from "../AdvancedDetails";
import ProductCard from "../ProductCard";
import ConstraintBanner from "../ConstraintBanner";
import FindingsQueue from "./FindingsQueue";
import TestStructureSummary from "./TestStructureSummary";
import { useV5AnalyzerSnapshot } from "@/hooks/plan";

// v5 plan brief composition. Extracted from PlanBrief.jsx so the parent
// can stay inside the file-size budget (CLAUDE.md). Renders v5 contract
// fields by passing the v5 view-model into the v4 sub-components that
// already accept v5 props (VerdictCard, StatsPanels, StrategyParagraph,
// AudienceGroups, FunnelChart). v5 plans carry the v4 fragment additively
// per master Section 3, so vm (v4 view-model) is available for components
// that haven't migrated to v5 props yet (Hero header, ScheduleLine).
//
// Findings queue empty state lives above FunnelChart per master Section 20.
export default function PlanBriefV5({ vm, v5, metaCampaignId, planId, auditLog }) {
  if (!vm || !v5) return null;
  const bands = v5?.hypothesis?.expected_funnel_bands || null;
  // Same SWR call FindingsQueue uses — SWR dedupes the request so we get
  // shared data without an extra fetch. Falls through to undefined when
  // metaCampaignId is null (pre-push plans).
  const { campaignFunnelStates } = useV5AnalyzerSnapshot(metaCampaignId);
  return (
    <div className="space-y-10">
      <Hero vm={vm} v5={v5} />
      <Section id="strategy" title="Strategy">
        <StrategyParagraph vm={vm} bet={v5?.hypothesis?.bet} />
        <div className="mt-3">
          <AudienceGroups vm={vm} v5AdSets={v5.audienceAdSets} />
        </div>
      </Section>
      <Section id="findings" title="Findings & recommendations">
        <FindingsQueue metaCampaignId={metaCampaignId} planId={planId} />
      </Section>
      <Section id="projections" title="Projected funnel">
        <FunnelChart v5Bands={bands} perAdSetBands={v5.audienceAdSets} funnelStates={campaignFunnelStates} />
      </Section>
      <Section id="test-structure" title="Test structure">
        <TestStructureSummary testStructure={v5.testStructure} />
      </Section>
      <Section id="monitoring">
        <MonitoringSection metaCampaignId={metaCampaignId} isV5 />
      </Section>
      <Section id="advanced">
        <AdvancedDetails vm={vm} v5={v5} auditLog={auditLog} />
      </Section>
    </div>
  );
}

function Hero({ vm, v5 }) {
  return (
    <section id="overview" className="pb-6 border-b border-slate/10 scroll-mt-6 space-y-3.5">
      <ConstraintBanner vm={vm} />
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[20px] font-semibold text-ink leading-tight">{vm.campaign.name}</h1>
        </div>
        <ProductCard vm={vm} />
      </header>
      <VerdictCard vm={vm} v5={v5} />
      <StatsPanels vm={vm} v5={v5} />
    </section>
  );
}

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-6">
      {title && <h2 className="text-[15px] font-semibold text-ink mb-2">{title}</h2>}
      {children}
    </section>
  );
}
