/**
 * working_draft schema — the in-progress plan state held on
 * `conversation.metadata.working_draft` during Path C creation conversations.
 *
 * Three layers, by source:
 *   1. user_inputs       — what the user said FOR THIS PLAN. Mutated by
 *                          update_* tools as the LLM extracts from chat.
 *   2. context_snapshot  — what systems told us. Snapshot at draft start with
 *                          per-section TTL refresh. Read-only from the agent.
 *   3. blot_decisions    — what Blot decided. Mutated by internal compute
 *                          steps (decision_context, LLM plan articulator,
 *                          target CPA, opt event cascade, etc.).
 *
 * Plus updated_at. Cleared (set to null) on successful propose_plan_document.
 *
 * No Zod here — this file documents the shape. Tool input validation lives
 * with the tools (Phase 5). Runtime helpers below are minimal.
 */

/**
 * @typedef {Object} WorkingDraft
 * @property {UserInputs} user_inputs
 * @property {ContextSnapshot | null} context_snapshot
 * @property {BlotDecisions} blot_decisions
 * @property {string} updated_at — ISO timestamp of last write
 */

// ── User inputs ──────────────────────────────────────────────────────────

/**
 * @typedef {Object} UserInputs
 * @property {Intent | null} intent — from metadata.discovery_intent on first turn
 * @property {string} objective_choice — Meta objective enum for the build (OUTCOME_SALES default; any of the five supported objectives from the chat build tools)
 * @property {string | null} [objective_preference] — the objective the user EXPLICITLY asked for (OUTCOME_ format). The adaptive strategist honors it (statedIntent) and advises on tradeoffs instead of re-picking. Unset when the user didn't state one.
 * @property {string | null} product_id_choice
 * @property {number | null} aov_override_cents — per-plan override; bypasses brand_kit cascade. Truncated cascade: no industry-prior fallback.
 * @property {number | null} margin_override_pct — same truncated cascade as aov.
 * @property {Record<string, string>} [aov_acked_for_product] — per-product ack timestamps (ISO). Stamped on every product_pricing card submit for that product_id in THIS conversation. Gap classifier reads this to close the AOV gate after one prompt without pinning the gate forever via a product-row timestamp. Fresh conversations re-prompt because real AOV vs price-fallback materially changes break-even math.
 * @property {BudgetIntent | null} budget_intent — USER-CONFIRMED plan choices (set on card submit)
 * @property {BudgetExtraction | null} budget_extraction — SPECULATIVE signals from chat (set by extract_budget_intent)
 * @property {GeoIntent | null} geo_intent
 * @property {string | null} pixel_id_choice
 * @property {string | null} customer_list_choice
 * @property {string | null} sub_niche_choice — only meaningful when industry is regulated
 * @property {string[]} notes — freeform user statements captured for context
 * @property {string | null} warnings_acknowledged_at — ISO; user accepted soft warnings → exit warnings_review
 * @property {string | null} recommendations_acknowledged_at — ISO; user clicked Proceed on the recommendations card → exit recommendations_review, plan generates
 * @property {string | null} proposed_at — ISO; user clicked Propose → enter emit phase
 */

/**
 * @typedef {Object} Intent
 * @property {string | null} primary_kpi — e.g. "purchases", "trial_signups"
 * @property {string | null} target_outcome — e.g. "50 customers in 14 days"
 * @property {string | null} deadline — ISO date
 * @property {string | null} occasion — e.g. "Father's Day promotion"
 * @property {string | null} offer — e.g. "20% off"
 */

