"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import IntakeFooter from "./IntakeFooter";
import ObjectiveSelector, { OBJECTIVES } from "./ObjectiveSelector";
import OptimizationEventSelector, { OPTIMIZATION_EVENTS, getDefaultEvent } from "./OptimizationEventSelector";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";

const fmt = (cents) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function recommendEvent(objectiveKey, dailyCents, priceCents, marginPercent, industryCategory, pixelEvents) {
  if (objectiveKey !== "OUTCOME_SALES") return { event: getDefaultEvent(objectiveKey), reason: null };
  if (!dailyCents) return { event: "PURCHASE", reason: null };

  const impact = computeBudgetImpact({ dailyCents, objectiveKey, priceCents, marginPercent, industryCategory });
  const weeklyEvents = impact.estimatedWeeklyEvents;

  let event, reason;
  if (weeklyEvents >= 10) {
    event = "PURCHASE";
    reason = "Your budget gives Meta enough purchase data to find your buyers.";
  } else if (weeklyEvents >= 5) {
    event = "PURCHASE";
    reason = "Purchase data is the strongest signal. Learning will be slower at your budget, but the data quality is worth it.";
  } else {
    event = "ADD_TO_CART";
    reason = `At your budget, Meta would only see ~${Math.round(weeklyEvents)} purchases/week. Add to Cart events cost less, so Meta gets more data to learn from. Switch to Purchase once your pixel warms up.`;
  }

  // If pixel data available and recommended event never fired, fall back to next available
  if (pixelEvents && !pixelEvents.some(e => e.eventType === event && e.count > 0)) {
    const eventsForObjective = OPTIMIZATION_EVENTS[objectiveKey] || [];
    const fallback = eventsForObjective.find(e => e.key !== event && pixelEvents.some(pe => pe.eventType === e.key && pe.count > 0));
    if (fallback) {
      reason = `Your pixel hasn't recorded ${event} events yet. Using ${fallback.label} instead for faster learning.`;
      event = fallback.key;
    }
  }

  return { event, reason };
}

