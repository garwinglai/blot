"use client";

import { useState } from "react";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import CampaignDetailsSection from "../CampaignSettings/CampaignDetailsSection";
import CampaignBudgetSection from "../CampaignSettings/CampaignBudgetSection";
import { formatSchedule } from "@/lib/ads/plan/scheduleSummary";
import { useBudgetSchedules } from "@/hooks/meta";
import BudgetSchedulesEditor from "../PlanBriefView/v5/PlanContext/editors/BudgetSchedulesEditor";
import { EditableName } from "../SettingsKit";
import { campaignLocks } from "@/lib/ads/meta/liveEditability";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { editCampaign } from "./liveWrite";
import SetupBudgetModal from "./SetupBudgetModal";
import SetupAdSetBudgetsModal from "./SetupAdSetBudgetsModal";
import { useSetupConfirm } from "./SetupConfirm";

/**
 * ⚠️ THE HANDLERS FOR LOCKED FIELDS ARE UNREACHABLE, NOT FORGOTTEN. A locked SettingField
 * renders its value as a div with no control on it, so nothing can call these. They exist
 * because the shared sections take the handler and the field either way, and a named noop
 * says "Meta will not take this" where a bare arrow reads as an unfinished wire.
 */
const metaWontTakeIt = () => {};

/**
 * The live campaign's settings — the SAME two sections the draft's Campaign step renders,
 * with Meta's values in them and Meta's rules about which of them can still move.
 *
 * ⚠️ IT RENDERS THE DRAFT'S SECTIONS, IT DOES NOT COPY THEM. Every label, every order, every
 * "i" note and every control comes from CampaignDetailsSection and CampaignBudgetSection.
 * What changes is the DATA (planShapeFromLive turns Meta's shape into the one they read) and
 * the SAVE (straight to Meta instead of plan_data). A second set of components saying the
 * same eight things is how the two pages drift apart, which is the whole reason this file is
 * forty lines of binding rather than a page of its own.
 *
 * ⚠️ THE BUDGET IS THE ONE FIELD THAT DOES NOT EDIT IN PLACE, AND THAT IS NOT A STYLE CHOICE.
 * On a draft an amount is a number in a box because nothing spends until launch. Here it is
 * money leaving the account tonight, and a jump over about 20% restarts Meta's learning, so
 * it opens the modal that states the change and what it costs first. PRODUCTION-GRADE names
 * budget changes as a human-in-the-loop step.
 */
