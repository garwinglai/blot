"use client";

import StrategyParagraph from "../StrategyParagraph";
import AudienceGroups from "../AudienceGroups";
import MonitoringSection from "../MonitoringSection";
import AdvancedDetails from "../AdvancedDetails";
import ExpectedOutcomes from "./ExpectedOutcomes";

// v5 plan brief composition. Single-column read of the plan as Blot sees it.
// Findings & recommendations live on the Overview tab — the plan stays a
// clean read of the plan itself.
export default function PlanBriefV5({ vm, v5, metaCampaignId, auditLog, brandKit }) {
  if (!vm || !v5) return null;
  return (
    <div className="space-y-10">
      <Section id="summary" title="Summary">
        <StrategyParagraph vm={vm} bet={v5?.hypothesis?.bet} brandKit={brandKit} />
        <div className="mt-8">
          <AudienceGroups vm={vm} />
        </div>
        <div className="mt-8">
          <h3 className="text-[15px] font-semibold text-ink mb-3">Estimated profitability</h3>
          <ExpectedOutcomes v5={v5} />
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
