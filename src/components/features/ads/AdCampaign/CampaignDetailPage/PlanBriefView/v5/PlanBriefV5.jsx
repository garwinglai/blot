"use client";

import MonitoringSection from "../MonitoringSection";
import AdvancedDetails from "../AdvancedDetails";
import ExpectedOutcomes from "./ExpectedOutcomes";
import PlanContextBlock from "./PlanContext";

// v5 plan brief composition. Summary is a structured context block —
// industry, region, budget, schedule, product economics, attached customer
// list — editable while the plan is in draft, read-only after. Estimated
// profitability sits below as its own section. Findings & recommendations
// live on the Overview tab so this view stays a clean read of the plan
// itself.
export default function PlanBriefV5({ plan, vm, v5, metaCampaignId, auditLog, brandKit }) {
  if (!vm || !v5) return null;
  return (
    <div className="space-y-10">
      <Section id="summary" title="Summary">
        <PlanContextBlock plan={plan} vm={vm} brandKit={brandKit} />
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
