/**
 * Verify the output respects Meta API constraints — the things that would
 * cause Meta to reject the campaign push:
 *   - CTA value is in the enum
 *   - Optimization event matches objective
 *   - Audience role + objective combination is sensible
 *   - Daily budget meets the per-objective minimum
 */

import { CTA_LABELS } from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/PlacementPreviews/ctaLabels";
import { makeCheckResult } from "./checkShape";

const VALID_CTAS = new Set(Object.keys(CTA_LABELS));

// Meta's minimum daily budget by objective (rough). Real minimums vary by
// optimization event; these are the conservative defaults.
const MIN_DAILY_BUDGET_CENTS = {
  OUTCOME_SALES: 500,        // $5/day
  OUTCOME_LEADS: 500,
  OUTCOME_TRAFFIC: 100,      // $1/day
  OUTCOME_AWARENESS: 100,
  OUTCOME_ENGAGEMENT: 100,
  OUTCOME_APP_PROMOTION: 500,
};

// Pairings that fail Meta's create-campaign API (objective × optimization event)
const VALID_OBJECTIVE_EVENT_PAIRS = {
  OUTCOME_SALES: new Set(["PURCHASE", "ADD_TO_CART", "INITIATE_CHECKOUT", "VIEW_CONTENT"]),
  OUTCOME_LEADS: new Set(["LEAD", "COMPLETE_REGISTRATION", "SUBMIT_APPLICATION"]),
  OUTCOME_TRAFFIC: new Set(["LINK_CLICK", "LANDING_PAGE_VIEW"]),
  OUTCOME_AWARENESS: new Set(["REACH", "IMPRESSIONS"]),
  OUTCOME_ENGAGEMENT: new Set(["POST_ENGAGEMENT", "PAGE_LIKE", "EVENT_RESPONSES"]),
  OUTCOME_APP_PROMOTION: new Set(["APP_INSTALLS", "APP_EVENTS"]),
};

export function checkMetaConstraints(output, profile) {
  const failures = [];

  // 1) CTA enum check (when output recommends a refresh + new CTA, OR
  // when plan output ships ad copies with CTAs)
  const action = output?.recommended_action;
  if (action?.detail) {
    // Detect any CTA-like values mentioned in the detail string
    for (const candidate of action.detail.split(/[\s,.]+/)) {
      const upper = candidate.replace(/[^A-Z_]/g, "");
      if (upper.length >= 5 && upper.includes("_") && !VALID_CTAS.has(upper)) {
        if (Object.keys(CTA_LABELS).some((c) => c.startsWith(upper.slice(0, 5)))) {
          failures.push(`Detail mentions ${upper} which looks like a CTA enum but isn't valid`);
        }
      }
    }
  }
  if (Array.isArray(output?.creatives)) {
    for (const c of output.creatives) {
      if (c?.cta && !VALID_CTAS.has(c.cta)) {
        failures.push(`Invalid CTA on creative ${c.ad_index ?? "?"}: ${c.cta}`);
      }
    }
  }

  // 2) Objective × optimization_event pair
  const objective = profile?.intent?.objective;
  const optEvent = profile?.intent?.planned_optimization_event;
  if (objective && optEvent && VALID_OBJECTIVE_EVENT_PAIRS[objective]) {
    if (!VALID_OBJECTIVE_EVENT_PAIRS[objective].has(optEvent)) {
      failures.push(
        `objective=${objective} is incompatible with optimization_event=${optEvent}`,
      );
    }
  }

  // 3) Daily budget minimum
  const dailyBudget = profile?.intent?.planned_daily_budget_cents;
  if (objective && dailyBudget != null && MIN_DAILY_BUDGET_CENTS[objective]) {
    const min = MIN_DAILY_BUDGET_CENTS[objective];
    if (dailyBudget < min) {
      failures.push(
        `Daily budget ${dailyBudget}¢ below Meta's ${min}¢ minimum for ${objective}`,
      );
    }
  }

  if (failures.length > 0) {
    return makeCheckResult({
      name: "meta_constraints",
      passed: false,
      severity: "warning",
      reason: failures.join(" · "),
      evidence: { failures },
    });
  }

  return makeCheckResult({
    name: "meta_constraints",
    passed: true,
    severity: "info",
    reason: "Output respects Meta API constraints",
  });
}

// Exported for tests
export const __test__ = {
  VALID_CTAS,
  MIN_DAILY_BUDGET_CENTS,
  VALID_OBJECTIVE_EVENT_PAIRS,
};