export default function SetupCampaignPane({ campaignId, campaign, adSets, onChanged }) {
  const [picker, setPicker] = useState(null);
  // The amount they typed in the budget row, held until the modal confirms it.
  const [proposed, setProposed] = useState(null);
  const { confirm, modal } = useSetupConfirm();
  // ⚠️ NORMALISED, BECAUSE THE TWO SIDES SPELL IT DIFFERENTLY. Meta returns a campaign's
  // account as a bare number and user_integrations stores it as "act_<id>", so the raw value
  // matches no row — the lookup falls back to the owner's DEFAULT account and this row names
  // the wrong company on exactly the multi-account setup it exists for.
  const { adAccountName, adAccountId } = useMetaPages({
    adAccountId: campaign?.accountId ? normalizeAdAccountId(campaign.accountId) : null,
  });
  // ⚠️ READ FROM META, NOT FROM THE PLAN. Periods booked in Ads Manager, or on a campaign
  // Blot imported, exist nowhere else — and a row reading "none scheduled" over a campaign
  // about to triple its Friday spend is the kind of wrong this page exists to stop.
  const { schedules: budgetSchedules, mutate: mutateSchedules } = useBudgetSchedules(campaignId);

  const locks = campaignLocks(campaign);
  const campaignHoldsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const isLifetime = campaignHoldsBudget
    ? !!campaign?.lifetimeBudget
    : adSets.some((a) => a?.lifetimeBudget);
  const amountCents = campaignHoldsBudget
    ? campaign?.dailyBudget || campaign?.lifetimeBudget
    : null;
  const adSetTotalCents = adSets.reduce((sum, a) => sum + (a?.dailyBudget || a?.lifetimeBudget || 0), 0);

  const saved = async (promise) => { await promise; onChanged?.(); };

  return (
    <div className="min-w-0">
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold text-ink">Campaign</h2>
        <div className="mt-0.5 text-[12.5px] text-slate">
          <EditableName
            value={campaign?.name || ""}
            display={campaign?.name || "Not named yet"}
            title="Click to rename this campaign on Meta"
            onSave={(name) => saved(editCampaign(campaignId, { edit: "name", name }))}
          />
        </div>
      </div>

      <div className="@container/form min-w-0 max-w-[46rem] space-y-6">
        <CampaignDetailsSection
          adAccountName={adAccountName}
          adAccountId={adAccountId || campaign?.accountId}
          objective={campaign?.objectiveRaw || campaign?.objective}
          specialAdCategories={campaign?.specialAdCategories}
          // No A/B read on a live campaign. assessABTestViability answers "is this worth
          // running", which is a question about a campaign you are still deciding.
          abTest={null}
          isEditable
          locks={locks}
          onSaveObjective={metaWontTakeIt}
          onSaveSpecialAdCategories={metaWontTakeIt}
        />

        <CampaignBudgetSection
          budgetLevel={campaignHoldsBudget ? "campaign" : "adset"}
          adSetCount={adSets.length}
          adSetTotalCents={adSetTotalCents}
          budgetSharing={false}
          period={isLifetime ? "lifetime" : "daily"}
          dailyCents={isLifetime ? null : amountCents}
          lifetimeCents={isLifetime ? amountCents : null}
          durationDays={null}
          /* ⚠️ A ROLLUP, AND READ-ONLY, BECAUSE META DERIVES IT. The campaign's start_time is a
           merge of its ad sets' — writing it here returned success and changed nothing, and
           nothing read it back to notice. The dates are edited on each ad set now. */
        scheduleSummary={campaignScheduleSummaryFrom(campaign, adSets)}
        budgetSchedules={budgetSchedules}
          bidStrategy={campaign?.bidStrategy || "LOWEST_COST_WITHOUT_CAP"}
          bidCapCents={null}
          spendCapCents={campaign?.spendCap || null}
          isEditable
          locks={locks}
          onSaveBudgetLevel={metaWontTakeIt}
          onSaveCadence={metaWontTakeIt}
          onSaveBudgetSharing={metaWontTakeIt}
          // ⚠️ THE ROW TAKES THE NUMBER, THE MODAL TAKES THE DECISION. A budget is money
          // leaving tonight and a jump over about 20% restarts learning, so it is never
          // saved straight from a blur. The typed amount travels into the modal so nobody is
          // asked to type it twice.
          onSaveBudget={(cents) => setProposed(cents)}
          onEditAdSetBudgets={() => setPicker("adSetBudgets")}
          onEditBudgetSchedules={() => setPicker("budgetSchedules")}
          onSaveBidStrategy={(strategy, capCents) => confirm({
            title: "Change how Meta bids?",
            summary: "Meta re-enters the auction on the new strategy, so your cost per result and how much of the budget it spends both move.",
            relearns: true,
            run: () => saved(editCampaign(campaignId, {
              edit: "bid_strategy", bid_strategy: strategy, bid_amount_cents: capCents,
            })),
          })}
          onSaveSpendCap={(cents) => saved(editCampaign(campaignId, {
            edit: "spend_cap", spend_cap_cents: cents,
          }))}
        />
      </div>

      <SetupBudgetModal
        isOpen={proposed != null}
        onClose={() => setProposed(null)}
        entityType="campaign"
        entityId={campaignId}
        currentCents={amountCents || 0}
        proposedCents={proposed}
        isDaily={!isLifetime}
        onSaved={() => { setProposed(null); onChanged?.(); }}
      />
      <SetupAdSetBudgetsModal
        isOpen={picker === "adSetBudgets"}
        adSets={adSets}
        isDaily={!isLifetime}
        onClose={() => setPicker(null)}
        onSaved={() => { setPicker(null); onChanged?.(); }}
      />
      {/* Under ad set budgets Meta hangs the periods off each ad set, so they are edited
          there instead — same rule the amount itself follows. */}
      <BudgetSchedulesEditor
        isOpen={picker === "budgetSchedules"}
        onClose={() => setPicker(null)}
        schedules={budgetSchedules}
        baseCents={amountCents || 0}
        onSave={async (rows) => {
          await saved(editCampaign(campaignId, { edit: "budget_schedules", budget_schedules: rows }));
          mutateSchedules();
          setPicker(null);
        }}
      />
      {modal}
    </div>
  );
}

/**
 * The campaign's flight, as its ad sets actually run it.
 *
 * ⚠️ IT SAYS "VARIES" RATHER THAN PICKING ONE. Meta's campaign start_time is a merge of the
 * ad sets' and reads as a single range even when they disagree, so showing it as the
 * campaign's own dates would hide a retargeting set that starts a week later. Different
 * flights get named as different flights, which is what sends someone to the ad set.
 */
function campaignScheduleSummaryFrom(campaign, adSets = []) {
  const day = (iso) => (iso ? String(iso).slice(0, 10) : null);
  const flights = new Set(adSets.map((a) => `${day(a?.startTime)}|${day(a?.endTime)}`));
  if (flights.size > 1) return `Varies by ad set · ${adSets.length} flights`;
  const start = day(adSets[0]?.startTime) || day(campaign?.startTime);
  const end = day(adSets[0]?.endTime) || day(campaign?.endTime);
  if (!start && !end) return "—";
  const durationDays = start && end
    ? Math.max(1, Math.round((new Date(end) - new Date(start)) / 86_400_000))
    : null;
  return formatSchedule({ start_date: start, end_date: end, duration_days: durationDays });
}
