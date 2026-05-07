"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import IntakeFooter from "./IntakeFooter";

const TYPE_LABELS = {
  physical_product: "physical product",
  digital_product: "digital product",
  service: "service",
  subscription: "subscription",
};

const MODEL_LABELS = {
  product: "ecommerce",
  service: "service",
  saas: "SaaS",
  mixed: "mixed",
  creator: "creator",
  nonprofit: "nonprofit",
};

/**
 * Shown when the user's brand-kit industry implies one business model but the
 * product they picked has a different product_type. We don't choose for them —
 * we surface what we noticed and let them decide whether it's intentional, fix
 * the industry, or fix the product type.
 *
 * "That's intentional" sets answers.business_model_override on the picked
 * product_type, suppresses model-mismatch nags downstream, and advances.
 */
export default function IntakeIndustryProductConflictCard({
  conflict,                // { businessModel, expected, picked }
  industryLabel,
  productName,
  onAcknowledge,           // (override) => void — sets business_model_override and advances
  onChangeIndustry,        // () => void — open BrandKit panel
  onChangeProductType,     // () => void — goBack to product_pick step
  onPrev,
  disabled,
}) {
  const { openPanel } = useWorkspace();
  const pickedLabel = TYPE_LABELS[conflict?.picked] || "this type";
  const modelLabel = MODEL_LABELS[conflict?.businessModel] || conflict?.businessModel;

  const handleChangeIndustry = () => {
    openPanel("brandkit");
    onChangeIndustry?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 px-1">
        <InformationCircleIcon className="w-4 h-4 text-plum/80 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1.5">
          <p className="text-[12px] text-ink/75 leading-snug">
            Your brand says <span className="font-medium text-ink">{modelLabel}</span>
            {industryLabel ? <> ({industryLabel})</> : null}
            , but {productName ? <span className="font-medium text-ink">{productName}</span> : "this product"} is set as a {pickedLabel}.
          </p>
          <p className="text-[12px] text-ink/50 leading-snug">
            If that's on purpose, keep going. Otherwise, fix whichever is off.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 px-1">
        <button
          type="button"
          onClick={handleChangeIndustry}
          disabled={disabled}
          className="text-[12px] font-medium text-paper bg-ink hover:bg-ink/85 disabled:bg-ink/40 px-2.5 py-1 rounded-md transition-colors"
        >
          Change industry
        </button>
        <button
          type="button"
          onClick={onChangeProductType}
          disabled={disabled}
          className="text-[12px] font-medium text-paper bg-ink hover:bg-ink/85 disabled:bg-ink/40 px-2.5 py-1 rounded-md transition-colors"
        >
          Change product type
        </button>
      </div>

      <IntakeFooter
        onBack={onPrev}
        onContinue={onAcknowledge}
        continueLabel="That's intentional, keep going"
        disabled={disabled}
      />
    </div>
  );
}
