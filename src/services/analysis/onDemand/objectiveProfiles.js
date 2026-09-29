/**
 * Objective profiles — the framework that makes the analyzer correct for ANY
 * Meta campaign, not just ecom sales.
 *
 * Every objective optimizes for a different result and runs a different funnel.
 * Judging a lead-gen or awareness campaign with an ecom purchase funnel invents
 * phantom problems ("zero add-to-cart" on a campaign that has no cart). A profile
 * declares, per objective family:
 *   - the funnel stages that actually exist (and which benchmark gates each step)
 *   - the result event the campaign is paid to produce
 *   - whether the result carries revenue (ROAS applies) or is judged on cost-per-result
 *   - the plain-language labels the report and UI use
 *
 * buildDiagnosis is profile-driven: add an objective here, the whole pipeline adapts.
 *
 * The RESULT a profile declares is its family default. When an ad set optimizes for a
 * different event — a leads campaign buying Schedule, Contact or Start Trial — the count
 * has to follow that event instead; see applyResultEvent at the bottom of this file.
 * Stages carry a `rateKey` naming the rate each step is judged on; the actual
 * benchmark VALUES come from the campaign's own history or a sourced estimate at
 * runtime (resolveBenchmarks) — there are no hardcoded benchmark numbers here.
 */

import { actionForEventCode } from "@/services/analysis/metaResultEvents";

// Each stage: { key, label, rateKey?, from? }. `from` is the prior stage the
// rate divides by; the entry stage (impressions/reach) has neither.
export const OBJECTIVE_PROFILES = {
  sales: {
    key: "sales",
    label: "Sales",
    revenue: true,
    resultStage: "purchases",
    resultLabel: "Purchase",
    resultRateLabel: "Buy rate",
    costLabel: "Cost per purchase",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
      { key: "add_to_carts", label: "Add to cart", rateKey: "atc_per_lpv", from: "landing_page_views" },
      { key: "initiate_checkouts", label: "Checkout started", rateKey: "checkout_per_atc", from: "add_to_carts" },
      { key: "purchases", label: "Purchases", rateKey: "purchase_per_checkout", from: "initiate_checkouts" },
    ],
  },

  leads: {
    key: "leads",
    label: "Leads",
    revenue: false,
    resultStage: "leads",
    resultLabel: "Lead",
    resultRateLabel: "Lead rate",
    costLabel: "Cost per lead",
    // On-site lead forms run impressions → clicks → landing page view → lead.
    // Instant forms never load a page (LPV = 0); the dynamic funnel drops the LPV
    // stage in that case so it doesn't manufacture a false leak.
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
      { key: "leads", label: "Leads", rateKey: "lead_per_lpv", from: "landing_page_views" },
    ],
  },

  traffic: {
    key: "traffic",
    label: "Traffic",
    revenue: false,
    resultStage: "landing_page_views",
    resultLabel: "Landing page view",
    resultRateLabel: "Page load rate",
    costLabel: "Cost per landing page view",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
    ],
  },

  engagement: {
    key: "engagement",
    label: "Engagement",
    revenue: false,
    resultStage: "engagement",
    resultLabel: "Engagement",
    resultRateLabel: "Engagement rate",
    costLabel: "Cost per engagement",
    shallow: true, // no deep funnel — judged on volume + cost + reach/frequency
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "engagement", label: "Engagements", rateKey: "engagement_per_impression", from: "impressions" },
    ],
  },

  awareness: {
    key: "awareness",
    label: "Awareness",
    revenue: false,
    resultStage: "reach",
    resultLabel: "People reached",
    // Its cost is per 1,000 people, as the label says. costPerResult is the one place that applies it.
    resultsPer: 1000,
    resultRateLabel: null, // reach has no "conversion rate"
    costLabel: "Cost per 1,000 people reached",
    shallow: true, // judged on reach, CPM, and frequency, not a click funnel
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "reach", label: "People reached" },
    ],
  },

  app: {
    key: "app",
    label: "App installs",
    revenue: false,
    resultStage: "installs",
    resultLabel: "Install",
    resultRateLabel: "Install rate",
    costLabel: "Cost per install",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "installs", label: "Installs", rateKey: "install_per_click", from: "clicks" },
    ],
  },
};

