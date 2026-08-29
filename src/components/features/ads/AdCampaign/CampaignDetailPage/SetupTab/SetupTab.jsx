"use client";

import { useMemo, useState } from "react";
import { useMetaAdSets, useMetaAds } from "@/hooks";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";
import MoreOptionsSection from "../PlanBriefView/v5/PlanContext/MoreOptionsSection";
import SetupCard from "./SetupCard";
import SetupBudgetModal from "./SetupBudgetModal";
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
 * through exactly the same path as one Blot built. Before launch is the other half of the
 * rule: nothing is real yet, the plan is the truth, and this tab does not render.
 *
 * ⚠️ IT WEARS THE PLAN WIZARD'S CLOTHES ON PURPOSE — same card, same PlanContextRow, same
 * pencil, same "More options". An owner who built a campaign in the draft page already
 * learned that this layout is something you change; a different layout here would have to
 * teach that again, and the first pass at this tab (a definition list of its own design)
 * read as a report nobody would think to touch.
 *
 * Which rows carry a pencil is the honest part: only the ones with a proven Meta writer
 * behind them. A row that opens nothing must not look like a row that does.
 */
export default function SetupTab({ campaignId, campaign, onChanged }) {
  // Settings only — insights would be a second, slower payload rendered nowhere.
  // ⚠️ The hook returns `adsets`, lowercase; `adSets` silently yields undefined.
  const { adsets, isLoading: adSetsLoading, mutate: mutateAdSets } = useMetaAdSets({ campaignId, includeInsights: false });
  const { ads, isLoading: adsLoading } = useMetaAds({ campaignId, includeInsights: false });
  // Which budget modal is open, keyed by entity so two cards can't fight over one flag.
  const [budgetTarget, setBudgetTarget] = useState(null);

  const adsByAdSet = useMemo(() => {
    const map = new Map();
    for (const ad of ads || []) {
      const key = ad.adsetId || ad.adsetName;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ad);
    }
    return map;
  }, [ads]);

  if (adSetsLoading || adsLoading) {
    return <div className="flex items-center justify-center py-16"><LoadingSpinner /></div>;
  }

  const sets = adsets || [];
  // Where the budget LIVES decides which card gets the editable row. Under Advantage+
  // campaign budget Meta splits it, and scaling an ad set is a no-op.
  const campaignOwnsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);

  const rowsFor = (list, editable) =>
    list.map((r) => (
      <PlanContextRow key={r.label} label={r.label} info={r.info} onEdit={editable?.[r.label] || null}>
        <span className="text-ink">{r.value}</span>
      </PlanContextRow>
    ));

  return (
    <div className="space-y-3 pb-8">
      <p className="px-1 text-[12px] leading-relaxed text-slate">
        How this campaign is set up on Meta, live. Changes Blot makes show up here too.
      </p>

      <SetupCard kind="Campaign" title={campaign?.name || "Campaign"}>
        {rowsFor(
          campaignRows(campaign, sets),
          campaignOwnsBudget
            ? { Budget: () => setBudgetTarget({ entityType: "campaign", entityId: campaignId, currentCents: campaign.dailyBudget || campaign.lifetimeBudget, isDaily: !!campaign.dailyBudget }) }
            : null,
        )}
      </SetupCard>

      {sets.map((adSet, i) => {
        const hasOwnBudget = !!budgetRow(adSet).value && !campaignOwnsBudget;
        const children = adsByAdSet.get(adSet.id) || [];
        return (
          <SetupCard key={adSet.id} index={i + 1} kind="Ad set" title={adSet.name}>
            {rowsFor(
              adSetRows(adSet),
              hasOwnBudget
                ? { Budget: () => setBudgetTarget({ entityType: "adset", entityId: adSet.id, currentCents: adSet.dailyBudget || adSet.lifetimeBudget, isDaily: !!adSet.dailyBudget }) }
                : null,
            )}
            {children.length > 0 && (
              <MoreOptionsSection label={`${children.length} ${children.length === 1 ? "ad" : "ads"}`}>
                {children.map((ad) => (
                  <PlanContextRow key={ad.id} label={ad.name}>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      {adRows(ad).map((r) => (
                        <span key={r.label} className="min-w-0 text-[12px] text-slate">
                          <span className="text-slate/70">{r.label}: </span>
                          <span className="text-ink break-words">{r.value}</span>
                        </span>
                      ))}
                    </span>
                  </PlanContextRow>
                ))}
              </MoreOptionsSection>
            )}
          </SetupCard>
        );
      })}

      {sets.length === 0 && (
        <p className="px-1 py-8 text-center text-[13px] text-slate">No ad sets on this campaign yet.</p>
      )}

      <SetupBudgetModal
        isOpen={!!budgetTarget}
        onClose={() => setBudgetTarget(null)}
        {...(budgetTarget || { entityType: "campaign", entityId: null, currentCents: 0, isDaily: true })}
        onSaved={() => { setBudgetTarget(null); mutateAdSets(); onChanged?.(); }}
      />
    </div>
  );
}
