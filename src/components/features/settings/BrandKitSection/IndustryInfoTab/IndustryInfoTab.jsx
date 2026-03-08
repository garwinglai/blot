"use client";

import { useState, useCallback } from "react";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import IndustryHeader from "./IndustryHeader";
import BusinessInputs from "./BusinessInputs";
import CostBreakdown from "./CostBreakdown";
import BudgetProjection from "./BudgetProjection";
import SourcesFooter from "./SourcesFooter";

export default function IndustryInfoTab({
  benchmarks,
  fetchedAt,
  industryLabel,
  aovCents: initialAov,
  marginPercent: initialMargin,
  onBusinessUpdate,
}) {
  const [aovCents, setAovCents] = useState(initialAov);
  const [marginPercent, setMarginPercent] = useState(initialMargin);

  // Prefer stored benchmarks, fall back to curated lookup by label
  const data = benchmarks || lookupIndustryBenchmarks(industryLabel);

  const handleAovChange = useCallback(
    (val) => {
      setAovCents(val);
      onBusinessUpdate?.({ aov_cents_override: val });
    },
    [onBusinessUpdate]
  );

  const handleMarginChange = useCallback(
    (val) => {
      setMarginPercent(val);
      onBusinessUpdate?.({ profit_margin_percent: val });
    },
    [onBusinessUpdate]
  );

  if (!data) {
    return (
      <div className="py-12 text-center text-slate">
        <p className="text-sm">Industry benchmarks will appear when you import your website.</p>
      </div>
    );
  }

  const isPersonalized = aovCents > 0 && marginPercent > 0;

  return (
    <div>
      <IndustryHeader
        industryLabel={industryLabel || data.industry_label || "Your Industry"}
        competitiveness={data.competitiveness}
        isPersonalized={isPersonalized}
      />

      <BusinessInputs
        aovCents={aovCents}
        marginPercent={marginPercent}
        industryCpaCents={data.cpa_cents}
        onAovChange={handleAovChange}
        onMarginChange={handleMarginChange}
      />
      <CostBreakdown benchmarks={data} aovCents={aovCents} marginPercent={marginPercent} />

      <BudgetProjection benchmarks={data} />
      <SourcesFooter sources={data.sources} fetchedAt={fetchedAt} />
    </div>
  );
}
