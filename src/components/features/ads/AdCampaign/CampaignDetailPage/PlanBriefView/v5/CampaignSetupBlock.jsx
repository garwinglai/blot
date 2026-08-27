"use client";

import { useState } from "react";
import PlanContextRow from "./PlanContext/PlanContextRow";
import MoreOptionsSection from "./PlanContext/MoreOptionsSection";
import ObjectiveSetupCard from "./ObjectiveSetupCard";
import BudgetEditor, { formatBudgetSummary } from "./PlanContext/editors/BudgetEditor";
import ScheduleEditor, { formatSchedule } from "./PlanContext/editors/ScheduleEditor";
import ObjectiveEditor from "./PlanContext/editors/ObjectiveEditor";
import BudgetLevelEditor, { budgetLevelLabel as budgetLevelShort } from "./PlanContext/editors/BudgetLevelEditor";
import BidStrategyEditor, { formatBidStrategy } from "./PlanContext/editors/BidStrategyEditor";
import SpendCapEditor, { formatSpendCap } from "./PlanContext/editors/SpendCapEditor";
import TrackingParamsEditor, { formatTrackingParams } from "./PlanContext/editors/TrackingParamsEditor";
import TrackingParamsSummary from "./PlanContext/editors/TrackingParamsSummary";
import IdentityEditor, { formatIdentity } from "./PlanContext/editors/IdentityEditor";
import TextPlacementEditor, { formatTextPlacement } from "./PlanContext/editors/TextPlacementEditor";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { assessABTestViability } from "@/playbooks/abTest";
import { pickBudgetContext, buildObjectiveUpdate, buildBudgetLevelUpdate, buildBidStrategyUpdate, buildTrackingParamsUpdate, buildIdentityUpdate, buildTextPlacementUpdate } from "./PlanContext/planContextHelpers";

