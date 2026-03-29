import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";

/**
 * Budget-aware image counter — shows how many images fit your budget.
 * Informational only, never blocks.
 */
export default function BudgetCounter({ budgetCents, imageCount = 0 }) {
  if (!budgetCents) return null;

  const tier = getBudgetTier(budgetCents);
  const tierDef = BUDGET_TIERS[tier];
  const maxImages = tierDef.creatives.max;
  const exceeded = imageCount > maxImages;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-[12px] text-slate/60">
        <span>
          <span className={`font-medium ${exceeded ? "text-amber-600" : "text-emerald-600"}`}>
            {imageCount}/{maxImages}
          </span>
          {" "}images for your budget
        </span>
      </div>
      {exceeded && (
        <p className="text-[11px] leading-snug text-amber-600/80 max-w-[420px]">
          Each image becomes a separate ad. At this budget, Meta recommends {tierDef.creatives.min}–{maxImages} creatives so each gets enough delivery to learn.
        </p>
      )}
    </div>
  );
}