/**
 * @typedef {"daily"|"total"|"weekly"|"monthly"|"vague"|"deadline"|"volume"|"roas"|"cpa_cap"|"frontload"|"none"} StatedShape
 *
 * BudgetIntent — USER-CONFIRMED plan choices. Only mutated by card submit.
 * Risk rules (kill / refresh / scale thresholds) live in
 * blot_decisions.budget_strategy where they're recomputed every turn from
 * fresh context. They are NOT user-confirmed; they're Blot decisions that
 * follow the latest projected_cpa, so storing them in budget_intent
 * conflated user intent with system state.
 *
 * @typedef {Object} BudgetIntent
 * @property {number} amount_cents
 * @property {"daily" | "lifetime" | "weekly" | "monthly"} period
 * @property {number | null} duration_days — fixed runtime / max review window in days; null when is_ongoing=true
 * @property {boolean} [is_ongoing] — true when the user picked "Ongoing" on the budget card. duration_days is null in this case. The schedule gap closes via either duration_days OR is_ongoing — see effectiveSchedule.
 * @property {string | null} start_date — ISO date
 * @property {StatedShape | null} stated_shape — case classifier label at time of submit
 * @property {string | null} confirmed_at — ISO; set on every card submit. Compared against budget_extraction.persisted_at to decide if speculative signals are still relevant.
 * @property {boolean} [force_use_past_data] — user opt-in to project from
 *   past Meta data even when relevanceMatcher's stat-power gate failed.
 *   When true, projection range widens to worst-performing matched ad set's
 *   CPA to honor uncertainty. Defaults to false.
 */

/**
 * BudgetExtraction — SPECULATIVE signals the LLM extracted from chat. Set by
 * the extract_budget_intent tool. Strategy classifier reads these ONLY when
 * persisted_at > budget_intent.confirmed_at — i.e. the user said something
 * new since the last card click. Otherwise stale chat signals are ignored.
 *
 * Lives separately from budget_intent because mixing speculation with
 * confirmed plan data caused the "user submitted card, but next turn the
 * classifier pivoted to volume_target because of a 5-turn-old chat aside"
 * bug. The split + timestamp comparison resolves it.
 *
 * @typedef {Object} BudgetExtraction
 * @property {number | null} stated_daily_cents
 * @property {number | null} stated_total_cents
 * @property {"daily"|"total"|"weekly"|"monthly"|"vague"|null} stated_period
 * @property {number | null} stated_duration_days
 * @property {string | null} stated_deadline — ISO date
 * @property {number | null} stated_volume_target
 * @property {number | null} stated_roas_target
 * @property {number | null} stated_cpa_cap_cents
 * @property {"small"|"modest"|"aggressive"|"big"|null} stated_vague_descriptor
 * @property {string | null} stated_conditional
 * @property {string} persisted_at — ISO; set on every extract_budget_intent call
 */

/**
 * @typedef {Object} GeoIntent
 * @property {string[]} countries — ISO-2 codes
 * @property {string[]} regions — state codes for US, etc.
 */

// ── Context snapshot ─────────────────────────────────────────────────────

/**
 * @typedef {Object} ContextSnapshot
 * @property {BrandKitCtx} brand_kit
 * @property {ShopifyCtx | null} shopify
 * @property {MetaCtx | null} meta
 * @property {BenchmarksCtx | null} benchmarks
 * @property {PageCtx | null} page_context
 * @property {SetupState} setup_state
 * @property {string} snapshot_at — ISO
 */

/**
 * @typedef {Object} BrandKitCtx
 * @property {string | null} business_name
 * @property {string | null} industry — label, e.g. "Fashion & Apparel"
 * @property {string | null} business_model
 * @property {number | null} aov_cents_default — from business_economics cascade
 * @property {number | null} margin_pct_default — from business_economics cascade
 * @property {LearningSignals | null} learning_signals
 * @property {string | null} as_of — ISO
 */

/**
 * @typedef {Object} LearningSignals
 * @property {string[]} winning_angles
 * @property {string[]} losing_angles
 * @property {string[]} winning_audiences
 * @property {string[]} losing_audiences
 * @property {string[]} notes
 */

/**
 * @typedef {Object} ShopifyCtx
 * @property {ShopifyProduct[]} products
 * @property {CohortMetrics | null} cohort
 * @property {string | null} as_of — ISO
 */

/**
 * @typedef {Object} ShopifyProduct
 * @property {string} id
 * @property {string} name
 * @property {number | null} price_cents
 * @property {number | null} margin_pct
 * @property {string | null} image_url
 * @property {"in_stock" | "out_of_stock" | "unknown"} inventory_status
 */

