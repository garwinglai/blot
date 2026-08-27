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
import { buildCompleteness, describeMissing } from "./completeness";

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

export function renderPlanStructure(planData, { isLive = false, creatives = [] } = {}) {
  if (!planData) return "";
  const adSets = getAdSets(planData);
  if (!adSets.length) return "";

  const objective = planData.objective || planData.campaigns?.[0]?.objective || null;
  const isLeads = String(objective || "").toUpperCase().includes("LEAD");
  const budgetLevel = planData.campaigns?.[0]?.budget_level || planData.budget_level || "campaign";
  // For a daily budget, show the DAILY amount — budget_cents is the lifetime
  // mirror (daily × days), so rendering it with a "/day" suffix would read as a
  // budget 14× too large (e.g. "$280/day" for a $20/day plan).
  const isLifetime = planData.budget_period === "lifetime" || planData.budget_period === "total";
  const perPeriod = isLifetime ? "total" : "day";
  const budgetStr = dollars(isLifetime ? planData.budget_cents : (planData.daily_budget_cents ?? planData.budget_cents));
  const duration = planData.schedule?.duration_days;

  const header = [];
  if (planData.campaign_name) header.push(`Campaign: ${planData.campaign_name}`);
  const meta = [];
  if (objective) meta.push(objectiveLabel(objective));
  if (budgetStr) meta.push(`${budgetStr}/${perPeriod} (${budgetLevel === "adset" ? "ad-set budgets" : "campaign budget"})`);
  if (Number.isFinite(duration) && duration > 0) meta.push(`${duration} days`);
  if (meta.length) header.push(meta.join(" · "));

  // Lifecycle stage — so Blot never gives live-campaign advice (learning phase,
  // 48-hour holds, mid-flight budget moves) on a DRAFT that hasn't launched, and
  // knows whether this block or the live Meta data is the current truth.
  const stage = isLive
    ? "STAGE: LIVE — this campaign has launched on Meta. The live Meta data elsewhere in this prompt is the CURRENT truth for the count + setup; the structure below is the plan it launched on (defer to the live data if they differ)."
    : "STAGE: DRAFT (planning) — this campaign is still being planned and is NOT live on Meta. Nothing is running, spending, or in a learning phase yet. Give pre-launch planning advice only: do NOT talk about learning-phase timing, waiting 48 hours, judging results after 7 days, or mid-flight budget changes — none of that applies until it launches. The structure below is the current truth for the setup.";

  const authority = isLive
    ? "For the current count + setup, prefer the live Meta data above; use this as the plan of record."
    : "This is the plan exactly as it stands RIGHT NOW, read fresh from the database this turn. It is the ONLY correct source for how many ad sets exist and how each is set up. ALWAYS answer questions about the current setup (how many ad sets or ads, what's targeted, the budget, the objective) from THIS block. NEVER count or infer from earlier messages: the user adds, removes, and renames ad sets directly in the UI between your turns, so the conversation goes stale within a single session (they may have added an ad set five messages ago and removed it since). If anything you remember from the chat disagrees with this block, THIS BLOCK IS RIGHT and your memory is stale — do not hedge, just answer from here.";

  return [
    "[CURRENT PLAN STRUCTURE — AUTHORITATIVE, REBUILT LIVE THIS TURN]",
    stage,
    authority,
    ...header,
    `Ad sets (${adSets.length}):`,
    ...adSets.map((a, i) => adSetLine(a, i, planData, budgetLevel, isLeads)),
    ...(isLive ? [] : missingLines(planData, creatives)),
  ].join("\n");
}

/**
 * What this draft is still short of, from the SAME check the builder's warning
 * markers and its launch gate read (lib/ads/plan/completeness).
 *
 * ⚠️ WITHOUT THIS, BLOT HAD THE WHOLE STRUCTURE AND STILL HAD TO GUESS WHICH
 * BLANKS MATTERED. Asked "what's left?", it would reason from the fields it
 * could see and answer plausibly — and a plausible answer about which settings
 * are required is exactly the kind that gets believed and is wrong. Now the
 * question has one answer and every surface gives the same one.
 *
 * Live campaigns skip it: there is nothing left to fill in on something already
 * running, and Meta is the truth for those anyway.
 */
function missingLines(planData, creatives) {
  const gaps = describeMissing(buildCompleteness({ planData, creatives }));
  if (!gaps.length) {
    return [
      "",
      "STILL MISSING: nothing — every required field is filled in. The owner can launch this whenever the pre-launch checks pass.",
    ];
  }
  return [
    "",
    "STILL MISSING — the exact fields this draft cannot launch without. This is the SAME check the form's own warning markers use, so it is the one right answer to \"what's left?\". Answer that question from here and nowhere else, and never call a field required that is not on this list:",
    ...gaps.map((g) => `- ${g}`),
  ];
}
