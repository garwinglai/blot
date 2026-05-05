"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { recommendGoalOptions } from "@/playbooks/goalRecommendationPlaybook";
import IndustryHeader from "./IndustryHeader";
import InputsRow from "./InputsRow";
import ObjectivePicker from "./ObjectivePicker";
import ProjectionTable from "./ProjectionTable";
import { buildProjection, listAvailableObjectives } from "./buildProjection";

export default function IndustryInfoTab({
  industryLabel,
  aovCents: initialAov,
  marginPercent: initialMargin,
  sourceUrl,
  onBusinessUpdate,
}) {
  const [aovCents, setAovCents] = useState(initialAov);
  const [marginPercent, setMarginPercent] = useState(initialMargin);
  const [dailyDollars, setDailyDollars] = useState(20);

  useEffect(() => {
    setAovCents(initialAov);
  }, [initialAov]);

  useEffect(() => {
    setMarginPercent(initialMargin);
  }, [initialMargin]);

  const available = useMemo(() => listAvailableObjectives(industryLabel), [industryLabel]);

  const recommended = useMemo(() => {
    if (!industryLabel) return "OUTCOME_SALES";
    const picks = recommendGoalOptions({ industry: industryLabel, website_url: sourceUrl }).topPicks;
    const top = picks[0]?.objectiveKey;
    if (top && available.includes(top)) return top;
    return available[0] || "OUTCOME_SALES";
  }, [industryLabel, sourceUrl, available]);

  const [objective, setObjective] = useState(recommended);
  useEffect(() => {
    setObjective(recommended);
  }, [recommended]);

  const dailyCents = useMemo(() => {
    const n = parseFloat(dailyDollars);
    return isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }, [dailyDollars]);

  const projection = useMemo(
    () => buildProjection({ industryLabel, objective, dailyCents, aovCents, marginPercent }),
    [industryLabel, objective, dailyCents, aovCents, marginPercent]
  );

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

  if (!industryLabel) {
    return (
      <div className="py-12 text-center text-slate">
        <p className="text-sm">Industry projections will appear when you import your website.</p>
      </div>
    );
  }

  const isLowConf = projection.ok && projection.conf === "low";
  const projectionsDescription = isLowConf
    ? `Based on broad-match estimates close to ${industryLabel}. Blot grows smarter as more campaigns run through the platform — your projections will sharpen with real performance data.`
    : `Based on industry benchmarks for ${industryLabel}. Blot grows smarter as more campaigns run through the platform — your projections will sharpen with real performance data.`;

  return (
    <div>
      <IndustryHeader
        industryLabel={industryLabel}
        isPersonalized={aovCents > 0 && marginPercent > 0}
      />

      <InputsRow
        dailyDollars={dailyDollars}
        onDailyChange={(n) => setDailyDollars(n ?? 0)}
        aovCents={aovCents}
        marginPercent={marginPercent}
        onAovChange={handleAovChange}
        onMarginChange={handleMarginChange}
      />

      <h2 className="text-lg font-medium text-ink mt-6 mb-1">Projections</h2>
      <p className="text-xs text-slate/70 leading-relaxed mb-4">{projectionsDescription}</p>

      <ObjectivePicker
        value={objective}
        recommended={recommended}
        available={available}
        onChange={setObjective}
      />

      <ProjectionTable
        rows={projection.ok ? projection.rows : null}
        emptyMessage={
          projection.reason === "no_data"
            ? "Industry benchmark not available for this objective yet."
            : "Add a daily budget to see projections."
        }
      />
    </div>
  );
}
