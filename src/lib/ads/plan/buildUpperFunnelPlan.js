/**
 * buildUpperFunnelPlan — the one builder for the upper-funnel objectives:
 * Traffic, Engagement, Awareness.
 *
 * These three are structurally identical and differ only in a few data points
 * (which optimization goals are legal, how the goal maps to Meta, what the ad
 * promotes), so they share one builder + a per-objective config rather than
 * three near-duplicate files.
 *
 * The clean model (the target architecture for ALL objectives):
 *   - The STRATEGIST (LLM) owns the judgment: it chose this objective and the
 *     optimization event (input.optimization_event). We honor that choice.
 *   - This builder does MATH + VALIDITY only: it clamps a chosen event that
 *     isn't deliverable (e.g. landing-page-views with no pixel → link-clicks),
 *     maps the event to its Meta optimization goal, and sizes the structure.
 *   - There is NO conversion value here (no purchase/lead), so there is NO
 *     break-even or profitability gate. "Is this objective the right call?" is
 *     the strategist's judgment, not a deterministic threshold.
 *   - One broad ad set at V1. Upper-funnel campaigns rarely justify a
 *     prospecting/retention split; Meta finds the audience and we test creative.
 *
 * Returns the same { campaign, ad_sets, economics, audit } shape as the
 * Sales/Leads/App builders so it flows through structureToProposedPlan and the
 * plan brief unchanged.
 */

import { ADVANTAGE_STATE_BY_OBJECTIVE, AD_SET_ROLE } from "./planDataSchema";
import { buildAdSet } from "./helpers/buildAdSet";
import { buildProspectingTargeting } from "./helpers/buildTargeting";
import { buildAdSetName } from "./naming";
import { UPPER_FUNNEL_GOALS } from "./resolveOptimization";

// Per-objective config. `goal_by_event` comes from resolveOptimization — it was
// a hand-kept copy, and line 109 clamps anything missing from it to
// `default_event`, so an event the copy had not heard of came back as link
// clicks with no error rather than as a rejected choice. `pixel_events` need a pixel to fire (we clamp to
// `default_event` when none). `needs_page` campaigns promote a Page (engagement
// acts on your posts). `result_noun` is for the plain-language audit copy.
const UPPER_FUNNEL = Object.freeze({
  OUTCOME_TRAFFIC: {
    label: "Traffic",
    default_event: "LINK_CLICK",
    goal_by_event: UPPER_FUNNEL_GOALS.TRAFFIC,
    pixel_events: ["LANDING_PAGE_VIEWS"],
    needs_page: false,
    result_noun: "clicks",
    explain_by_event: {
      LINK_CLICK: "Optimizing for link clicks — maximize traffic to your destination.",
      LANDING_PAGE_VIEWS: "Optimizing for landing page views — Meta finds people who actually load your page, not just tap. Filters out accidental clicks.",
      REACH: "Optimizing for reach — show the ad to as many different people as possible rather than chasing the click. Cheapest way to be seen, weakest intent.",
      IMPRESSIONS: "Optimizing for impressions — the most times shown, even if that means the same people again. Use it for repetition, not for traffic.",
    },
  },
  OUTCOME_ENGAGEMENT: {
    label: "Engagement",
    default_event: "POST_ENGAGEMENT",
    goal_by_event: UPPER_FUNNEL_GOALS.ENGAGEMENT,
    pixel_events: [],
    needs_page: true,
    result_noun: "engagements",
    explain_by_event: {
      POST_ENGAGEMENT: "Optimizing for post engagement — reactions, comments, shares, and saves on your content.",
      THRUPLAY: "Optimizing for ThruPlay — people who watch your video through (or to 15s). The real video-attention signal, not 3-second skims.",
      REACH: "Optimizing for reach — put the post in front of as many different people as possible rather than chasing interactions.",
      IMPRESSIONS: "Optimizing for impressions — the most times shown, repetition over unique people.",
    },
  },
  OUTCOME_AWARENESS: {
    label: "Awareness",
    default_event: "REACH",
    goal_by_event: UPPER_FUNNEL_GOALS.AWARENESS,
    pixel_events: [],
    needs_page: false,
    result_noun: "people reached",
    explain_by_event: {
      REACH: "Optimizing for reach — show the ad to the most unique people in your audience, controlling frequency.",
      THRUPLAY: "Optimizing for ThruPlay — maximize completed video views to build memorable awareness.",
      AD_RECALL_LIFT: "Optimizing for ad recall — Meta finds people it judges likely to remember seeing your ad two days later. The closest awareness gets to a real result.",
      IMPRESSIONS: "Optimizing for impressions — the most times shown, even if that means the same people again.",
    },
  },
});

/**
 * @param {"OUTCOME_TRAFFIC"|"OUTCOME_ENGAGEMENT"|"OUTCOME_AWARENESS"} objective
 * @param {Object} input — { brand_name, product_focus, landing_page_url, geo,
 *   budget, schedule, pixel_id, page_id, customer_list_audiences,
 *   optimization_event (the strategist's choice), expected_cost_per_result_cents? }
 * @returns {{ campaign, ad_sets, economics, audit }}
 */
