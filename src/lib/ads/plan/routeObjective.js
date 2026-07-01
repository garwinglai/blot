/**
 * routeObjective — given an intake's objective + builder input, dispatch
 * to the right per-objective plan builder. Returns the { campaign, ad_sets,
 * economics, audit } fragment; the caller (prefillPlanFields) wraps this
 * with the top-level plan_data fields and applies constraint regime.
 *
 * Live builders: Sales, Leads, App (conversion objectives, per-objective
 * builders), and Traffic / Engagement / Awareness (upper-funnel, one shared
 * builder). App stays blocked at the supportedObjectives layer.
 */

import { buildSalesPlan } from "./buildSalesPlan";
import { buildLeadsPlan } from "./buildLeadsPlan";
import { buildAppPlan } from "./buildAppPlan";
import { buildUpperFunnelPlan } from "./buildUpperFunnelPlan";
import { SUPPORTED_OBJECTIVES } from "./planDataSchema";

/**
 * @param {string} objective — Meta objective enum (e.g. "OUTCOME_SALES")
 * @param {Object} input — builder-specific input payload
 * @returns {{ campaign, ad_sets, economics, audit }}
 */
export function routeObjective(objective, input) {
  if (!SUPPORTED_OBJECTIVES.includes(objective)) {
    throw new UnsupportedObjectiveError(
      `Phase 4 V1 supports ${SUPPORTED_OBJECTIVES.join(", ")}. Received: ${objective}. See PHASE-4-DEFERRED-SCOPE.md for the plan to support the rest.`
    );
  }

  switch (objective) {
    case "OUTCOME_SALES": return buildSalesPlan(input);
    case "OUTCOME_LEADS": return buildLeadsPlan(input);
    case "OUTCOME_APP_PROMOTION":   return buildAppPlan(input);
    case "OUTCOME_TRAFFIC":
    case "OUTCOME_ENGAGEMENT":
    case "OUTCOME_AWARENESS":
      return buildUpperFunnelPlan(objective, input);
    default:
      // Defensive: covered by SUPPORTED_OBJECTIVES check above.
      throw new UnsupportedObjectiveError(`No builder registered for ${objective}`);
  }
}

/**
 * Thrown when the intake objective is outside Phase 4 V1's supported set.
 * The intake UI should catch this and redirect the user (via the Chunk 8
 * guardrail) rather than surface a raw error.
 */
export class UnsupportedObjectiveError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsupportedObjectiveError";
    this.code = "unsupported_objective";
  }
}
