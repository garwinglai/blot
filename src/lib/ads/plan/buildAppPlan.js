/**
 * buildAppPlan — produces plan_data sections for OUTCOME_APP campaigns.
 *
 * Target state on Meta: ADVANTAGE_PLUS_APP (formerly Automated App Ads).
 *
 * Structural differences from Sales/Leads:
 *   - Almost always 1 ad set. App install journeys rarely justify a retention
 *     carve-out at V1 (re-engagement / re-install campaigns are Phase 9+).
 *   - Two optimization goal tiers:
 *       1. APP_INSTALLS — start here until install volume is stable
 *       2. OFFSITE_CONVERSIONS on a specific app event (purchase, level-achieved)
 *          — graduate to this once installs exceed 50/week.
 *   - Creative: Meta AUTO-PLACES assets across placements (no placement
 *     customization). We pass ads_per_ad_set but push.js will construct a
 *     single creative with up to 50 assets rather than separate ads.
 *   - Customer lists apply differently — excluding existing app users is
 *     standard, but "lookalike of past installers" requires the user to have
 *     an app-events pixel with install data. For V1, we only use customer
 *     lists for exclusion; lookalike signals deferred.
 *   - Target CPA math uses a different input — there's no "AOV" for apps,
 *     so the user provides target_cpi directly OR we infer from average
 *     in-app revenue if they have value-based data. V1: user provides.
 */

import { calculateMinBudgetForLearning } from "@/lib/ads/business/mathHelpers";
import { PLAN_VERSION, ADVANTAGE_STATE_BY_OBJECTIVE, AD_SET_ROLE } from "./planDataSchema";
import { buildAdSet } from "./helpers/buildAdSet";
import { buildProspectingTargeting } from "./helpers/buildTargeting";

const INSTALL_GRADUATION_WEEKLY = 50;

/**
 * @typedef {"INSTALL" | "APP_EVENT"} AppOptimizationStage
 */

/**
 * @typedef {Object} BuildAppPlanInput
 * @property {string} brand_name
 * @property {Object} app — { application_id, object_store_url, name }
 * @property {Object} geo
 * @property {Object} budget
 * @property {Object} schedule
 * @property {AppOptimizationStage} optimization_stage — INSTALL for new apps,
 *   APP_EVENT once installs are stable (≥50/week).
 * @property {string} [app_event] — Required when stage = APP_EVENT
 *   (e.g. "fb_mobile_purchase", "fb_mobile_complete_registration").
 * @property {number} target_cpi_cents — Target cost per install (or per event).
 * @property {Object|null} customer_list_audiences — Used for exclusion only.
 * @property {string} platform — "iOS" | "ANDROID" | "UNIVERSAL"
 */

/**
 * @param {BuildAppPlanInput} input
 * @returns {{ campaign, ad_sets, economics, audit }}
 */
