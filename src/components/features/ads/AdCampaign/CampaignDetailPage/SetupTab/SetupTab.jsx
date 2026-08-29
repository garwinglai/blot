"use client";

import { useMemo } from "react";
import { useMetaAdSets, useMetaAds } from "@/hooks";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import SetupSection from "./SetupSection";
import BudgetEdit from "./BudgetEdit";
import { campaignRows, adSetRows, adRows, budgetRow } from "./setupRows";

/**
 * Setup — how this campaign is CONFIGURED, as opposed to how it is doing.
 *
 * ⚠️ IT READS META, NOT THE PLAN, AND THAT IS THE WHOLE POINT. When Blot executes an
 * action only the BUDGET mirrors back into plan_data (planBudgetSync); pausing, adding a
 * creative and editing placements do not, and ads were never in the plan at all. So the
 * plan and the live campaign disagree the moment Blot does anything but change a budget,
 * and nothing surfaced it. Reading Meta directly means the drift cannot happen here rather
 * than having to be reconciled — and an imported campaign, which never had a plan, works
 * through exactly the same path as one Blot built.
 *
 * Before launch is the other half of that rule: nothing is real yet, so a draft is the
 * plan's business (PlanAdSetsTab), and this tab does not render.
 *
 * Editing is deliberately narrow for now. Budget goes through the same executor Blot's
 * approval cards use, behind a confirm step; everything else is shown but not editable,
 * because a field with no proven Meta writer behind it must not look like one that has.
 */
export default function SetupTab({ campaignId, campaign, onChanged }) {
  // No insights — this tab is settings only, and asking for spend numbers here would
  // fetch a second, slower payload to render nothing from it.
  // ⚠️ The hook returns `adsets`, lowercase — destructuring `adSets` silently yields
  // undefined and renders a campaign with no ad sets under it.
  const { adsets, isLoading: adSetsLoading, mutate: mutateAdSets } = useMetaAdSets({ campaignId, includeInsights: false });
  const { ads, isLoading: adsLoading } = useMetaAds({ campaignId, includeInsights: false });

  const adsByAdSet = useMemo(() => {
    const map = new Map();
    for (const ad of ads || []) {
      const key = ad.adsetId || ad.adSetId || ad.adsetName;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ad);
    }
    return map;
  }, [ads]);

  if (adSetsLoading || adsLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  const sets = adsets || [];
  // Where the budget lives decides which entity carries an editable budget row — scaling
  // the wrong level is a no-op on Meta under Advantage+ campaign budget.
  const campaignOwnsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);

  return (
    <div className="space-y-3 pb-8">
      <p className="px-1 text-[12px] leading-relaxed text-slate">
        How this campaign is set up on Meta, live. Changes Blot makes show up here too.
      </p>

      <SetupSection
        title={campaign?.name || "Campaign"}
        subtitle="Campaign settings"
        rows={campaignRows(campaign, sets).map((r) =>
          r.label === "Budget" && campaignOwnsBudget
            ? {
              ...r,
              action: (
                <BudgetEdit
                  entityType="campaign"
                  entityId={campaignId}
                  currentCents={campaign.dailyBudget || campaign.lifetimeBudget}
                  isDaily={!!campaign.dailyBudget}
                  onSaved={() => { mutateAdSets(); onChanged?.(); }}
                />
              ),
            }
            : r,
        )}
      />

      {sets.map((adSet) => {
        const own = budgetRow(adSet);
        const rows = adSetRows(adSet).map((r) =>
          r.label === "Budget" && own.value && !campaignOwnsBudget
            ? {
              ...r,
              action: (
                <BudgetEdit
                  entityType="adset"
                  entityId={adSet.id}
                  currentCents={adSet.dailyBudget || adSet.lifetimeBudget}
                  isDaily={!!adSet.dailyBudget}
                  onSaved={() => { mutateAdSets(); onChanged?.(); }}
                />
              ),
            }
            : r,
        );
        const children = adsByAdSet.get(adSet.id) || [];
        return (
          <SetupSection key={adSet.id} title={adSet.name} subtitle="Ad set" rows={rows}>
            {children.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-slate/8 pt-3">
                {children.map((ad) => (
                  <SetupSection key={ad.id} dense defaultOpen={false} title={ad.name} subtitle="Ad" rows={adRows(ad)} />
                ))}
              </div>
            )}
          </SetupSection>
        );
      })}

      {sets.length === 0 && (
        <p className="px-1 py-8 text-center text-[13px] text-slate">
          No ad sets on this campaign yet.
        </p>
      )}
    </div>
  );
}