// "Campaign setup" block — Meta-level mechanics rendered as a bordered
// table. Each row uses the shared PlanContextRow grid (label | value |
// edit) inside a card with a thin plum top accent. Reads like settings,
// scannable left-to-right.
//
// ⚠️ EVERY ROW HERE IS A FIELD THAT GETS WRITTEN TO META. Strategy that never
// reaches the API does not belong in a settings table — the offer used to sit
// here and was the one row you could not act on, because it is not a Meta field
// at any level (it lives on the product card now, see OfferNote).
//
// ⚠️ AND NOT EVERY META FIELD IS A CAMPAIGN FIELD. That is what splits the two
// groups. Open by default: the campaign object's own fields, all of them, so the
// visible table is the whole campaign. Behind "More options": Identity, Tracking
// and Optimize text per person, which Meta writes on the AD CREATIVE and Ads
// Manager edits per ad. Blot holds one value for the whole campaign and writes it
// to every ad, which is the better default — the heading says so rather than
// letting them pass as campaign settings.
export default function CampaignSetupBlock({ plan, vm, v5, isEditable, updatePlan }) {
  const planData = plan?.plan_data || {};
  const [openModal, setOpenModal] = useState(null);
  // Identity display name (pinned Page, else the account's connected Page).
  const { connectedPageName } = useMetaPages();

  const campaign = v5?.campaigns?.[0];
  const adSets = Array.isArray(campaign?.ad_sets) ? campaign.ad_sets : [];
  const objective = campaign?.objective || v5?.objective;
  const budget = pickBudgetContext({ planData, vm });
  const budgetPeriod = planData.budget_period === "lifetime" || planData.budget_period === "total" ? "lifetime" : "daily";
  const lifetimeCents = planData.lifetime_budget_cents ?? (budgetPeriod === "lifetime" ? planData.budget_cents : null) ?? null;
  const schedule = planData.schedule || vm?.campaign?.schedule || null;
  const sacList = campaign?.special_ad_categories?.length
    ? campaign.special_ad_categories
    : v5?.specialAdCategories;
  const budgetLevel = campaign?.budget_level || planData.budget_level || "campaign";
  const spendCapCents = campaign?.spend_cap_cents ?? planData.spend_cap_cents ?? null;
  // Bid strategy is campaign-level (CBO) — the builder sets it there and push
  // reads it there, so read + edit at the campaign, not the ad set.
  const bidStrategy = campaign?.bid_strategy || "LOWEST_COST_WITHOUT_CAP";
  const bidCapCents = campaign?.bid_amount_cents ?? null;
  const bidRationale = campaign?.bid_rationale || null;
  // A/B test is a DECISION, not a control: Blot judges whether a split test is
  // viable (budget can support two significant cells) and almost always says no,
  // pooling signal in one campaign. Sales-only (needs a cost-per-sale to judge).
  const abTest =
    objective === "OUTCOME_SALES"
      ? assessABTestViability({
          dailyBudgetCents: budget.dailyCents,
          targetCpaCents: planData.economics?.target_cpa_cents,
          durationDays: budget.durationDays,
        })
      : null;
  // Meta's "Optimize text per person". Carries WHO ruled and WHY, not just a
  // bit: unset is nobody ruling (the copy decides per ad at launch), Blot's
  // ruling shows its reason, and only the owner's overrides the length check.
  const textPlacement = planData.creative_settings?.text_placement || null;
  // The name {campaign} resolves to at push (push.js reads plan_data.campaign_name).
  // A split plan suffixes each campaign "— Testing" / "— Scaling", so only a
  // single combined campaign can show one concrete value without lying.
  const trackingCampaignName =
    v5?.campaigns?.length === 1 && (campaign?.purpose || "combined") === "combined"
      ? planData.campaign_name || null
      : null;
  // Lead destination is NOT here: Meta keeps the conversion location on the ad
  // set, so it's edited per ad set on the Ad sets tab (one source of truth).

  const close = () => setOpenModal(null);
  const open = (name) => () => setOpenModal(name);

  /**
   * Save an objective, cascading the conversion event.
   *
   * ⚠️ NO `regenerate` UNTIL THERE IS A BUDGET. The server's "goal" pass
   * recomputes every budget-derived field off `pd.budget_cents || 5000`, so on a
   * hand-built draft where nobody has entered a budget yet, picking an objective
   * would stamp a $50/day budget the owner never chose — and the Budget row
   * would then read as decided, which is precisely the failure the blank fields
   * exist to prevent. buildObjectiveUpdate already clears the stale conversion
   * event on the client, which is the only part of that pass this needs.
   */
  const saveObjective = (next) => {
    const hasBudget = Number(planData.daily_budget_cents || planData.budget_cents || 0) > 0;
    return updatePlan(
      buildObjectiveUpdate(planData, next),
      hasBudget ? { regenerate: ["goal"] } : {},
    );
  };

  return (
    <div className="space-y-3">
      {/* The first decision, asked here rather than in a modal on the way in —
          see ObjectiveSetupCard. It stands in for the Objective row below until
          there is an objective for that row to show. */}
      {!objective && isEditable && <ObjectiveSetupCard onSave={saveObjective} />}
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden [&>*]:px-4">
        {/* THE CAMPAIGN, in full and always open. Every one of these is a field
            on Meta's campaign object, so the table you can see IS the campaign —
            nothing about it is a click away. Conversion event / optimization goal
            is not here: Meta keeps that per ad set, so it lives on the Ad sets
            tab, same rule. */}
        {objective && (
          <PlanContextRow
            label="Objective"
            info="What the campaign optimizes for. Changing it re-derives the conversion event to match."
            onEdit={isEditable ? open("objective") : null}
            complete={!!objective}
          >
            <span className="text-ink">{objectiveLabel(objective)}</span>
          </PlanContextRow>
        )}
        <PlanContextRow
          label="Budget"
          info="How much Meta spends. Daily runs a set amount each day until you pause; lifetime spreads one total across the run and needs an end date."
          onEdit={isEditable ? open("budget") : null}
          complete={budget.dailyCents > 0}
        >
          <span className="text-ink">{formatBudgetSummary({ period: budgetPeriod, dailyCents: budget.dailyCents, lifetimeCents })}</span>
        </PlanContextRow>
        <PlanContextRow
          label="Schedule"
          info="When the campaign runs. A lifetime budget needs an end date set here."
          onEdit={isEditable ? open("schedule") : null}
          complete={formatSchedule(schedule) !== "—"}
        >
          <span className="text-ink">{formatSchedule(schedule)}</span>
        </PlanContextRow>
        {campaign && (
          <PlanContextRow
            label="Budget control"
            info="Where the budget lives. Campaign-level lets Meta shift spend to the best ad set; ad-set-level holds a fixed split."
            onEdit={isEditable ? open("budget_level") : null}
            complete
          >
            <span className="text-ink">{budgetLevelShort(budgetLevel)}</span>
          </PlanContextRow>
        )}
        {campaign && (
          <PlanContextRow
            label="Bid strategy"
            info="How Meta bids in the auction. Automatic maximizes results for your budget; a cost or bid cap holds your cost per result."
            aside={bidRationale || undefined}
            onEdit={isEditable ? open("bid") : null}
            complete
          >
            <span className="text-ink">{formatBidStrategy(bidStrategy, bidCapCents)}</span>
          </PlanContextRow>
        )}
        {abTest && (
          <PlanContextRow
            label="A/B test"
            info="Whether to split traffic to compare variants. Blot pools signal in one campaign unless the budget can reach a clean read."
            aside={abTest.stale ? `${abTest.reason} (Meta guidance is due for a refresh.)` : abTest.reason}
            complete
          >
            <span className="text-ink">{abTest.recommend ? "Recommended" : "Not recommended"}</span>
          </PlanContextRow>
        )}
        <PlanContextRow
          label="Spend cap"
          info="Optional ceiling on total campaign spend. Leave blank and Meta limits spend by your budget alone."
          onEdit={isEditable ? open("spend_cap") : null}
          complete
        >
          <span className="text-ink">{formatSpendCap(spendCapCents)}</span>
        </PlanContextRow>
        {sacList?.length > 0 && (
          <PlanContextRow label="Ad category" info="Required by Meta for this industry." complete>
            <span className="text-ink">{sacList.map(sacLabel).join(", ")}</span>
          </PlanContextRow>
        )}

        <MoreOptionsSection>
          {/* Written on the AD CREATIVE, not the campaign — which is the whole
              reason they are the ones folded away. Blot holds a single value per
              campaign and pushes it to every ad, so this is still the place to
              set them; the heading just refuses to call them campaign settings. */}
          <RowGroupHeading
            title="Applies to every ad"
            note="Meta keeps these on the ad, not the campaign. Blot sets them once and writes the same value to every ad."
          />
          <PlanContextRow
            label="Identity"
            info="The Page every ad posts as. Instagram runs from the account linked to this Page."
            onEdit={isEditable ? open("identity") : null}
            complete
          >
            <span className="text-ink">{formatIdentity(planData, connectedPageName)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Tracking"
            info="UTMs added to every ad's link so clicks show in your analytics."
            aside={
              <TrackingParamsSummary
                planData={planData}
                campaignName={trackingCampaignName}
                locked={!isEditable}
              />
            }
            onEdit={isEditable ? open("tracking") : null}
            complete
          >
            <span className="text-ink">{formatTrackingParams(planData)}</span>
          </PlanContextRow>
          <PlanContextRow
            label="Optimize text per person"
            info="Meta may swap text between fields, such as showing your headline as primary text. It moves the words you wrote. It never writes new ones. Any single ad can overrule this on the Creatives tab."
            aside={textPlacement?.reason
              || "Blot turns it on only for an ad whose lines all fit the headline slot, so nothing gets cut off."}
            onEdit={isEditable ? open("text_placement") : null}
            complete
          >
            <span className="text-ink">{formatTextPlacement(textPlacement)}</span>
          </PlanContextRow>
        </MoreOptionsSection>
      </div>

      <ScheduleEditor
        isOpen={openModal === "schedule"}
        onClose={close}
        schedule={schedule}
        onSave={updatePlan}
      />
      <BudgetEditor
        isOpen={openModal === "budget"}
        onClose={close}
        period={budgetPeriod}
        dailyCents={budget.dailyCents}
        lifetimeCents={lifetimeCents}
        durationDays={budget.durationDays}
        onSave={updatePlan}
      />
      <ObjectiveEditor
        isOpen={openModal === "objective"}
        onClose={close}
        currentObjective={objective}
        onSave={saveObjective}
      />
      <BudgetLevelEditor
        isOpen={openModal === "budget_level"}
        onClose={close}
        currentLevel={budgetLevel}
        adSetCount={adSets.length}
        onSave={(level) => updatePlan(buildBudgetLevelUpdate(planData, level))}
      />
      <BidStrategyEditor
        isOpen={openModal === "bid"}
        onClose={close}
        currentStrategy={bidStrategy}
        currentCapCents={bidCapCents}
        onSave={(strategy, capCents) => updatePlan(buildBidStrategyUpdate(planData, strategy, capCents))}
      />
      <SpendCapEditor
        isOpen={openModal === "spend_cap"}
        onClose={close}
        capCents={spendCapCents}
        onSave={(cents) => updatePlan({ spend_cap_cents: cents })}
      />
      <TrackingParamsEditor
        isOpen={openModal === "tracking"}
        onClose={close}
        planData={planData}
        onSave={(rows) => updatePlan(buildTrackingParamsUpdate(planData, rows))}
      />
      <TextPlacementEditor
        isOpen={openModal === "text_placement"}
        onClose={close}
        placement={textPlacement}
        onSave={(next) => updatePlan(buildTextPlacementUpdate(planData, next))}
      />
      <IdentityEditor
        isOpen={openModal === "identity"}
        onClose={close}
        planData={planData}
        onSave={(sel) => updatePlan(buildIdentityUpdate(planData, sel))}
      />
    </div>
  );
}

// The heading on the "More options" group. One job: stop the rows below it from
// reading as campaign settings. Meta writes those on the ad creative, which is
// why Ads Manager edits them per ad; Blot holds one value per campaign instead,
// and says so rather than quietly implying a campaign field exists.
function RowGroupHeading({ title, note }) {
  return (
    <div className="pt-1 pb-3">
      <p className="text-[12px] font-medium text-ink uppercase tracking-wide">{title}</p>
      {note && <p className="text-[12px] text-slate leading-relaxed mt-1">{note}</p>}
    </div>
  );
}

function objectiveLabel(o) {
  if (o === "OUTCOME_SALES") return "Sales";
  if (o === "OUTCOME_LEADS") return "Leads";
  if (o === "OUTCOME_APP_PROMOTION") return "App promotion";
  if (o === "OUTCOME_TRAFFIC") return "Traffic";
  if (o === "OUTCOME_AWARENESS") return "Awareness";
  if (o === "OUTCOME_ENGAGEMENT") return "Engagement";
  return o;
}

function sacLabel(s) {
  if (s === "HOUSING") return "Housing";
  if (s === "EMPLOYMENT") return "Employment";
  if (s === "CREDIT") return "Credit";
  if (s === "ISSUES_ELECTIONS_POLITICS") return "Social issues, elections, politics";
  return s;
}