/**
 * @typedef {Object} CohortMetrics
 * @property {number} size — account-wide customer count
 * @property {number | null} repeat_rate — 0..1
 * @property {number | null} avg_ltv_cents
 * @property {number | null} product_repeat_rate — 0..1, this product specifically
 * @property {number | null} product_aov_cents
 */

/**
 * @typedef {Object} MetaCtx
 * @property {string | null} ad_account_id
 * @property {string | null} pixel_id
 * @property {Object | null} pixel_event_volumes_28d — { PageView, ViewContent, AddToCart, InitiateCheckout, Purchase }
 * @property {AudienceCtx[]} audiences
 * @property {CalibratedMetrics | null} calibrated_metrics
 * @property {Array<Object> | null} past_winning_angles — applyProductLearnings output
 * @property {Array<PastAdSet> | null} past_ad_sets — slim per-ad-set summary for relevanceMatcher (Call A)
 * @property {string | null} as_of — ISO
 */

/**
 * Slim per-ad-set summary fed to relevanceMatcher. Built by tier2Loaders.
 * Top-ad landing URL / headline / body_snippet are extracted from the
 * highest-spend ad in each ad set (or first ad when spend ties).
 *
 * @typedef {Object} PastAdSet
 * @property {string} ad_set_id
 * @property {string | null} campaign_id
 * @property {string | null} campaign_name
 * @property {{ start: string, end: string | null, days_active: number }} dates_active
 * @property {{
 *   type: "cold" | "lookalike" | "retention" | "mixed" | "unknown",
 *   custom_audience_names: string[],
 *   geo: { countries: string[], regions: string[], cities: string[], radius_miles: number | null },
 *   age_range: { min: number, max: number },
 * }} audience_definition
 * @property {string | null} optimization_event — PURCHASE / ATC / LP_VIEW / LINK_CLICK / etc.
 * @property {number | null} daily_budget_cents
 * @property {{
 *   landing_url: string | null,
 *   headline: string | null,
 *   body_snippet: string | null,
 * } | null} top_ad
 * @property {{
 *   spend_cents: number,
 *   impressions: number,
 *   link_clicks: number,
 *   conversions: number,
 *   cpm_cents: number | null,
 *   ctr_pct: number | null,
 *   cvr_pct: number | null,
 *   cpa_cents: number | null,
 *   learning_phase_exited: boolean,
 * }} performance
 */

/**
 * @typedef {Object} AudienceCtx
 * @property {string} id — customer_lists row id
 * @property {string} name
 * @property {"shopify" | "csv"} source
 * @property {number | null} row_count
 * @property {string | null} past_customers_audience_id
 * @property {string | null} value_based_audience_id
 * @property {string | null} lookalike_audience_id
 * @property {number | null} meta_match_count
 * @property {string | null} meta_viability
 */

/**
 * @typedef {Object} CalibratedMetrics
 * @property {number | null} cpa_blended_cents
 * @property {number | null} ctr_blended_pct
 * @property {number} weight_past — 0..1; how much of the blend is the user's own data
 * @property {number} sample_size
 * @property {"high" | "med" | "low" | "none"} confidence
 */

/**
 * @typedef {Object} BenchmarksCtx
 * @property {1|2|3|4|5|6|7} layer
 * @property {string} layer_name
 * @property {Object} per_metric — { cpm: {point, p25, p75}, ctr: {...}, ... }
 * @property {Object} data_volume
 * @property {string} attribution_text
 * @property {"high" | "moderate" | "low"} confidence
 */

/**
 * @typedef {Object} PageCtx
 * @property {string | null} referring_product_id
 * @property {string | null} referring_campaign_id
 */

/**
 * @typedef {Object} SetupState
 * @property {boolean} has_brand_kit
 * @property {boolean} has_shopify
 * @property {boolean} has_meta
 * @property {boolean} has_pixel
 * @property {boolean} has_business_economics
 * @property {number} product_count
 * @property {number} asset_count
 */

// ── Blot decisions ───────────────────────────────────────────────────────

