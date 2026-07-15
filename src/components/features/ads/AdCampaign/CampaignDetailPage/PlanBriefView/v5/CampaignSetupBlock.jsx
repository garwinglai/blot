"use client";

import { useState } from "react";
import PlanContextRow from "./PlanContext/PlanContextRow";
import BudgetEditor, { formatBudget } from "./PlanContext/editors/BudgetEditor";
import ScheduleEditor, { formatSchedule } from "./PlanContext/editors/ScheduleEditor";
import ObjectiveEditor from "./PlanContext/editors/ObjectiveEditor";
import OptimizationEventEditor from "./PlanContext/editors/OptimizationEventEditor";
import BudgetLevelEditor, { budgetLevelLabel as budgetLevelShort } from "./PlanContext/editors/BudgetLevelEditor";
import BidStrategyEditor, { formatBidStrategy } from "./PlanContext/editors/BidStrategyEditor";
import SpendCapEditor, { formatSpendCap } from "./PlanContext/editors/SpendCapEditor";
import TrackingParamsEditor, { formatTrackingParams } from "./PlanContext/editors/TrackingParamsEditor";
import DestinationEditor from "./PlanContext/editors/DestinationEditor";
import { pickBudgetContext, buildObjectiveUpdate, buildOptimizationEventUpdate, buildBudgetLevelUpdate, buildBidStrategyUpdate, buildTrackingParamsUpdate, buildDestinationUpdate, getPlanLeadDestination } from "./PlanContext/planContextHelpers";

// "Campaign setup" block — Meta-level mechanics rendered as a bordered
// table. Each row uses the shared PlanContextRow grid (label | value |
// edit) inside a card with a thin plum top accent. Reads like settings,
// scannable left-to-right. Plan section stays open-form so the contrast
// reads as "settings vs. strategy" rather than two competing tables.
export default function CampaignSetupBlock({ plan, vm, v5, isEditable, updatePlan }) {
  const planData = plan?.plan_data || {};
  const [openModal, setOpenModal] = useState(null);

  const campaign = v5?.campaigns?.[0];
  const adSets = Array.isArray(campaign?.ad_sets) ? campaign.ad_sets : [];
  const objective = campaign?.objective || v5?.objective;
  const budget = pickBudgetContext({ planData, vm });
  const schedule = planData.schedule || vm?.campaign?.schedule || null;
  const optimization = pickOptimizationEvent(adSets);
  const sacList = campaign?.special_ad_categories?.length
    ? campaign.special_ad_categories
    : v5?.specialAdCategories;
  const budgetLevel = campaign?.budget_level || planData.budget_level || "campaign";
  const spendCapCents = campaign?.spend_cap_cents ?? planData.spend_cap_cents ?? null;
  const firstAdSet = adSets[0] || {};
  const bidStrategy = firstAdSet.bid_strategy || "LOWEST_COST_WITHOUT_CAP";
  const bidCapCents = firstAdSet.bid_amount_cents ?? null;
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
        {optimization && !isLeads && (
          <PlanContextRow
            label={optimizationRowLabel(objective)}
            onEdit={isEditable ? open("optimization") : null}
            complete={!!optimization}
          >
            <span className="text-ink">{labelEvent(optimization)}</span>
          </PlanContextRow>
        )}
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
          <PlanContextRow label="Bid strategy" onEdit={isEditable ? open("bid") : null} complete>
            <span className="text-ink">{formatBidStrategy(bidStrategy, bidCapCents)}</span>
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
      <OptimizationEventEditor
        isOpen={openModal === "optimization"}
        onClose={close}
        objective={objective}
        currentEvent={optimization}
        onSave={(event) => updatePlan(buildOptimizationEventUpdate(planData, event))}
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

function pickOptimizationEvent(adSets) {
  if (!adSets.length) return null;
  const events = adSets.map((a) => a?.optimization_event).filter(Boolean);
  if (!events.length) return null;
  const unique = Array.from(new Set(events));
  return unique[0];
}

// Meta frames delivery optimization differently by objective. Conversion
// objectives (Sales) optimize toward a CONVERSION EVENT — Purchase, Add to
// cart — a real editable choice. Upper-funnel objectives (Traffic, Awareness,
// Engagement) optimize toward a delivery GOAL — landing page views, reach,
// ThruPlay. Leads is hidden entirely (the event is fixed to Lead).
function optimizationRowLabel(objective) {
  return objective === "OUTCOME_SALES" ? "Conversion event" : "Optimization goal";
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

function labelEvent(event) {
  if (event === "PURCHASE") return "Purchase";
  if (event === "ADD_TO_CART") return "Add to cart";
  if (event === "INITIATE_CHECKOUT") return "Initiate checkout";
  if (event === "VIEW_CONTENT") return "View content";
  if (event === "LEAD") return "Lead";
  if (event === "QUALITY_LEAD") return "Quality lead";
  if (event === "INSTALL") return "App install";
  if (event === "LINK_CLICK") return "Link click";
  // Upper-funnel optimization goals (Traffic / Awareness / Engagement) surface
  // here too — map them so the row reads in plain English, not raw Meta enums.
  if (event === "LANDING_PAGE_VIEWS") return "Landing page views";
  if (event === "THRUPLAY") return "ThruPlay (video)";
  if (event === "REACH") return "Reach";
  if (event === "IMPRESSIONS") return "Impressions";
  if (event === "AD_RECALL_LIFT") return "Ad recall";
  if (event === "POST_ENGAGEMENT") return "Post engagement";
  return event;
}

function sacLabel(s) {
  if (s === "HOUSING") return "Housing";
  if (s === "EMPLOYMENT") return "Employment";
  if (s === "CREDIT") return "Credit";
  if (s === "ISSUES_ELECTIONS_POLITICS") return "Social issues, elections, politics";
  return s;
}