export default function IntakeConfirmCard({
  answers = {},
  onSubmit,
  onCancel,
  onEditStep,
  onChatAbout,
  disabled,
  onPrev,
  suggestedObjective = "OUTCOME_SALES",
  industryCategory,
}) {
  const details = answers.product_details?.products?.[0];
  const budget = answers.budget;

  const pixelEvents = answers.pixel_verify?.eventStats?.events || null;
  const rec = useMemo(() => recommendEvent(
    suggestedObjective, budget?.dailyCents,
    details?.price_cents, details?.margin_percent, industryCategory, pixelEvents,
  ), [suggestedObjective, budget?.dailyCents, details?.price_cents, details?.margin_percent, industryCategory, pixelEvents]);

  const [objective, setObjective] = useState(suggestedObjective);
  const [optimizationEvent, setOptimizationEvent] = useState(rec.event);
  const [editingObjective, setEditingObjective] = useState(false);
  const [editingEvent, setEditingEvent] = useState(false);

  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // When objective changes, reset event to default for that objective
  const handleObjectiveChange = useCallback((key) => {
    setObjective(key);
    setOptimizationEvent(key === suggestedObjective ? rec.event : getDefaultEvent(key));
    setEditingObjective(false);
  }, [suggestedObjective, rec.event]);

  const product = answers.product_pick;
  const objectiveLabel = OBJECTIVES.find((o) => o.key === objective)?.label || "Sales";
  const eventLabel = OPTIMIZATION_EVENTS[objective]?.find((e) => e.key === optimizationEvent)?.label || optimizationEvent;

  return (
    <div className="flex flex-col gap-1.5">
      {/* Objective */}
      <ReviewRow label="Objective" onEdit={() => setEditingObjective((v) => !v)} disabled={disabled}>
        <span className="text-[13px] font-medium text-ink">{objectiveLabel}</span>
        {objective === suggestedObjective && (
          <span className="text-[10px] text-plum ml-1.5">recommended</span>
        )}
      </ReviewRow>
      {editingObjective && (
        <ObjectiveSelector
          value={objective}
          recommended={suggestedObjective}
          onChange={handleObjectiveChange}
        />
      )}

      {/* Optimization Event */}
      <ReviewRow label="Optimize for" onEdit={() => setEditingEvent((v) => !v)} disabled={disabled}>
        <span className="text-[13px] font-medium text-ink">{eventLabel}</span>
        {optimizationEvent === rec.event && objective === suggestedObjective && (
          <span className="text-[10px] text-plum ml-1.5">recommended</span>
        )}
      </ReviewRow>
      {editingEvent && (
        <OptimizationEventSelector
          value={optimizationEvent}
          recommended={objective === suggestedObjective ? rec.event : getDefaultEvent(objective)}
          onChange={(key) => { setOptimizationEvent(key); setEditingEvent(false); }}
          objectiveKey={objective}
          availablePixelEvents={pixelEvents}
        />
      )}
      {rec.reason && !editingEvent && (
        <p className="text-[11px] leading-snug text-ink/40 px-3 -mt-0.5">{rec.reason}</p>
      )}

      {/* Product */}
      <ReviewRow label="Product" onEdit={() => onEditStep?.("product_pick")} disabled={disabled}>
        <div className="flex items-center gap-2 min-w-0">
          {product?.imageUrl && (
            <img
              src={product.imageUrl}
              alt={product.name}
              className="w-6 h-6 rounded object-cover shrink-0 border border-slate/10"
            />
          )}
          <span className="text-[13px] text-ink truncate">{product?.name || "Not set"}</span>
        </div>
      </ReviewRow>

      {/* Price & Margin */}
      <ReviewRow label="Price & Margin" onEdit={() => onEditStep?.("product_details")} disabled={disabled}>
        <span className="text-[13px] text-ink">
          {details?.price_cents ? fmt(details.price_cents) : "No price"}
          {details?.margin_percent != null ? ` · ${details.margin_percent}% margin` : ""}
          {details?.profit_cents ? ` · ${fmt(details.profit_cents)} profit` : ""}
        </span>
      </ReviewRow>

      {/* Product Link */}
      <ReviewRow label="Product Link" onEdit={() => onEditStep?.("product_details")} disabled={disabled}>
        <span className="text-[13px] text-ink truncate block">
          {details?.url || "Not set"}
        </span>
      </ReviewRow>

      {/* Pixel */}
      <ReviewRow label="Pixel" onEdit={() => onEditStep?.("pixel_verify")} disabled={disabled}>
        <span className="text-[13px] text-ink">
          {answers.pixel_verify?.pixelName || "No pixel"}
          {answers.pixel_verify?.pixelStatus === "active" && (
            <span className="text-[10px] text-emerald-600 ml-1.5">active</span>
          )}
        </span>
      </ReviewRow>

      {/* Budget */}
      <ReviewRow label="Budget" onEdit={() => onEditStep?.("budget")} disabled={disabled}>
        <span className="text-[13px] text-ink">{budget?.label || "Not set"}</span>
      </ReviewRow>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={() => onSubmit?.({ objective, optimizationEvent })}
        continueLabel="Draft my campaign plan"
        onSecondary={onCancel}
        secondaryLabel="Cancel"
        disabled={disabled}
      />
    </div>
  );
}

function ReviewRow({ label, children, onEdit, disabled }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate/5 transition-colors">
      <span className="text-[12px] text-slate/60 w-24 shrink-0">{label}</span>
      <div className="flex-1 min-w-0 flex items-center">{children}</div>
      <button
        type="button"
        onClick={onEdit}
        disabled={disabled}
        className="text-[11px] text-slate/30 hover:text-slate/60 transition-colors shrink-0"
      >
        edit
      </button>
    </div>
  );
}
