"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { computeTestPlan, computeRecommendedTotalBudget } from "@/lib/ads/business/computeBudgetImpact";
import { getSeasonalContext } from "@/playbooks/seasonalityMultipliers";
import BudgetStrengthIndicator from "./BudgetStrengthIndicator";
import ProfitabilityInsight from "./ProfitabilityInsight";
import BudgetClarification from "./BudgetClarification";
import IntakeFooter from "./IntakeFooter";

const MIN_TOTAL = 5000;   // $50
const MAX_TOTAL = 500000;  // $5,000
const STEP = 5000;         // $50 steps
const fmt = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;

const THUMB_COLORS = {
  stuck: "#F4A798",
  slow: "#7d8791",
  exits: "#795da5",
};

/**
 * Budget step — total-budget-first slider.
 * Derives daily pacing + test window from computeTestPlan().
 */
export default function BudgetImpactSimulator({
  product,
  objectiveKey = "OUTCOME_SALES",
  industryCategory,
  extractedBudget,
  pixelData = null,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const productArgs = useMemo(() => ({
    marginPercent: product?.marginPercent || product?.margin_percent || null,
    priceCents: product?.priceCents || product?.price_cents || null,
  }), [product]);

  // Ambiguous budget needs clarification before showing slider
  const [clarifying, setClarifying] = useState(
    () => !!(extractedBudget?._rawPeriod === "ambiguous" && extractedBudget?._rawAmount)
  );

  const [totalBudgetCents, setTotalBudgetCents] = useState(() => {
    if (extractedBudget?.totalBudgetCents) return extractedBudget.totalBudgetCents;
    if (extractedBudget?.dailyCents) return extractedBudget.dailyCents * 14;
    const { totalBudgetCents: rec } = computeRecommendedTotalBudget({
      objectiveKey, ...productArgs, industryCategory,
    });
    return Math.min(Math.max(rec, MIN_TOTAL), MAX_TOTAL);
  });

  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef(null);

  const pixelCPA = useMemo(() => {
    if (!pixelData?.eventStats?.purchaseCPA) return null;
    const cpa = pixelData.eventStats.purchaseCPA;
    return {
      purchaseCpaCents: cpa.last30Days || cpa.last90Days,
      purchaseCount: pixelData.eventStats.events?.find((e) => e.eventType === "Purchase")?.count || 0,
      dataAgeDays: cpa.last30Days ? 15 : 60,
    };
  }, [pixelData]);

  const testPlan = useMemo(() => computeTestPlan({
    totalBudgetCents, objectiveKey, ...productArgs, industryCategory, pixelCPA,
  }), [totalBudgetCents, objectiveKey, productArgs, industryCategory, pixelCPA]);

  const handleSlider = useCallback((e) => setTotalBudgetCents(Number(e.target.value)), []);

  const startEditing = useCallback(() => {
    if (disabled) return;
    setEditValue(String(Math.round(totalBudgetCents / 100)));
    setEditing(true);
  }, [totalBudgetCents, disabled]);

  const commitEdit = useCallback(() => {
    const parsed = parseInt(editValue, 10);
    if (parsed && parsed >= 50) {
      setTotalBudgetCents(Math.max(parsed * 100, MIN_TOTAL));
    }
    setEditing(false);
  }, [editValue]);

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const handleClarify = useCallback((resolved) => {
    setTotalBudgetCents(Math.min(Math.max(resolved.totalBudgetCents || MIN_TOTAL, MIN_TOTAL), MAX_TOTAL));
    setClarifying(false);
  }, []);

  const handleConfirm = useCallback(() => {
    onSelect?.({
      totalBudgetCents,
      dailyCents: testPlan.dailyCents,
      durationDays: testPlan.durationDays,
      budgetType: "lifetime",
      label: testPlan.label,
    });
  }, [totalBudgetCents, testPlan, onSelect]);

  const thumbColor = THUMB_COLORS[testPlan.impact.learningStatus] || THUMB_COLORS.stuck;

  if (clarifying) {
    return (
      <div className="space-y-4">
        <BudgetClarification amountCents={extractedBudget._rawAmount} onResolve={handleClarify} />
        <IntakeFooter onBack={onPrev} disabled={disabled} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Slider with click-to-edit total */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          {editing ? (
            <div className="flex items-baseline gap-0.5">
              <span className="text-[20px] font-semibold text-ink">$</span>
              <input ref={inputRef} type="number" min={50} value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditing(false); }}
                className="w-24 text-[20px] font-semibold text-ink bg-transparent border-b-2 border-plum/60 outline-none
                  [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <span className="text-[13px] font-normal text-slate ml-1">total</span>
            </div>
          ) : (
            <button type="button" onClick={startEditing} disabled={disabled}
              className="group/edit flex items-baseline gap-1.5 text-[20px] font-semibold text-ink border-b border-dashed border-slate/30 hover:border-plum/50 transition-colors cursor-text">
              {fmt(totalBudgetCents)}<span className="text-[13px] font-normal text-slate ml-1">total</span>
              <PencilSquareIcon className="w-4 h-4 text-plum/50 group-hover/edit:text-plum transition-colors mb-0.5" />
            </button>
          )}
          <span className="text-[13px] text-slate">
            {testPlan.phasedPlan?.remaining
              ? <>~{fmt(testPlan.phasedPlan.phase1.dailyCents)}/day for 7 days, then ~{fmt(testPlan.phasedPlan.remaining.dailyCents)}/day for {testPlan.phasedPlan.remaining.durationDays} days</>
              : <>~{fmt(testPlan.dailyCents)}/day for 7 days</>}
          </span>
        </div>
        <input type="range" min={MIN_TOTAL} max={MAX_TOTAL} step={STEP} value={totalBudgetCents}
          onChange={handleSlider} disabled={disabled}
          style={{ "--thumb-color": thumbColor }}
          className="w-full h-1.5 bg-slate/15 rounded-full appearance-none cursor-pointer
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5
            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--thumb-color)] [&::-webkit-slider-thumb]:cursor-pointer
            [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:transition-colors [&::-webkit-slider-thumb]:duration-200" />
        <div className="flex items-center justify-between text-[11px] text-slate/50">
          <span>{fmt(MIN_TOTAL)}</span>
          <span>{fmt(MAX_TOTAL)}</span>
        </div>
      </div>

      <div className="space-y-0.5">
        {getSeasonalContext(industryCategory) && (
          <p className="text-[10px] leading-snug text-amber-600">
            {getSeasonalContext(industryCategory)}
          </p>
        )}
        {pixelData?.pixelName && (
          <p className="text-[10px] leading-snug text-ink/40">
            Using data from your {pixelData.pixelName} pixel to personalize estimates.
          </p>
        )}
        <p className="text-[10px] leading-snug text-ink/30 italic">
          Industry estimates based on US market data.
        </p>
      </div>

      <BudgetStrengthIndicator learningStatus={testPlan.impact.learningStatus} impact={testPlan.impact}
        objectiveKey={objectiveKey} industryCategory={industryCategory}
        priceCents={productArgs.priceCents} cpaSource={testPlan.impact.cpaSource}
        phasedPlan={testPlan.phasedPlan} />

      {objectiveKey === "OUTCOME_SALES" && (
        <ProfitabilityInsight
          profitabilityStatus={testPlan.impact.profitabilityStatus}
          priceCents={productArgs.priceCents}
          marginPercent={productArgs.marginPercent}
          costPerEventCents={testPlan.impact.costPerEventCents}
        />
      )}

      <IntakeFooter onBack={onPrev} onChatAbout={onChatAbout ? () => onChatAbout("budget") : undefined}
        onContinue={handleConfirm} disabled={disabled} />
    </div>
  );
}
