"use client";

import { useState } from "react";
import PlanContextRow from "./PlanContext/PlanContextRow";
import BudgetEditor, { formatBudget } from "./PlanContext/editors/BudgetEditor";
import ScheduleEditor, { formatSchedule } from "./PlanContext/editors/ScheduleEditor";
import ObjectiveEditor from "./PlanContext/editors/ObjectiveEditor";
import OptimizationEventEditor from "./PlanContext/editors/OptimizationEventEditor";
import PixelEditor from "./PlanContext/editors/PixelEditor";
import { pickBudgetContext, buildObjectiveUpdate, buildOptimizationEventUpdate } from "./PlanContext/planContextHelpers";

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
  const pixelId = v5?.sourceInputsSnapshot?.pixel_id || null;
  const pixelRequired = isPixelRequired(objective);
  const sacList = campaign?.special_ad_categories?.length
    ? campaign.special_ad_categories
    : v5?.specialAdCategories;
  const budgetSplitAside = adSets.length > 1 ? budgetLevelLabel(campaign?.budget_level) : null;

  const close = () => setOpenModal(null);
  const open = (name) => () => setOpenModal(name);

  return (
    <div>
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden [&>*]:px-4">
        <PlanContextRow label="Budget" aside={budgetSplitAside} onEdit={isEditable ? open("budget") : null}>
          <span className="text-ink">{formatBudget(budget.dailyCents)}</span>
        </PlanContextRow>
        <PlanContextRow label="Schedule" onEdit={isEditable ? open("schedule") : null}>
          <span className="text-ink">{formatSchedule(schedule)}</span>
        </PlanContextRow>
        {objective && (
          <PlanContextRow label="Objective" onEdit={isEditable ? open("objective") : null}>
            <span className="text-ink">{objectiveLabel(objective)}</span>
          </PlanContextRow>
        )}
        {optimization && (
          <PlanContextRow label="Optimization event" onEdit={isEditable ? open("optimization") : null}>
            <span className="text-ink">{labelEvent(optimization)}</span>
          </PlanContextRow>
        )}
        {(pixelRequired || pixelId) && (
          <PlanContextRow
            label="Pixel"
            aside={pixelId ? null : "Pick a connected pixel"}
            onEdit={isEditable ? open("pixel") : null}
          >
            {pixelId ? (
              <span className="text-ink tabular-nums">{pixelId}</span>
            ) : (
              <span className="text-apricot">Not connected</span>
            )}
          </PlanContextRow>
        )}
        {sacList?.length > 0 && (
          <PlanContextRow label="Ad category" aside="Required by Meta for this industry">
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
      <PixelEditor
        isOpen={openModal === "pixel"}
        onClose={close}
        currentPixelId={pixelId}
        onSave={(id) => updatePlan({ source_inputs_snapshot: { pixel_id: id } })}
      />
    </div>
  );
}

function pickOptimizationEvent(adSets) {
  if (!adSets.length) return null;
  const events = adSets.map((a) => a?.optimization_event).filter(Boolean);
  if (!events.length) return null;
  const unique = Array.from(new Set(events));
  return unique[0];
}

function isPixelRequired(objective) {
  return objective === "OUTCOME_SALES" || objective === "OUTCOME_LEADS";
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

function budgetLevelLabel(level) {
  if (level === "campaign") return "Campaign budget (CBO) — Meta allocates across ad sets";
  if (level === "adset") return "Ad set budgets (ABO) — fixed split per ad set";
  return null;
}

function labelEvent(event) {
  if (event === "PURCHASE") return "Purchase";
  if (event === "ADD_TO_CART") return "Add to cart";
  if (event === "INITIATE_CHECKOUT") return "Initiate checkout";
  if (event === "VIEW_CONTENT") return "View content";
  if (event === "LEAD") return "Lead";
  if (event === "INSTALL") return "App install";
  if (event === "LINK_CLICK") return "Link click";
  return event;
}

function sacLabel(s) {
  if (s === "HOUSING") return "Housing";
  if (s === "EMPLOYMENT") return "Employment";
  if (s === "CREDIT") return "Credit";
  if (s === "ISSUES_ELECTIONS_POLITICS") return "Social issues, elections, politics";
  return s;
}
