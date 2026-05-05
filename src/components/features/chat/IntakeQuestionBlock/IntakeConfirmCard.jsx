"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";
import { getDefaultEvent } from "./OptimizationEventSelector";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";

const fmt = (cents) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function recommendEvent(objectiveKey, dailyCents, aovCents, marginPercent, industryCategory) {
  if (objectiveKey !== "OUTCOME_SALES") return getDefaultEvent(objectiveKey);
  if (!dailyCents) return "PURCHASE";

  const impact = computeBudgetImpact({
    dailyCents,
    objectiveKey,
    priceCents: aovCents,
    marginPercent,
    industryCategory,
  });
  const weeklyEvents = impact.estimatedWeeklyEvents;

  return weeklyEvents >= 5 ? "PURCHASE" : "ADD_TO_CART";
}

export default function IntakeConfirmCard({
  answers = {},
  onSubmit,
  onEditStep,
  onChatAbout,
  disabled,
  onPrev,
  suggestedObjective = "OUTCOME_SALES",
  industryCategory,
  discoverySummary,
}) {
  const details = answers.product_details?.products?.[0];
  const budget = answers.budget;
  const economics = answers.brand_economics;

  const optimizationEvent = useMemo(() => recommendEvent(
    suggestedObjective, budget?.dailyCents,
    economics?.aov_cents, economics?.margin_percent, industryCategory,
  ), [suggestedObjective, budget?.dailyCents, economics?.aov_cents, economics?.margin_percent, industryCategory]);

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

  const [notes, setNotes] = useState("");
  const product = answers.product_pick;

  return (
    <div className="flex flex-col gap-1.5">
      {/* Campaign context from discovery */}
      {discoverySummary && (
        <div className="px-3 py-2.5 text-[13px] text-ink/70 italic border-b border-slate/10">
          {discoverySummary}
        </div>
      )}

      {/* Product */}
      <ReviewRow label="Product" onEdit={() => onEditStep?.("product_pick")} disabled={disabled}>
        <div className="flex items-center gap-2 min-w-0">
          {product?.imageUrl && (
            <img
              src={product.imageUrl}
              alt={product.name}
              className="w-8 h-8 rounded object-cover shrink-0 border border-slate/10"
            />
          )}
          <ValueOrEmpty value={product?.name} />
        </div>
      </ReviewRow>

      {/* Ad destination */}
      <ReviewRow label="Destination" onEdit={() => onEditStep?.("product_details")} disabled={disabled}>
        {details?.url
          ? <span className="text-[13px] text-ink break-all">{details.url}</span>
          : <ValueOrEmpty />
        }
      </ReviewRow>

      {/* Unit economics — AOV + margin from brand level */}
      <ReviewRow label="Economics" onEdit={() => onEditStep?.("brand_economics")} disabled={disabled}>
        <ValueOrEmpty value={
          economics?.aov_cents
            ? `${fmt(economics.aov_cents)} AOV · ${economics.margin_percent}% margin`
            : null
        } />
      </ReviewRow>

      {/* Meta pixel — visible for Sales path. Shows pixel name + ID or "Skipped
          (link-click)" when the user opted out. */}
      <ReviewRow label="Meta Pixel" onEdit={() => onEditStep?.("pixel")} disabled={disabled}>
        <ValueOrEmpty value={
          answers.pixel?.skipped
            ? "Skipped — link-click optimization"
            : answers.pixel?.name
              ? `${answers.pixel.name}${answers.pixel.id ? ` (${answers.pixel.id})` : ""}`
              : null
        } />
      </ReviewRow>

      {/* Sub-niche — only shown when the industry required the intake follow-up.
          Absence here means the industry was non-regulated OR user hasn't
          answered (shouldn't happen since step is gated on industry). */}
      {answers.sub_niche && (
        <ReviewRow label="Compliance" onEdit={() => onEditStep?.("sub_niche")} disabled={disabled}>
          <ValueOrEmpty value={answers.sub_niche?.label} />
        </ReviewRow>
      )}

      {/* Ad History */}
      <ReviewRow label="Ad History" onEdit={() => onEditStep?.("historical_data")} disabled={disabled}>
        <div className="text-[13px] text-ink">
          {answers.historical_data?.skipped
            ? `Using ${industryCategory?.toLowerCase() || "industry"} benchmarks`
            : answers.historical_data?.selectedCampaigns?.length > 0
              ? answers.historical_data.selectedCampaigns.map((c, i) => (
                  <div key={i}>{c.name}</div>
                ))
              : <ValueOrEmpty />}
        </div>
      </ReviewRow>

      {/* Geo */}
      <ReviewRow label="Location" onEdit={() => onEditStep?.("geo")} disabled={disabled}>
        <ValueOrEmpty value={answers.geo?.label || "United States"} />
      </ReviewRow>

      {/* Customer List */}
      <ReviewRow label="Customer List" onEdit={() => onEditStep?.("customer_list")} disabled={disabled}>
        <ValueOrEmpty value={
          answers.customer_list?.skipped
            ? "Skipped"
            : answers.customer_list?.label || null
        } />
      </ReviewRow>

      {/* Budget */}
      <ReviewRow label="Budget" onEdit={() => onEditStep?.("budget")} disabled={disabled}>
        <ValueOrEmpty value={budget?.label} />
      </ReviewRow>

      {/* Additional notes */}
      <div className="px-3 pt-3 mt-1 border-t border-slate/10">
        <label className="text-[12px] text-slate/60 mb-1.5 block">Additional context</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={disabled}
          placeholder={'e.g. "We\'re running a sale this weekend" or "Target women 25-40 in the US"'}
          rows={2}
          className="w-full text-[13px] text-ink placeholder:text-slate/35 bg-slate/5 border border-slate/15 rounded-lg px-3 py-2 resize-none focus:outline-none focus:border-plum/40 transition-colors"
        />
      </div>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={() => onSubmit?.({ objective: suggestedObjective, optimizationEvent, additional_notes: notes.trim() || undefined })}
        continueLabel="Draft my campaign plan"
        disabled={disabled}
      />
    </div>
  );
}

function ReviewRow({ label, children, onEdit, disabled }) {
  return (
    <div className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-slate/5 transition-colors group">
      <span className="text-[12px] text-slate/60 w-24 shrink-0 pt-0.5">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
      <button
        type="button"
        onClick={onEdit}
        disabled={disabled}
        className="text-slate/25 hover:text-slate/50 group-hover:text-slate/40 transition-colors shrink-0 pt-0.5"
      >
        <PencilSquareIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function ValueOrEmpty({ value }) {
  if (value) return <span className="text-[13px] text-ink">{value}</span>;
  return <span className="text-[13px] text-slate/40 italic">Not set</span>;
}