/**
 * Map a Meta objective string (ODAX OUTCOME_* or a legacy objective) to a profile.
 * Matches on substrings so both eras work.
 *
 * ⚠️ RETURNS NULL WHEN IT CANNOT TELL. This used to default to sales on an empty or
 * unrecognized objective, reasoned as "the objective is a reliable Meta field, so the
 * default rarely applies". It is a reliable field; the FETCH is not. On 2026-08-26
 * getCampaign lost a throttle race, the objective arrived empty, and this quietly
 * returned Sales for a LEADS campaign — so the analyzer counted purchases, judged
 * cost-per-purchase against a $59 product price, and showed the model an Add-to-cart /
 * Checkout funnel for a SaaS signup flow. It reported 0 conversions while Meta reported
 * a lead. A missing objective is ALWAYS a failed read and NEVER a real state, so the
 * honest answer is null and the caller recovers it from another source (see
 * resolveObjectiveProfile) or says it could not read the campaign.
 */
/**
 * Spend (in any unit) per result, in the profile's own unit: per person reached is a fraction of a
 * cent, so awareness is priced per 1,000 people, as its label says.
 *
 * ⚠️ THE ONE PLACE THIS DIVISION HAPPENS. Awareness was labelled "Cost per 1,000 people reached"
 * while five call sites divided by PEOPLE and rounded to whole cents: $50 reaching 5,000 people read
 * 1 cent, not $10. Every cost-per-result in the analyzer goes through here.
 */
export function costPerResult(spend, results, profile) {
  return results > 0 ? (spend * (profile?.resultsPer || 1)) / results : null;
}

export function profileForObjective(objective) {
  const o = String(objective || "").toUpperCase();
  if (!o) return null;
  if (o.includes("LEAD")) return OBJECTIVE_PROFILES.leads;
  if (o.includes("APP")) return OBJECTIVE_PROFILES.app;
  // The extra tokens are Meta OPTIMIZATION GOALS, not objectives — LANDING_PAGE_VIEWS,
  // IMPRESSIONS, VALUE, THRUPLAY. resolveObjectiveProfile falls back to the ad set's bid
  // goal when the campaign node is unreadable, and without these that recovery step
  // silently fails for traffic, awareness, value-optimized and video campaigns. No real
  // Meta objective string contains them, so they cannot shadow an objective match.
  if (o.includes("SALES") || o.includes("CONVERSION") || o.includes("CATALOG") || o.includes("VALUE"))
    return OBJECTIVE_PROFILES.sales;
  if (o.includes("TRAFFIC") || o.includes("LINK_CLICK") || o.includes("LANDING_PAGE_VIEW") || o.includes("LANDING PAGE VIEW"))
    return OBJECTIVE_PROFILES.traffic;
  if (o.includes("AWARENESS") || o.includes("REACH") || o.includes("BRAND") || o.includes("IMPRESSION"))
    return OBJECTIVE_PROFILES.awareness;
  if (o.includes("ENGAGEMENT") || o.includes("VIDEO") || o.includes("MESSAGE") || o.includes("LIKE")
    || o.includes("POST") || o.includes("THRUPLAY"))
    return OBJECTIVE_PROFILES.engagement;
  return null; // a real objective we have no profile for — say so rather than guess ecom
}

/**
 * Resolve the objective profile from every source we hold, best first.
 *
 * ⚠️ THIS IS A RECOVERY CHAIN, NOT A FALLBACK CHAIN. There is no such thing as a Meta
 * campaign without an objective — it is required at creation and immutable — so every
 * step past the first exists because a READ failed, not because the campaign is
 * ambiguous. 2026-08-26 is the case: `campaignDetail` was null, yet the SAME fact sheet
 * already carried `conversion_event: "Lead"` from the ad sets and the plan block already
 * said `"objective": "LEADS"`. Two correct answers sat in the object while it graded the
 * campaign as Purchase. Nothing was missing; nothing looked.
 *
 * `source` travels with the answer so the fact sheet can be honest about how it knows,
 * and so `unknown` becomes a statable state instead of a silent Sales verdict.
 *
 * @param {{objective?: string|null, optimization?: object|null, planObjective?: string|null}} args
 * @returns {{profile: object|null, objective: string|null, source: string}}
 */