export function buildUpperFunnelPlan(objective, input) {
  const cfg = UPPER_FUNNEL[objective];
  if (!cfg) throw new Error(`buildUpperFunnelPlan: unsupported objective ${objective}`);

  const {
    brand_name,
    product_focus,
    landing_page_url,
    geo,
    budget,
    schedule,
    pixel_id,
    page_id,
    customer_list_audiences,
    optimization_event: chosenEvent,
    expected_cost_per_result_cents = null,
  } = input;

  const auditEntries = [];
  const offerName = product_focus?.name || brand_name || cfg.label;
  const destination = landing_page_url || product_focus?.landing_page_url || null;

  const daily_budget_cents = budget.period === "daily"
    ? budget.daily_budget_cents
    : Math.round((budget.lifetime_budget_cents || 0) / (schedule.duration_days || 1));

  // ─ Optimization event: honor the strategist's choice, clamp for validity ──
  let optimization_event = cfg.goal_by_event[chosenEvent] ? chosenEvent : cfg.default_event;
  let reasonCode = optimization_event === chosenEvent ? "strategist_choice" : "default_event";
  let explanation = cfg.explain_by_event[optimization_event];
  if (cfg.pixel_events.includes(optimization_event) && !pixel_id) {
    // A pixel-dependent goal with no pixel can't fire — fall back to the
    // default event and say so (same honest pattern as the Sales no-pixel path).
    const wanted = optimization_event;
    optimization_event = cfg.default_event;
    reasonCode = "no_pixel_fallback";
    explanation = `${wanted.replace(/_/g, " ").toLowerCase()} optimization needs a Meta pixel to detect the event. No pixel connected — falling back to ${optimization_event.replace(/_/g, " ").toLowerCase()}. Connect a pixel to use it.`;
  }
  const optimization_goal = cfg.goal_by_event[optimization_event];
  auditEntries.push({
    key: "optimization_event",
    inputs: { chosen: chosenEvent || cfg.default_event, has_pixel: !!pixel_id },
    output: optimization_event,
    reason_code: reasonCode,
    explanation,
  });

  // ─ Projected results — only when a grounded cost is supplied (never invent) ─
  const projected_weekly_results = expected_cost_per_result_cents > 0
    ? Math.floor((daily_budget_cents * 7) / expected_cost_per_result_cents)
    : null;
  auditEntries.push({
    key: "result_projection",
    inputs: { daily_budget_cents, expected_cost_per_result_cents },
    output: { projected_weekly_results },
    reason_code: expected_cost_per_result_cents > 0 ? "cost_grounded" : "cost_unknown",
    explanation: expected_cost_per_result_cents > 0
      ? `At ~$${(expected_cost_per_result_cents / 100).toFixed(2)} per result, $${(daily_budget_cents / 100).toFixed(0)}/day buys ~${projected_weekly_results} ${cfg.result_noun}/week.`
      : `Volume projection unavailable — run a short test to ground a cost per result for this audience before projecting ${cfg.result_noun}.`,
  });

  // ─ Single broad ad set ────────────────────────────────────────────────────
  auditEntries.push({
    key: "ad_set_count",
    inputs: {},
    output: { count: 1, retention_eligible: false },
    reason_code: "upper_funnel_single_ad_set",
    explanation: `${cfg.label} campaigns run a single broad ad set — let Meta find the right people and test the creative angles against each other.`,
  });

  const targeting_core = buildProspectingTargeting({ geo, audiences: customer_list_audiences });
  const ad_sets = [buildAdSet({
    role: AD_SET_ROLE.PROSPECTING,
    budget_split_pct: 100,
    campaign_daily_budget_cents: daily_budget_cents,
    optimization_goal,
    optimization_event,
    targeting_core,
    advantage_audience: 1,
    // No CPA for upper-funnel; pass the per-result cost so ad-count sizing stays
    // budget-tier-bounded (computeAdsPerAdSet caps by spend tier when cost is low).
    target_cpa_cents: expected_cost_per_result_cents || 0,
  })];
  // Named the way push names it, from what the ad set now is.
  ad_sets[0].name = buildAdSetName(ad_sets[0], { planData: { objective } });

  // ─ Campaign ────────────────────────────────────────────────────────────────
  const campaign = {
    name: `${brand_name} — ${offerName}`,
    objective,
    buying_type: "AUCTION",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    budget_period: budget.period,
    daily_budget_cents: budget.period === "daily" ? daily_budget_cents : null,
    lifetime_budget_cents: budget.period === "lifetime" ? budget.lifetime_budget_cents : null,
    schedule: {
      start_date: schedule.start_date,
      end_date: schedule.end_date,
      duration_days: schedule.duration_days,
    },
    expected_advantage_state: ADVANTAGE_STATE_BY_OBJECTIVE[objective] || "ADVANTAGE_AUDIENCE",
    promoted_object: {
      // Traffic LPV references the pixel; engagement promotes a Page; awareness
      // needs neither.
      pixel_id: cfg.pixel_events.includes(optimization_event) ? (pixel_id || null) : null,
      custom_event_type: null,
      page_id: cfg.needs_page ? (page_id || null) : null,
      application_id: null,
      object_store_url: null,
    },
  };

  const economics = {
    aov_cents: null,                 // No basket AOV for upper-funnel objectives
    revenue_per_order_cents: null,   // No sale to break even on
    margin_percent: null,
    target_cpa_cents: null, // The result is a click / engagement / reach, not a sale
    expected_cost_per_result_cents: expected_cost_per_result_cents || null,
    projected_weekly_results,
    min_daily_budget_cents: null,
    expected_cpa_cents: null,
    contribution_buffer_pct: null,
  };

  return { campaign, ad_sets, economics, audit: { entries: auditEntries }, destination_url: destination };
}