/**
 * @typedef {Object} BlotDecisions
 * @property {number | null} target_cpa_cents
 * @property {string | null} target_cpa_source — what drove the value (aov_margin_buffer / past_meta / industry)
 * @property {string | null} optimization_event — PURCHASE / IC / ATC / LINK_CLICK
 * @property {1 | 2 | null} ad_set_count
 * @property {Object | null} budget_split_pct — null or { prospecting, retention }
 * @property {Object | null} ads_per_ad_set — { prospecting, retention? }
 * @property {Object | null} audience_strategy
 * @property {Object | null} profitability_verdict — strong | tight | weak + math
 * @property {SoftWarning[]} soft_warnings
 *
 * --- LLM strategist refactor (Phase 4+) ---
 * @property {Object | null} decision_context — three-layer strategist brief from computeDecisionContext.
 *                                              Persisted so review card + frontend can read same source as LLM saw.
 * @property {Object | null} proposed_plan — LLM-articulated structured plan (PlanOutputSchema-conforming)
 *                                            after sanity check. Lifted into plan_data on user Propose.
 * @property {Object | null} proposed_plan_meta — { source: "llm_articulated"|"minimal_safe_fallback",
 *                                                  exclusion_auto_injected: { audience_id } | null,
 *                                                  retry_count: number,
 *                                                  generated_at: ISO }
 */

/**
 * @typedef {Object} SoftWarning
 * @property {"info" | "warn" | "critical"} severity
 * @property {string} source — guardrail name (e.g. "signalDensity", "checkCpaSanity")
 * @property {string} message
 * @property {string | null} citation
 * @property {string | null} recommendation
 * @property {string} computed_at — ISO
 */

// ── Runtime helpers ──────────────────────────────────────────────────────

/**
 * Minimal shape check — like `validatePlanDataShape` in planDataSchema.js.
 * Returns the array of missing-field paths (empty when valid).
 *
 * @param {*} draft
 * @returns {string[]}
 */
export function validateWorkingDraft(draft) {
  if (!draft || typeof draft !== "object") return ["(root is not an object)"];
  const missing = [];
  if (!draft.user_inputs || typeof draft.user_inputs !== "object") missing.push("user_inputs");
  if (!("context_snapshot" in draft)) missing.push("context_snapshot");
  if (!draft.blot_decisions || typeof draft.blot_decisions !== "object") missing.push("blot_decisions");
  if (typeof draft.updated_at !== "string") missing.push("updated_at");
  return missing;
}

/**
 * Empty working_draft shape for first-turn initialization. context_snapshot
 * stays null until loaders populate it.
 *
 * @returns {WorkingDraft}
 */
export function emptyWorkingDraft() {
  return {
    user_inputs: {
      intent: null,
      objective_choice: "OUTCOME_SALES",
      product_id_choice: null,
      aov_override_cents: null,
      margin_override_pct: null,
      aov_acked_for_product: {},
      // budget_intent: USER-CONFIRMED only — set on card submit.
      // budget_extraction: SPECULATIVE signals from chat — set by
      // extract_budget_intent. Strategy classifier reads extraction only
      // when persisted_at > budget_intent.confirmed_at.
      // schedule_intent kept for legacy in-flight conversations only.
      budget_intent: null,
      budget_extraction: null,
      schedule_intent: null,
      geo_intent: null,
      pixel_id_choice: null,
      customer_list_choice: null,
      sub_niche_choice: null,
      catalog_skipped: false,
      catalog_connect_initiated_at: null,
      notes: [],
      warnings_acknowledged_at: null,
      recommendations_acknowledged_at: null,
      proposed_at: null,
    },
    context_snapshot: null,
    blot_decisions: {
      target_cpa_cents: null,
      target_cpa_source: null,
      optimization_event: null,
      ad_set_count: null,
      budget_split_pct: null,
      ads_per_ad_set: null,
      audience_strategy: null,
      profitability_verdict: null,
      budget_recommendation: null,  // computeBudgetRecommendation output, refreshed every turn
      budget_strategy: null,        // computeBudgetStrategy output: case + kill rules + options
      sac_state: null,              // resolveSac output: regime, categories, restrictions — recomputed every turn
      soft_warnings: [],
    },
    updated_at: new Date().toISOString(),
  };
}
