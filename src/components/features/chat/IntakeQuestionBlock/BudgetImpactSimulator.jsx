"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { buildBlotRecommendations } from "@/lib/ads/business/buildBlotRecommendations";
import BudgetRecommendations from "./BudgetRecommendations";
import BudgetStrengthIndicator from "./BudgetStrengthIndicator";
import IntakeFooter from "./IntakeFooter";

const MIN_DAILY = 500;
const MAX_DAILY = 50000;
const STEP = 500;
const fmt = (cents) => `$${Math.round(cents / 100)}`;

const THUMB_COLORS = {
  stuck: "#F4A798",   // apricot
  slow: "#7d8791",    // slate
  exits: "#795da5",   // plum
};

/**
 * Budget step orchestrator: slider → strength indicator → recommendations → footer.
 * The displayed dollar amount is click-to-edit — no hidden custom input toggle.
 */
export default function BudgetImpactSimulator({
  product,
  objectiveKey = "OUTCOME_SALES",
  industryCategory,
  initialDailyCents,
  recommendedDailyCents,
  userBudget,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  const defaultDaily = initialDailyCents || recommendedDailyCents || 5000;
  const [dailyCents, setDailyCents] = useState(defaultDaily);
  const [durationDays, setDurationDays] = useState(14);
  const [selectedRecId, setSelectedRecId] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef(null);

  const impact = useMemo(() => computeBudgetImpact({
    dailyCents, objectiveKey,
    marginPercent: product?.marginPercent || product?.margin_percent || null,
    priceCents: product?.priceCents || product?.price_cents || null,
    industryCategory,
  }), [dailyCents, objectiveKey, product, industryCategory]);

  const recommendations = useMemo(() => buildBlotRecommendations({
    objectiveKey, costPerEventCents: impact.costPerEventCents, userBudget,
  }), [objectiveKey, impact.costPerEventCents, userBudget]);

  // Auto-select the recommended option on first render
  const didAutoSelect = useRef(false);
  useEffect(() => {
    if (didAutoSelect.current || !recommendations.length) return;
    const rec = recommendations.find((o) => o.tag === "Recommended");
    if (!rec) return;
    didAutoSelect.current = true;
    setDailyCents(rec.dailyCents);
    setDurationDays(rec.durationDays);
    setSelectedRecId(rec.id);
  }, [recommendations]);

  const handleRecSelect = useCallback((opt) => {
    setDailyCents(opt.dailyCents);
    setDurationDays(opt.durationDays);
    setSelectedRecId(opt.id);
  }, []);

  const handleSlider = useCallback((e) => {
    setDailyCents(Number(e.target.value));
    setSelectedRecId(null);
  }, []);

  const startEditing = useCallback(() => {
    if (disabled) return;
    setEditValue(String(Math.round(dailyCents / 100)));
    setEditing(true);
  }, [dailyCents, disabled]);

  const commitEdit = useCallback(() => {
    const parsed = parseInt(editValue, 10);
    if (parsed && parsed >= 5) {
      setDailyCents(Math.max(parsed * 100, MIN_DAILY));
      setSelectedRecId(null);
    }
    setEditing(false);
  }, [editValue]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const totalCents = dailyCents * durationDays;
  const thumbColor = THUMB_COLORS[impact.learningStatus] || THUMB_COLORS.stuck;

  const handleConfirm = useCallback(() => {
    onSelect?.({ dailyCents, durationDays, label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(totalCents)})` });
  }, [dailyCents, durationDays, totalCents, onSelect]);

  return (
    <div className="space-y-4">
      {/* Slider with click-to-edit amount */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          {editing ? (
            <div className="flex items-baseline gap-0.5">
              <span className="text-[20px] font-semibold text-ink">$</span>
              <input ref={inputRef} type="number" min={5} value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditing(false); }}
                className="w-20 text-[20px] font-semibold text-ink bg-transparent border-b-2 border-plum/60 outline-none
                  [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <span className="text-[13px] font-normal text-slate">/day</span>
            </div>
          ) : (
            <button type="button" onClick={startEditing} disabled={disabled}
              className="group/edit flex items-baseline gap-1.5 text-[20px] font-semibold text-ink border-b border-dashed border-slate/30 hover:border-plum/50 transition-colors cursor-text">
              {fmt(dailyCents)}<span className="text-[13px] font-normal text-slate">/day</span>
              <PencilSquareIcon className="w-4 h-4 text-plum/50 group-hover/edit:text-plum transition-colors mb-0.5" />
            </button>
          )}
          <span className="text-[13px] text-slate">{fmt(totalCents)} over {durationDays} days</span>
        </div>
        <input type="range" min={MIN_DAILY} max={MAX_DAILY} step={STEP} value={dailyCents}
          onChange={handleSlider} disabled={disabled}
          style={{ "--thumb-color": thumbColor }}
          className="w-full h-1.5 bg-slate/15 rounded-full appearance-none cursor-pointer
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5
            [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--thumb-color)] [&::-webkit-slider-thumb]:cursor-pointer
            [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:transition-colors [&::-webkit-slider-thumb]:duration-200" />
        <div className="flex items-center justify-between text-[11px] text-slate/50">
          <span>{fmt(MIN_DAILY)}/day</span>
          <span>{fmt(MAX_DAILY)}/day</span>
        </div>
      </div>

      <BudgetStrengthIndicator learningStatus={impact.learningStatus} />

      {/* Blot's recommendations */}
      <div className="space-y-1.5">
        <p className="text-[13px] font-medium text-ink">Blot's Recommendations</p>
        <BudgetRecommendations options={recommendations} selectedId={selectedRecId} onSelect={handleRecSelect} disabled={disabled} />
      </div>

      <IntakeFooter onBack={onPrev} onChatAbout={onChatAbout ? () => onChatAbout("budget") : undefined}
        onContinue={handleConfirm} disabled={disabled} />
    </div>
  );
}
