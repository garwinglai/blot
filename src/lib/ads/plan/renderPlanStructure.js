/**
 * renderPlanStructure — a plain-text snapshot of the CURRENT plan structure for
 * the chat prompt, so Blot always sees the truth of how the plan is set up
 * (how many ad sets, each one's audience / destination / geo / budget share)
 * instead of inferring it from the conversation history.
 *
 * The user edits ad sets directly in the UI (add / remove / rename), so the
 * running tally in chat memory drifts from reality. This block, rebuilt from the
 * live plan_data every turn, is the source of truth that overrides that tally.
 *
 * Pure — no IO. Sourced entirely from plan_data via the shared accessors so it
 * tracks whatever shape (flat ad_sets / v5 campaigns[].ad_sets) the plan uses.
 */

import { getAdSets, getAdSetDestination } from "./adSetAccessors";
import { buildAdSetName, audienceLabel, geoLabel, objectiveLabel } from "./naming";

const dollars = (c) => (typeof c === "number" && c > 0 ? `$${Math.round(c / 100)}` : null);

function adSetLine(adSet, i, planData, budgetLevel, isLeads) {
  const name = buildAdSetName(adSet, { planData });
  const parts = [audienceLabel(adSet), geoLabel(adSet, planData)];
  // Destination (Instant Form vs Website) is a real per-set choice ONLY for a
  // LEADS campaign. Every other objective always sends to the website, so
  // surfacing it there is noise (and getAdSetDestination's lead-default would
  // mislabel it).
  if (isLeads) {
    parts.push(getAdSetDestination(planData, adSet) === "INSTANT_FORM" ? "Instant Form" : "Website");
  }
  // Budget share only reads meaningfully under ad-set budgets (ABO); under a
  // campaign budget (CBO) Meta splits it, so we skip the per-set number.
  if (budgetLevel === "adset") {
    const b = dollars(adSet?.budget_cents)
      || (typeof adSet?.budget_split_pct === "number" ? `${adSet.budget_split_pct}% of budget` : null);
    if (b) parts.push(b);
  } else if (typeof adSet?.budget_split_pct === "number") {
    parts.push(`${adSet.budget_split_pct}% of budget`);
  }
  return `  ${i + 1}. Ad set ${i + 1} | ${name} — ${parts.filter(Boolean).join(", ")}`;
}

export function renderPlanStructure(planData) {
  if (!planData) return "";
  const adSets = getAdSets(planData);
  if (!adSets.length) return "";

  const objective = planData.objective || planData.campaigns?.[0]?.objective || null;
  const isLeads = String(objective || "").toUpperCase().includes("LEAD");
  const budgetLevel = planData.campaigns?.[0]?.budget_level || planData.budget_level || "campaign";
  const budgetStr = dollars(planData.budget_cents);
  const perPeriod = planData.budget_period === "lifetime" || planData.budget_period === "total" ? "total" : "day";
  const duration = planData.schedule?.duration_days;

  const header = [];
  if (planData.campaign_name) header.push(`Campaign: ${planData.campaign_name}`);
  const meta = [];
  if (objective) meta.push(objectiveLabel(objective));
  if (budgetStr) meta.push(`${budgetStr}/${perPeriod} (${budgetLevel === "adset" ? "ad-set budgets" : "campaign budget"})`);
  if (Number.isFinite(duration) && duration > 0) meta.push(`${duration} days`);
  if (meta.length) header.push(meta.join(" · "));

  return [
    "[CURRENT PLAN STRUCTURE — AUTHORITATIVE, REBUILT LIVE THIS TURN]",
    "This is the plan exactly as it stands RIGHT NOW, read fresh from the database this turn. It is the ONLY correct source for how many ad sets exist and how each is set up. ALWAYS answer questions about the current setup (how many ad sets or ads, what's targeted, the budget, the objective) from THIS block. NEVER count or infer from earlier messages: the user adds, removes, and renames ad sets directly in the UI between your turns, so the conversation goes stale within a single session (they may have added an ad set five messages ago and removed it since). If anything you remember from the chat disagrees with this block, THIS BLOCK IS RIGHT and your memory is stale — do not hedge, just answer from here.",
    ...header,
    `Ad sets (${adSets.length}):`,
    ...adSets.map((a, i) => adSetLine(a, i, planData, budgetLevel, isLeads)),
  ].join("\n");
}