export function buildAppPlan(input) {
  const {
    brand_name,
    app,
    geo,
    budget,
    schedule,
    optimization_stage,
    app_event,
    target_cpi_cents,
    customer_list_audiences,
    platform = "UNIVERSAL",
  } = input;

  if (!app?.application_id) {
    throw new Error("App plans require application_id");
  }
  if (optimization_stage === "APP_EVENT" && !app_event) {
    throw new Error("APP_EVENT optimization stage requires app_event");
  }
  if (!(target_cpi_cents > 0)) {
    throw new Error("target_cpi_cents required and must be positive");
  }

  const auditEntries = [];

  // ─ Economics — simpler than Sales/Leads. target_cpi is direct input. ──
  const target_cpa_cents = target_cpi_cents;
  const min_daily_budget_cents = calculateMinBudgetForLearning(target_cpa_cents, INSTALL_GRADUATION_WEEKLY);
  const daily_budget_cents = budget.period === "daily"
    ? budget.daily_budget_cents
    : Math.round((budget.lifetime_budget_cents || 0) / (schedule.duration_days || 1));
  const projected_weekly_conversions = target_cpa_cents > 0
    ? Math.floor((daily_budget_cents * 7) / target_cpa_cents)
    : 0;

  auditEntries.push({
    key: "target_cpa_cents",
    inputs: { target_cpi_cents },
    output: target_cpa_cents,
    reason_code: "user_provided_cpi",
    explanation: `Target cost per install is $${(target_cpa_cents / 100).toFixed(2)}.`,
  });

  // ─ Optimization stage ───────────────────────────────────────────────────
  const optimization_goal = optimization_stage === "INSTALL" ? "APP_INSTALLS" : "OFFSITE_CONVERSIONS";
  const optimization_event = optimization_stage === "INSTALL" ? "INSTALL" : app_event;

  auditEntries.push({
    key: "optimization_goal",
    inputs: { optimization_stage, app_event, projected_weekly_conversions },
    output: optimization_goal,
    reason_code: optimization_stage === "INSTALL" ? "seeding_install_signal" : "graduated_to_app_event",
    explanation: optimization_stage === "INSTALL"
      ? `Starting with install optimization to seed signal. Once weekly installs exceed ${INSTALL_GRADUATION_WEEKLY}, graduate to event-based optimization.`
      : `Optimizing on ${app_event} — a downstream signal that's more aligned with revenue than raw installs.`,
  });

  // ─ Ad set (always 1 for V1) ─────────────────────────────────────────────
  auditEntries.push({
    key: "ad_set_count",
    inputs: { platform, customer_list_present: !!customer_list_audiences?.past_customers_audience_id },
    output: { count: 1, retention_eligible: false },
    reason_code: "app_campaigns_single_ad_set",
    explanation: "App campaigns use a single ad set — re-engagement campaigns are tracked separately.",
  });

  const targeting_core = buildProspectingTargeting({ geo, audiences: customer_list_audiences });
  const ad_sets = [buildAdSet({
    role: AD_SET_ROLE.PROSPECTING,
    name: `${app.name} — ${platform}`,
    budget_split_pct: 100,
    campaign_daily_budget_cents: daily_budget_cents,
    optimization_goal,
    optimization_event,
    targeting_core,
    advantage_audience: 1,
    target_cpa_cents,
  })];

  auditEntries.push({
    key: "ads_per_ad_set",
    inputs: { daily_spend: daily_budget_cents, target_cpa_cents, platform },
    output: { prospecting: ad_sets[0].ads_per_ad_set, retention: null },
    reason_code: platform === "iOS" ? "ios_skan_attenuated" : "standard_budget_tier",
    explanation: platform === "iOS"
      ? `${ad_sets[0].ads_per_ad_set} ads. iOS campaigns benefit from longer optimization windows (7-14 days) due to SKAN signal attenuation.`
      : `${ad_sets[0].ads_per_ad_set} ads at $${(daily_budget_cents / 100).toFixed(0)}/day.`,
  });

  // ─ Campaign ─────────────────────────────────────────────────────────────
  const campaign = {
    name: `${brand_name} — ${app.name}`,
    objective: "OUTCOME_APP_PROMOTION",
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
    expected_advantage_state: ADVANTAGE_STATE_BY_OBJECTIVE.OUTCOME_APP_PROMOTION,
    promoted_object: {
      pixel_id: null,
      custom_event_type: optimization_stage === "APP_EVENT" ? app_event : null,
      page_id: null,
      application_id: app.application_id,
      object_store_url: app.object_store_url || null,
    },
  };

  const economics = {
    aov_cents: null,                 // Not applicable to apps
    revenue_per_order_cents: null,   // Break-even math not applicable to apps
    margin_percent: null,
    target_cpa_cents,
    min_daily_budget_cents,
    projected_weekly_conversions,
    expected_cpa_cents: null,
    contribution_buffer_pct: null,
  };

  return { campaign, ad_sets, economics, audit: { entries: auditEntries } };
}
