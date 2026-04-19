"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { computeBudgetImpact, computeRecommendedTotalBudget } from "@/lib/ads/business/computeBudgetImpact";
import { computeProfitabilityCheck, extractBenchmarkMetrics } from "@/lib/ads/business/profitabilityCheck";
import {
  rollupMetricsFromCampaigns,
  buildCalibratedMetricsPayload,
  resolveCalibratedMetrics,
} from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import BudgetStrengthIndicator from "./BudgetStrengthIndicator";
import IntakeFooter from "./IntakeFooter";
import { useProductLearnings } from "@/hooks/products/useProductLearnings";

const MIN_TOTAL = 5000;   // $50
const MAX_TOTAL = 1000000; // $10,000
const STEP = 5000;         // $50
const fmt = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;

/**
 * Budget step — simplified total budget collection.
 * Collects total budget via slider, shows budget tip + Blot's minimum.
 */
export default function BudgetImpactSimulator({
  product,
  objectiveKey = "OUTCOME_SALES",
  industryCategory,
  extractedBudget,
  historicalData = null,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const productArgs = useMemo(() => ({
    marginPercent: product?.marginPercent || product?.margin_percent || null,
    priceCents: product?.priceCents || product?.price_cents || null,
  }), [product]);

  const pastCampaignData = useMemo(() => {
    const agg = historicalData?.aggregateCPA;
    if (!agg?.eventCpaCents && !agg?.purchaseCpaCents) return null;
    return {
      eventCpaCents: agg.eventCpaCents ?? agg.purchaseCpaCents,
      eventCount: agg.eventCount ?? agg.purchaseCount,
      dataAgeDays: agg.dataAgeDays,
      objectiveKey: historicalData.objectiveKey || null,
    };
  }, [historicalData]);

  // User stated a rate ($/day, $/week, $/month) vs a total (explicit or ambiguous)
  const userRate = extractedBudget?._userRate;
  const period = extractedBudget?._rawPeriod;
  const isTotalBudget = (period === "lifetime" || period === "total" || period === "ambiguous") && extractedBudget?._rawAmount;

  const [totalBudgetCents, setTotalBudgetCents] = useState(() => {
    if (isTotalBudget) {
      const amt = extractedBudget.totalBudgetCents || extractedBudget._rawAmount;
      return Math.min(Math.max(amt, MIN_TOTAL), MAX_TOTAL);
    }
    return 0;
  });

  const contextMessage = useMemo(() => {
    if (isTotalBudget) return null;
    if (userRate?.period === "daily") return `You mentioned ${fmt(userRate.amountCents)}/day. What's your total budget for this campaign?`;
    if (userRate?.period === "weekly") return `You mentioned ${fmt(userRate.amountCents)}/week. What's your total budget for this campaign?`;
    if (userRate?.period === "monthly") return `You mentioned ${fmt(userRate.amountCents)}/month. What's your total budget for this campaign?`;
    return "What's your total budget for this campaign?";
  }, [userRate, isTotalBudget]);

  // Click-to-edit
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef(null);

  const startEditing = useCallback(() => {
    if (disabled) return;
    setEditValue(String(Math.round(totalBudgetCents / 100)));
    setEditing(true);
  }, [totalBudgetCents, disabled]);

  const commitEdit = useCallback(() => {
    const parsed = parseInt(editValue, 10);
    if (parsed && parsed >= 50) {
      setTotalBudgetCents(Math.min(Math.max(parsed * 100, MIN_TOTAL), MAX_TOTAL));
    }
    setEditing(false);
  }, [editValue]);

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  // Blot's minimum — independent of slider, based on product economics + 50 events/week
  const blotMinimum = useMemo(() => computeRecommendedTotalBudget({
    objectiveKey, ...productArgs, industryCategory,
  }), [objectiveKey, productArgs, industryCategory]);

  // Slider-driven impact for the strength indicator
  const dailyCents = Math.round(totalBudgetCents / 7);
  const durationDays = 7; // Phase 1 budget — 7 days for the initial test window
  const impact = useMemo(() => {
    if (dailyCents <= 0) return { estimatedWeeklyEvents: 0 };
    return computeBudgetImpact({
      dailyCents, objectiveKey, ...productArgs, industryCategory, pastCampaignData,
    });
  }, [dailyCents, objectiveKey, productArgs, industryCategory, pastCampaignData]);

  // Profitability verdict — the central viability gate (Phase 2 + Phase 3).
  // Resolves CPM/CTR/CVR via the same Bayesian blend the server uses at plan
  // generation, so the verdict the user sees here matches what gets persisted
  // in plan_data.predictions. ROAS is independent of budget so the verdict
  // is stable across slider movements, but per-sale projections scale with the funnel.
  const resolvedMetrics = useMemo(() => {
    const industryMetrics = extractBenchmarkMetrics(lookupIndustryBenchmarks(industryCategory));
    // If the user picked past campaigns in step 3, run the rollup and let the
    // shared resolver Bayesian-blend it with industry. Same logic as the server.
    let planCalibrated = null;
    const pastCampaigns = historicalData?.selectedCampaigns || [];
    if (pastCampaigns.length > 0 && pastCampaigns[0]?.insights) {
      const rollup = rollupMetricsFromCampaigns({
        campaigns: pastCampaigns,
        currentObjective: objectiveKey,
      });
      planCalibrated = buildCalibratedMetricsPayload(rollup, "past_campaigns");
    }
    return resolveCalibratedMetrics({
      planCalibrated,
      industryMetrics,
      currentObjective: objectiveKey,
    });
  }, [historicalData, objectiveKey, industryCategory]);

  const predictions = useMemo(() => {
    if (dailyCents <= 0) return null;
    return computeProfitabilityCheck({
      aovCents: productArgs.priceCents,
      marginPercent: productArgs.marginPercent,
      cpmCents: resolvedMetrics.cpmCents,
      ctrPct: resolvedMetrics.ctrPct,
      cvrPct: resolvedMetrics.cvrPct,
      dailyBudgetCents: dailyCents,
      durationDays,
    });
  }, [dailyCents, durationDays, productArgs, resolvedMetrics]);

  // Phase 4C: fetch prior product_learnings for this product and run the same
  // Bayesian blend the server does at plan generation. Null-safe for first-time
  // campaigns (no rows → no surfacing).
  // Use dbId (products.id UUID) not id (shopify_product_id which is
  // "manual-<timestamp>" for manually-entered products — not a valid UUID).
  // Prior is the current campaign's projected CPA (from predictions), same as
  // the server-side blend — a real forecast, not the break-even constraint.
  const projectedCpaCents = predictions?.projectedConversions > 0
    ? Math.round(predictions.totalSpendCents / predictions.projectedConversions)
    : null;
  const { applied: learningsApplied } = useProductLearnings(
    product?.dbId || null,
    {
      projectedCpaCents,
      breakEvenCpaCents: predictions?.breakEvenCpaCents || null, // fallback
      objective: objectiveKey,
    },
  );

  const handleConfirm = useCallback(() => {
    onSelect?.({
      totalBudgetCents,
      dailyCents: Math.round(totalBudgetCents / 7),
      durationDays: 7,
      budgetType: "lifetime",
      label: `${fmt(totalBudgetCents)} total`,
    });
  }, [totalBudgetCents, onSelect]);

  return (
    <div className="space-y-4">
      {contextMessage && (
        <p className="text-[13px] text-ink/60">{contextMessage}</p>
      )}

      <BudgetSlider
        totalBudgetCents={totalBudgetCents}
        editing={editing}
        editValue={editValue}
        inputRef={inputRef}
        disabled={disabled}
        onSlider={(e) => setTotalBudgetCents(Number(e.target.value))}
        onStartEdit={startEditing}
        onEditChange={setEditValue}
        onCommitEdit={commitEdit}
        onCancelEdit={() => setEditing(false)}
      />

      <BudgetStrengthIndicator
        predictions={predictions}
        metricsSource={resolvedMetrics.source}
        pastWeight={resolvedMetrics.pastWeight}
        weeklyEvents={impact.estimatedWeeklyEvents}
        objectiveKey={objectiveKey}
        blotMinimum={blotMinimum}
        priceCents={productArgs.priceCents}
        industryCategory={industryCategory}
        historicalLearnings={learningsApplied}
      />

      <IntakeFooter onBack={onPrev} onChatAbout={onChatAbout ? () => onChatAbout("budget") : undefined}
        onContinue={handleConfirm} continueDisabled={totalBudgetCents <= 0} disabled={disabled} />
    </div>
  );
}

function BudgetSlider({
  totalBudgetCents, editing, editValue, inputRef, disabled,
  onSlider, onStartEdit, onEditChange, onCommitEdit, onCancelEdit,
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline">
        {editing ? (
          <div className="flex items-baseline gap-0.5">
            <span className="text-[20px] font-semibold text-ink">$</span>
            <input ref={inputRef} type="number" min={50} max={10000} value={editValue}
              onChange={(e) => onEditChange(e.target.value)}
              onBlur={onCommitEdit}
              onKeyDown={(e) => { if (e.key === "Enter") onCommitEdit(); if (e.key === "Escape") onCancelEdit(); }}
              className="w-24 text-[20px] font-semibold text-ink bg-transparent border-b-2 border-plum/60 outline-none
                [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
            <span className="text-[13px] font-normal text-slate ml-1">total</span>
          </div>
        ) : (
          <button type="button" onClick={onStartEdit} disabled={disabled}
            className="group/edit flex items-baseline gap-1.5 text-[20px] font-semibold text-ink border-b border-dashed border-slate/30 hover:border-plum/50 transition-colors cursor-text">
            {fmt(totalBudgetCents)}<span className="text-[13px] font-normal text-slate ml-1">total</span>
            <PencilSquareIcon className="w-4 h-4 text-plum/50 group-hover/edit:text-plum transition-colors mb-0.5" />
          </button>
        )}
      </div>
      <input type="range" min={MIN_TOTAL} max={MAX_TOTAL} step={STEP} value={totalBudgetCents}
        onChange={onSlider} disabled={disabled}
        className="w-full h-1.5 bg-slate/15 rounded-full appearance-none cursor-pointer
          [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5
          [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-plum [&::-webkit-slider-thumb]:cursor-pointer
          [&::-webkit-slider-thumb]:shadow-sm" />
      <div className="flex items-center justify-between text-[11px] text-slate/50">
        <span>{fmt(MIN_TOTAL)}</span>
        <span>{fmt(MAX_TOTAL)}</span>
      </div>
    </div>
  );
}
