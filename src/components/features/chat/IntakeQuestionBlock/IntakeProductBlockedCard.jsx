"use client";

import { ClockIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

const TYPE_LABELS = {
  service: "service",
  subscription: "subscription",
};

/**
 * Terminal card shown when the picked product's type isn't yet supported by
 * Blot's plan generator (today: service, subscription). The user resets their
 * product pick to choose a different one — same outcome the plan generator's
 * v5_path_only error path would surface, but caught at intake time so the
 * user doesn't waste 5 more steps before hearing it.
 */
export default function IntakeProductBlockedCard({
  productType,
  productName,
  onResetPick,
  onPrev,
  disabled,
}) {
  const typeLabel = TYPE_LABELS[productType] || "this campaign type";

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 px-1">
        <div className="w-8 h-8 rounded-full bg-plum/10 flex items-center justify-center shrink-0 mt-0.5">
          <ClockIcon className="w-4 h-4 text-plum" />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink">Coming soon</p>
          <p className="text-[12px] text-ink/65 leading-snug mt-1">
            Blot only generates plans for ecommerce sales campaigns today
            {productName ? <> — <span className="text-ink/80">{productName}</span> is set as a {typeLabel}</> : ` (yours is set as a ${typeLabel})`}.
            We'll let you know when {typeLabel} campaigns are ready.
          </p>
          <p className="text-[12px] text-ink/55 leading-snug mt-2">
            If this product fits a different type, update it and try again.
          </p>
        </div>
      </div>
      <IntakeFooter
        onBack={onPrev}
        onContinue={onResetPick}
        continueLabel="Pick a different product"
        disabled={disabled}
      />
    </div>
  );
}
