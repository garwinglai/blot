"use client";

import { getBudgetTier } from "@/lib/ads/business/tiers";
import { maxProductsForBudget } from "@/playbooks/productBudgetPlaybook";

const PERIOD_LABELS = {
  daily: "/day",
  weekly: "/wk",
  monthly: "/mo",
  total: " total",
};

export default function CampaignStructureChart({ plan }) {
  const pd = plan?.plan_data || {};
  const adSets = pd.ad_sets || [];
  if (adSets.length === 0) return null;

  const budgetCents = pd.budget_cents || 0;
  const period = pd.budget_period || "daily";
  const periodLabel = PERIOD_LABELS[period] || "/day";
  const tier = pd.budget_tier || getBudgetTier(budgetCents);
  const maxCreatives = maxProductsForBudget(budgetCents, tier);
  const campaignName = pd.campaign_name || "Campaign";

  // Check if splits sum to 100%
  const totalSplit = adSets.reduce((sum, as) => sum + (as.budget_split_pct || 0), 0);
  const splitWarning = totalSplit > 0 && totalSplit !== 100;

  return (
    <div className="px-4 pb-4">
      <p className="text-[11px] uppercase tracking-wide text-slate/60 mb-2">Campaign Structure</p>
      <div className="text-sm font-medium text-ink mb-2">{campaignName}</div>
      {splitWarning && (
        <p className="text-[11px] text-apricot mb-2">
          Budget splits sum to {totalSplit}% (should be 100%)
        </p>
      )}
      <div className="pl-2 space-y-2">
        {adSets.map((as, i) => {
          const splitPct = as.budget_split_pct || 0;
          const dollars = ((budgetCents * splitPct) / 10000).toFixed(0);
          return (
            <div key={i} className="border-l-2 border-slate/20 pl-3">
              <p className="text-sm text-ink">
                {as.name}
                <span className="text-slate text-xs ml-1.5">
                  ({splitPct}%) ${dollars}{periodLabel}
                </span>
              </p>
              <p className="text-xs text-slate/60 mt-0.5">
                Up to {maxCreatives} creatives recommended
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
