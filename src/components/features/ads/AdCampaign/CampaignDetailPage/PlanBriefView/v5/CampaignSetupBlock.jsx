"use client";

import { useState } from "react";
import PlanContextRow from "./PlanContext/PlanContextRow";
import BudgetEditor, { formatBudget } from "./PlanContext/editors/BudgetEditor";
import ScheduleEditor, { formatSchedule } from "./PlanContext/editors/ScheduleEditor";
import ObjectiveEditor from "./PlanContext/editors/ObjectiveEditor";
import BudgetLevelEditor, { budgetLevelLabel as budgetLevelShort } from "./PlanContext/editors/BudgetLevelEditor";
import BidStrategyEditor, { formatBidStrategy } from "./PlanContext/editors/BidStrategyEditor";
import SpendCapEditor, { formatSpendCap } from "./PlanContext/editors/SpendCapEditor";
import TrackingParamsEditor, { formatTrackingParams } from "./PlanContext/editors/TrackingParamsEditor";
import IdentityEditor, { formatIdentity } from "./PlanContext/editors/IdentityEditor";
import DestinationEditor from "./PlanContext/editors/DestinationEditor";
import { useMetaPages } from "@/hooks/meta/useMetaPages";
import { assessABTestViability } from "@/playbooks/abTest";
import { pickBudgetContext, buildObjectiveUpdate, buildBudgetLevelUpdate, buildBidStrategyUpdate, buildTrackingParamsUpdate, buildIdentityUpdate, buildDestinationUpdate, getPlanLeadDestination } from "./PlanContext/planContextHelpers";

