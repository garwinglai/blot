/**
 * Build the `current_state` block of decision_context.
 *
 * Surfaces what the user has TODAY — budget intent, product economics,
 * pixel state, audience state, catalog status, past data summary. Everything
 * the strategist needs to reason about what's possible and what to recommend.
 *
 * Pure synchronous read — no I/O. Inputs already loaded into context_snapshot.
 */

import { effectiveAov, effectiveMargin, effectiveBudget, chosenProduct } from "../resolvers";
import { calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { classifyAudienceStateLoose } from "@/lib/audiences/state";

const PROFIT_BUFFER_PCT = 0.30; // target_cpa = break_even × (1 - 0.30)

export function buildCurrentState({ workingDraft, contextSnapshot }) {
  const aov = effectiveAov(workingDraft, contextSnapshot);
  const margin = effectiveMargin(workingDraft, contextSnapshot);
  const product = chosenProduct(workingDraft, contextSnapshot);
  const budget = effectiveBudget(workingDraft);
  const meta = contextSnapshot?.meta || null;

  // Pure math primitives — no projection involved
  const breakEvenCpaCents = (aov.value != null && margin.value != null)
    ? calculateBreakEvenCPA(aov.value, margin.value)
    : null;
  const targetCpaCents = breakEvenCpaCents != null
    ? Math.round(breakEvenCpaCents * (1 - PROFIT_BUFFER_PCT))
    : null;

  // Audience state — same classifier the UI + cron use, so all surfaces agree
  const audienceChoice = workingDraft?.user_inputs?.customer_list_choice;
  let audience = {
    customer_list_choice: audienceChoice ?? null,
    list_state: null,
    row_count: null,
    meta_match_count: null,
    is_approximate: false,
    meta_delivery_status: null,
    meta_operation_status: null,
  };
  if (audienceChoice && audienceChoice !== "cold_prospecting") {
    const list = (meta?.audiences || []).find((a) => a.id === audienceChoice);
    if (list) {
      const isFloor = list.meta_match_count_is_floor === true;
      const state = classifyAudienceStateLoose({
        status: list.status,
        matchCount: list.meta_match_count,
        deliveryStatus: list.meta_delivery_status,
        operationStatus: list.meta_operation_status,
        isFloor,
      });
      audience = {
        customer_list_choice: audienceChoice,
        list_state: state,
        row_count: list.row_count ?? null,
        meta_match_count: list.meta_match_count ?? null,
        // is_approximate now reads the authoritative is_floor flag from
        // Meta. Legacy rows without the flag fall back to the old proxy
        // (match_count === row_count && row_count < 1000) — same heuristic
        // the previous code used.
        is_approximate: isFloor
          || (list.meta_delivery_status == null
              && list.meta_match_count != null
              && list.row_count != null
              && list.meta_match_count === list.row_count
              && list.row_count < 1000),
        meta_delivery_status: list.meta_delivery_status ?? null,
        meta_operation_status: list.meta_operation_status ?? null,
      };
    }
  }

  return {
    budget_intent: budget.value
      ? {
          stated_daily_cents: budget.value.amount_cents,
          period: budget.value.period,
          duration_days: budget.value.duration_days || null,
          start_date: budget.value.start_date || null,
        }
      : null,
    product: product
      ? {
          id: product.id,
          name: product.name || product.title || null,
          type: product.product_type || null,
          aov_cents: aov.value,
          margin_pct: margin.value,
          break_even_cpa_cents: breakEvenCpaCents,
          target_cpa_cents: targetCpaCents,
        }
      : null,
    pixel: meta
      ? {
          connected: !!meta.pixel_id,
          pixel_id: meta.pixel_id || null,
          events_28d: meta.pixel_event_volumes_28d || null,
        }
      : { connected: false, pixel_id: null, events_28d: null },
    audience,
    catalog: meta?.product_catalog || { has_catalog: false, catalog_id: null, product_count: 0, source: null },
    past_data_summary: {
      layer_0_product_learnings_count: (contextSnapshot?.business?.past_learnings_count) || 0,
      layer_1_past_meta_ad_sets_count: (meta?.past_ad_sets || []).length,
      layer_1_freshest_recency_days: pickFreshestRecencyDays(meta?.past_ad_sets || []),
      layer_2_blot_network_match: false, // Phase 9 will populate
    },
    sac_regime: workingDraft?.blot_decisions?.sac_state?.regime || "standard",
  };
}

function pickFreshestRecencyDays(pastAdSets) {
  if (!pastAdSets.length) return null;
  let freshest = Infinity;
  const now = Date.now();
  for (const a of pastAdSets) {
    if (a?.effective_status === "ACTIVE") return 0;
    const last = a?.dates_active?.end || a?.updated_time || a?.dates_active?.start;
    if (!last) continue;
    const ms = new Date(last).getTime();
    if (!Number.isFinite(ms)) continue;
    const days = Math.max(0, (now - ms) / 86400000);
    if (days < freshest) freshest = days;
  }
  return Number.isFinite(freshest) ? Math.round(freshest) : null;
}
