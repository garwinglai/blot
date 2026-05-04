"use client";

import StrategyParagraph from "../StrategyParagraph";
import AudienceGroups from "../AudienceGroups";
import FunnelChart from "../FunnelChart";
import MonitoringSection from "../MonitoringSection";
import AdvancedDetails from "../AdvancedDetails";
import { useV5AnalyzerSnapshot } from "@/hooks/plan";

// v5 plan brief composition. Single-column read of the plan as Blot sees it.
// Findings & recommendations live on the Overview tab — the plan stays a
// clean read of the plan itself.
export default function PlanBriefV5({ vm, v5, metaCampaignId, auditLog, brandKit }) {
  if (!vm || !v5) return null;
  const bands = v5?.hypothesis?.expected_funnel_bands || null;
  const { campaignFunnelStates } = useV5AnalyzerSnapshot(metaCampaignId);
  return (
    <div className="space-y-10">
      <Section id="summary" title="Summary">
        <StrategyParagraph vm={vm} bet={v5?.hypothesis?.bet} brandKit={brandKit} />
        <div className="mt-8">
          <AudienceGroups vm={vm} />
        </div>
        <div className="mt-8">
          <h3 className="text-[15px] font-semibold text-ink mb-2">Projections</h3>
          <ProjectionTrustNote bands={bands} seasonalityNote={v5?.hypothesis?.seasonality_note} />
          <FunnelChart v5Bands={bands} perAdSetBands={v5.audienceAdSets} funnelStates={campaignFunnelStates} />
        </div>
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

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-6">
      {title && <h2 className="text-[15px] font-semibold text-ink mb-2">{title}</h2>}
      {children}
    </section>
  );
}

// Plain-language trust note. Names the source of the projections and
// promises real numbers as monitoring catches up to spend.
function ProjectionTrustNote({ bands, seasonalityNote }) {
  const confidences = Array.isArray(bands) ? bands.map((b) => b?.confidence).filter(Boolean) : [];
  const hasHigh = confidences.includes("high");
  const hasModerate = confidences.includes("moderate");
  const source = hasHigh
    ? "your past campaigns and Blot platform data"
    : hasModerate
      ? "industry benchmarks for your category"
      : "industry-wide estimates";
  return (
    <div className="mb-3 space-y-1.5 text-[12px] text-slate leading-relaxed">
      <p>
        These are assumptions based on {source}. I'll use real numbers as I continue to monitor your active campaign.
      </p>
      {seasonalityNote && (
        <p className="text-ink/75">{seasonalityNote}</p>
      )}
    </div>
  );
}