// "Campaign setup" block — Meta-level mechanics rendered as a bordered
// table. Each row uses the shared PlanContextRow grid (label | value |
// edit) inside a card with a thin plum top accent. Reads like settings,
// scannable left-to-right. Plan section stays open-form so the contrast
// reads as "settings vs. strategy" rather than two competing tables.
export default function CampaignSetupBlock({ plan, vm, v5, isEditable, updatePlan }) {
  const planData = plan?.plan_data || {};
  const [openModal, setOpenModal] = useState(null);
  // Identity display name (pinned Page, else the account's connected Page).
  const { connectedPageName } = useMetaPages();

  const campaign = v5?.campaigns?.[0];
  const adSets = Array.isArray(campaign?.ad_sets) ? campaign.ad_sets : [];
  const objective = campaign?.objective || v5?.objective;
  const budget = pickBudgetContext({ planData, vm });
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
  // Lead destination — only meaningful for LEADS. Prefer the explicit plan field,
  // else derive from the ad-set config (LEAD_GENERATION/page_id → Instant Form).
  const isLeads = objective === "OUTCOME_LEADS";
  const leadDestination = getPlanLeadDestination(planData);
  const offerSummary = buildOfferSummary(planData.offer);

  const close = () => setOpenModal(null);
  const open = (name) => () => setOpenModal(name);

  return (
    <div>
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden [&>*]:px-4">
        <PlanContextRow
          label="Budget"
          onEdit={isEditable ? open("budget") : null}
          complete={budget.dailyCents > 0}
        >
          <span className="text-ink">{formatBudget(budget.dailyCents)}</span>
        </PlanContextRow>
        {campaign && (
          <PlanContextRow
            label="Budget control"
            onEdit={isEditable ? open("budget_level") : null}
            complete
          >
            <span className="text-ink">{budgetLevelShort(budgetLevel)}</span>
          </PlanContextRow>
        )}
        <PlanContextRow
          label="Schedule"
          onEdit={isEditable ? open("schedule") : null}
          complete={formatSchedule(schedule) !== "—"}
        >
          <span className="text-ink">{formatSchedule(schedule)}</span>
        </PlanContextRow>
        {objective && (
          <PlanContextRow label="Objective" onEdit={isEditable ? open("objective") : null} complete={!!objective}>
            <span className="text-ink">{objectiveLabel(objective)}</span>
          </PlanContextRow>
        )}
        {offerSummary && (
          <PlanContextRow label="Offer" aside={offerSummary.aside || undefined} complete>
            <span className="text-ink">{offerSummary.value}</span>
          </PlanContextRow>
        )}
        {/* Conversion event / optimization goal moved to each ad-set card —
            Meta keeps it per ad set, so it lives on the Ad sets tab now. */}
        {isLeads && (
          <PlanContextRow
            label="Lead destination"
            aside="Applies to every ad in the campaign"
            onEdit={isEditable ? open("destination") : null}
            complete
          >
            <span className="text-ink">{destinationLabel(leadDestination)}</span>
          </PlanContextRow>
        )}
        {campaign && (
          <PlanContextRow label="Bid strategy" aside={bidRationale || undefined} onEdit={isEditable ? open("bid") : null} complete>
            <span className="text-ink">{formatBidStrategy(bidStrategy, bidCapCents)}</span>
          </PlanContextRow>
        )}
        {abTest && (
          <PlanContextRow
            label="A/B test"
            aside={abTest.stale ? `${abTest.reason} (Meta guidance is due for a refresh.)` : abTest.reason}
            complete
          >
            <span className="text-ink">{abTest.recommend ? "Recommended" : "Not recommended"}</span>
          </PlanContextRow>
        )}
        <PlanContextRow
          label="Spend cap"
          aside="Optional ceiling on total campaign spend"
          onEdit={isEditable ? open("spend_cap") : null}
          complete
        >
          <span className="text-ink">{formatSpendCap(spendCapCents)}</span>
        </PlanContextRow>
        <PlanContextRow
          label="Tracking"
          aside="UTMs added to every ad link so clicks show in your analytics"
          onEdit={isEditable ? open("tracking") : null}
          complete
        >
          <span className="text-ink">{formatTrackingParams(planData)}</span>
        </PlanContextRow>
        <PlanContextRow
          label="Identity"
          aside="The Page your ads post as; Instagram follows the linked account"
          onEdit={isEditable ? open("identity") : null}
          complete
        >
          <span className="text-ink">{formatIdentity(planData, connectedPageName)}</span>
        </PlanContextRow>
        {sacList?.length > 0 && (
          <PlanContextRow label="Ad category" aside="Required by Meta for this industry" complete>
            <span className="text-ink">{sacList.map(sacLabel).join(", ")}</span>
          </PlanContextRow>
        )}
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
        dailyCents={budget.dailyCents}
        durationDays={budget.durationDays}
        onSave={updatePlan}
      />
      <ObjectiveEditor
        isOpen={openModal === "objective"}
        onClose={close}
        currentObjective={objective}
        onSave={(next) => updatePlan(buildObjectiveUpdate(planData, next), { regenerate: ["goal"] })}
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
      <DestinationEditor
        isOpen={openModal === "destination"}
        onClose={close}
        currentLocation={leadDestination}
        onSave={(location) => updatePlan(buildDestinationUpdate(planData, location))}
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
      <IdentityEditor
        isOpen={openModal === "identity"}
        onClose={close}
        planData={planData}
        onSave={(sel) => updatePlan(buildIdentityUpdate(planData, sel))}
      />
    </div>
  );
}

function destinationLabel(loc) {
  return loc === "WEBSITE" ? "Website lead form" : "Instant Form (in-ad)";
}

// The offer (the deal) as a read-only strategy lever. Value is the buyer-facing
// copy; the aside carries what it costs — margin trimmed, order-size lift. The
// user changes the offer in chat (Blot recomputes economics), not via a modal.
function buildOfferSummary(offer) {
  if (!offer || !offer.description) return null;
  const econ = offer.economics || null;
  const asideParts = [];
  if (econ?.applied) {
    if (econ.base_margin_pct != null && econ.margin_pct != null && econ.margin_pct !== econ.base_margin_pct) {
      asideParts.push(`Trims margin ${Math.round(econ.base_margin_pct)}% to ${Math.round(econ.margin_pct)}%`);
    }
    if (econ.aov_delta_pct) {
      const dir = econ.aov_delta_pct > 0 ? "Lifts" : "Lowers";
      asideParts.push(`${dir} typical order about ${Math.abs(Math.round(econ.aov_delta_pct))}%`);
    }
  }
  if (offer.new_customer_only) asideParts.push("New customers only");
  return { value: offer.description, aside: asideParts.length ? asideParts.join(" · ") : null };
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
