"use client";

import { useState, useEffect, useCallback } from "react";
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
  aovSource,
  aovSampleSize,
  aovWindowDays,
  onBusinessUpdate,
}) {
  const [aovCents, setAovCents] = useState(initialAov);
  const [marginPercent, setMarginPercent] = useState(initialMargin);
  // Local source tag — flips to "manual" the moment a user edits AOV, so
  // the badge updates instantly without waiting for the brand kit refetch.
  const [localSource, setLocalSource] = useState(aovSource || null);

  // Re-sync from props when the parent reloads (e.g. after a Shopify
  // hydration writes a new override). We treat the parent as the source
  // of truth — if the prop changes, adopt it.
  useEffect(() => {
    setAovCents(initialAov);
    setLocalSource(aovSource || null);
  }, [initialAov, aovSource]);

  useEffect(() => {
    setMarginPercent(initialMargin);
  }, [initialMargin]);

  const data = benchmarks || lookupIndustryBenchmarks(industryLabel);

  const handleAovChange = useCallback(
    (val) => {
      setAovCents(val);
      setLocalSource("manual");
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
        aovSource={localSource}
        aovSampleSize={aovSampleSize}
        aovWindowDays={aovWindowDays}
        onAovChange={handleAovChange}
        onMarginChange={handleMarginChange}
      />
      <CostBreakdown
        benchmarks={data}
        aovCents={aovCents}
        marginPercent={marginPercent}
        aovSampleSize={aovSampleSize}
      />

      <BudgetProjection benchmarks={data} />
      <SourcesFooter sources={data.sources} fetchedAt={fetchedAt} />
    </div>
  );
}
