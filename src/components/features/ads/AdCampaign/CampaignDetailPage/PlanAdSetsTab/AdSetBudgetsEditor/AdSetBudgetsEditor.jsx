"use client";

import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { buildAdSetName } from "@/lib/ads/plan/naming";
import BudgetTotals from "./BudgetTotals";

/**
 * Every ad set's budget, in one panel, because under ad-set budgets (ABO) that
 * is the only place the campaign's real spend is visible.
 *
 * ⚠️ THERE IS NO POT TO DIVIDE, AND THE PANEL MUST NOT PRETEND THERE IS. Meta's
 * ad set budgets are independent: raise one and the campaign spends more, it is
 * not taken from a sibling and nothing has to be "found" elsewhere. So this
 * allocates nothing — it collects the amounts, adds them up, and says what that
 * comes to against the budget the plan was built on.
 */
export default function AdSetBudgetsEditor({ isOpen, onClose, planData, onSave }) {
  const adSets = getAdSets(planData);
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const plannedCents = (isLifetime
    ? (planData?.lifetime_budget_cents ?? planData?.budget_cents)
    : (planData?.daily_budget_cents ?? planData?.budget_cents)) || 0;

  // Seeded from what each ad set already spends: its own amount, or the share
  // its split percentage was worth — the same number push would have sent.
  const seed = adSets.map((a) => {
    if (Number(a?.budget_cents) > 0) return dollars(a.budget_cents);
    const pct = Number(a?.budget_split_pct) > 0 ? Number(a.budget_split_pct) : 100 / (adSets.length || 1);
    return dollars(Math.round((plannedCents * pct) / 100));
  });
  const [draft, setDraft] = useSeedOnOpen(isOpen, seed);

  const cents = draft.map((d) => Math.round((Number(String(d).replace(/[^0-9.]/g, "")) || 0) * 100));
  const total = cents.reduce((sum, c) => sum + c, 0);
  const everySetFunded = cents.length > 0 && cents.every((c) => c > 0);

  return (
    <SettingsDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Ad set budgets"
      description={`Each ad set holds its own budget and keeps it, whether or not it is the one performing. Meta never moves money between them, so ${isLifetime ? "these totals" : "these amounts"} are exactly what each one spends.`}
      onSave={() => onSave(cents)}
      canSave={everySetFunded}
      saveLabel="Save budgets"
    >
      <div className="space-y-2.5">
        {adSets.map((adSet, i) => (
          <label key={adSet?.ad_set_id_local || i} className="block rounded-lg border border-hairline bg-card p-3">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13.5px] font-medium text-ink">
                {buildAdSetName(adSet, { planData })}
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-slate">
                {total > 0 ? `${Math.round((cents[i] / total) * 100)}% of spend` : "—"}
              </span>
            </span>
            <span className="mt-2 flex items-center gap-2 rounded-lg border border-hairline bg-paper px-3 py-2 focus-within:border-plum focus-within:ring-2 focus-within:ring-plum/30">
              <span className="text-[13.5px] text-slate">$</span>
              <input
                inputMode="decimal"
                value={draft[i] ?? ""}
                data-drawer-autofocus={i === 0 ? "" : undefined}
                onChange={(e) => setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))}
                className="min-w-0 flex-1 bg-transparent text-[13.5px] tabular-nums text-ink focus:outline-none"
              />
              <span className="shrink-0 text-[13.5px] text-slate">{isLifetime ? "total" : "per day"}</span>
            </span>
          </label>
        ))}
      </div>

      <BudgetTotals totalCents={total} plannedCents={plannedCents} isLifetime={isLifetime} />

      {!everySetFunded && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-slate">
          Every ad set needs an amount above zero. Meta will not take a campaign where one of them has nothing to
          spend.
        </p>
      )}
    </SettingsDrawer>
  );
}

const dollars = (cents) => (cents > 0 ? String(Math.round(cents / 100)) : "");