export function resolveObjectiveProfile({ objective, optimization, planObjective } = {}) {
  const fromMeta = profileForObjective(objective);
  if (fromMeta) return { profile: fromMeta, objective: objective || null, source: "meta_campaign" };

  // The ad sets know what they bid for even when the campaign node is unreadable. A
  // conversion event names the family unambiguously; the bid goal is a weaker hint that
  // still beats guessing (Landing page views ⇒ traffic, Reach ⇒ awareness).
  const eventHint = optimization?.event_code || optimization?.conversion_event || null;
  const fromEvent = profileForObjective(eventHint);
  if (fromEvent) return { profile: fromEvent, objective: eventHint, source: "adset_event" };
  const fromGoal = profileForObjective(optimization?.goal);
  if (fromGoal) return { profile: fromGoal, objective: optimization.goal, source: "adset_goal" };

  // Blot built the plan, so this is our own record of what we asked Meta for.
  const fromPlan = profileForObjective(planObjective);
  if (fromPlan) return { profile: fromPlan, objective: planObjective, source: "blot_plan" };

  return { profile: null, objective: null, source: "unknown" };
}

/**
 * Point a profile's result at the event the campaign actually optimizes for.
 *
 * The profile family gives the funnel SHAPE; the ad set's `custom_event_type` gives the
 * result IDENTITY, and they are not always the same. A leads campaign optimizing for
 * Schedule still runs a leads funnel (impressions → clicks → landing page view →
 * result), but its result is Schedules — and counting generic `lead` on it reports zero
 * forever, which is a confident verdict about a number that does not describe the
 * campaign.
 *
 * Returns the profile UNCHANGED when the event matches the family default or cannot be
 * mapped, so the common case is byte-identical and nothing downstream shifts.
 * `stageCount` understands the `event:<action>` key this produces.
 */
export function applyResultEvent(profile, optimization) {
  if (!profile) return profile;
  // `event_code` is the raw enum and the better source; `conversion_event` is the same
  // value humanized, and it survives in rows where the code does not. Accepting both is
  // what stops the sheet from displaying one event name while counting another.
  const eventCode = optimization?.event_code || optimization?.conversion_event || null;
  const actionName = actionForEventCode(eventCode);
  if (!actionName) return profile;
  // Already the family's own result (leads→lead, sales→purchase): nothing to re-point.
  if (profile.resultStage === actionName || profile.resultStage === `${actionName}s`) return profile;
  // Shallow objectives (awareness, engagement) are judged on reach and frequency, not a
  // pixel event, so a promoted object on them is noise rather than a better answer.
  if (profile.shallow) return profile;

  const label = humanizeEventCode(eventCode);
  const stageKey = `event:${actionName}`;
  const stages = Array.isArray(profile.stages) ? [...profile.stages] : [];
  // Swap the TERMINAL stage only. The stages before it (impressions → clicks → landing
  // page view) describe how traffic reaches the destination, which does not depend on
  // what converts once it arrives.
  if (stages.length) {
    const last = stages[stages.length - 1];
    stages[stages.length - 1] = { ...last, key: stageKey, label: `${label}s` };
  }
  return {
    ...profile,
    resultStage: stageKey,
    resultLabel: label,
    resultRateLabel: `${label} rate`,
    costLabel: `Cost per ${label.toLowerCase()}`,
    stages,
    // Carried so the fact sheet and the prompt can say WHY the result is labelled this way.
    resultEvent: { code: eventCode, action: actionName, label },
  };
}

/** "COMPLETE_REGISTRATION" → "Complete registration" — a label, not a shout. */
function humanizeEventCode(code) {
  const words = String(code || "").toLowerCase().split("_").filter(Boolean);
  if (!words.length) return "Result";
  return words[0][0].toUpperCase() + words[0].slice(1) + (words.length > 1 ? ` ${words.slice(1).join(" ")}` : "");
}

// Objectives whose result is tracked off-platform (pixel / SDK), so a missing
// result count can mean broken tracking — used by the operational pixel check.
// An UNRESOLVED objective is deliberately not "tracked": we don't know what the result
// is, so "the result never fired" is not a claim we are entitled to make.
export function isTrackedObjective(objective) {
  const p = profileForObjective(objective);
  return p?.key === "sales" || p?.key === "leads" || p?.key === "app";
}
