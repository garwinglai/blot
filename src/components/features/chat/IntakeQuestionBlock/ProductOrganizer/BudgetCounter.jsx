import { getProductCountSuggestion } from "@/playbooks/productBudgetPlaybook";
import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";

/**
 * Budget-aware dual counter: products + images.
 * Informational only — never blocks.
 */
export default function BudgetCounter({ groupCount, budgetCents, imageCount = 0 }) {
  if (!budgetCents) return null;

  const { recommended: maxProducts, message: productMessage } = getProductCountSuggestion({
    productCount: groupCount,
    budgetCents,
  });

  const tier = getBudgetTier(budgetCents);
  const tierDef = BUDGET_TIERS[tier];
  const maxImages = tierDef.creatives.max;
  const imageExceeded = imageCount > maxImages;
  const imageMessage = imageExceeded
    ? `Each image becomes a separate ad. At this budget, Meta recommends ${tierDef.creatives.min}–${maxImages} creatives so each gets enough delivery to exit the learning phase.`
    : null;

  const warning = productMessage || imageMessage;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3 text-[12px] text-slate/60">
        <span>
          <span className={`font-medium ${productMessage ? "text-amber-600" : "text-emerald-600"}`}>
            {groupCount}/{maxProducts}
          </span>
          {" "}products
        </span>
        <span>
          <span className={`font-medium ${imageExceeded ? "text-amber-600" : "text-emerald-600"}`}>
            {imageCount}/{maxImages}
          </span>
          {" "}images
        </span>
        <span className="text-slate/40">for your budget</span>
      </div>
      {warning && (
        <p className="text-[11px] leading-snug text-amber-600/80 max-w-[420px]">
          {productMessage || imageMessage}
        </p>
      )}
    </div>
  );
}
