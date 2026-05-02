"use client";

import StrategyParagraph from "../StrategyParagraph";
import VerdictCard from "../VerdictCard";
import StatsPanels from "../StatsPanels";
import AudienceGroups from "../AudienceGroups";
import FunnelChart from "../FunnelChart";
import MonitoringSection from "../MonitoringSection";
import AdvancedDetails from "../AdvancedDetails";
import ConstraintBanner from "../ConstraintBanner";
import TestStructureSummary from "./TestStructureSummary";
import IntakeSummaryCard from "./IntakeSummaryCard";
import ActionsNeededCard from "./ActionsNeededCard";
import { useV5AnalyzerSnapshot } from "@/hooks/plan";

// v5 plan brief composition. Two-column layout: main plan content (4/5) on
// the left, right rail (1/5) with Actions + Intake on lg+. Below lg the rail
// stacks above the plan content. Findings & recommendations live on the
// Overview tab — the plan stays a clean read of the plan itself.
export default function PlanBriefV5({ vm, v5, metaCampaignId, auditLog, brandKit }) {
  if (!vm || !v5) return null;
  const bands = v5?.hypothesis?.expected_funnel_bands || null;
  const { campaignFunnelStates } = useV5AnalyzerSnapshot(metaCampaignId);
  return (
    <div className="flex flex-col lg:flex-row gap-6">
      <aside className="lg:order-2 lg:w-1/5 lg:shrink-0 space-y-3 lg:sticky lg:top-2 lg:self-start">
        <ActionsNeededCard />
        <IntakeSummaryCard vm={vm} v5={v5} brandKit={brandKit} />
      </aside>

      <div className="lg:order-1 lg:flex-1 min-w-0 space-y-10">
        <Section id="summary" title="Summary">
          <StrategyParagraph vm={vm} bet={v5?.hypothesis?.bet} brandKit={brandKit} />
          <div className="mt-3">
            <AudienceGroups vm={vm} v5AdSets={v5.audienceAdSets} />
          </div>
        </Section>
        <Hero vm={vm} v5={v5} />
        <Section id="projections" title="Projected funnel">
          <ProjectionTrustNote bands={bands} seasonalityNote={v5?.hypothesis?.seasonality_note} />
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
    </div>
  );
}

function Hero({ vm, v5 }) {
  return (
    <section id="overview" className="pb-6 border-b border-slate/10 scroll-mt-6 space-y-3.5">
      <ConstraintBanner vm={vm} />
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

// Trust note above the funnel table. Surfaces the confidence story so the
// user understands these are assumptions, not promises — Blot replaces them
// with their own results once 7 days of spend is in. Confidence summary
// pulls from the highest-confidence layer present in the bands array.
function ProjectionTrustNote({ bands, seasonalityNote }) {
  const confidences = Array.isArray(bands) ? bands.map((b) => b?.confidence).filter(Boolean) : [];
  const hasHigh = confidences.includes("high");
  const hasModerate = confidences.includes("moderate");
  const summary = hasHigh
    ? "Mostly high-confidence rows from your past campaigns or Blot platform data."
    : hasModerate
      ? "Mostly industry estimates conditioned on your category. Lower rows fall back to cross-industry medians."
      : "Industry-wide starting estimates. Your AOV, margin, and audience aren't factored in yet.";
  return (
    <div className="mb-3 space-y-1.5 text-[12px] text-slate leading-relaxed">
      <p>
        These are starting assumptions, not promises. {summary} Blot replaces each row with your actual numbers as your campaign runs — tap any row to see its source.
      </p>
      {seasonalityNote && (
        <p className="text-ink/75">{seasonalityNote}</p>
      )}
    </div>
  );
}
