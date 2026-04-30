/**
 * v5 Phase F — Action-type re-evaluation cadence table.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §15 (user actions and re-evaluation cadence).
 * Locked v1: 21 v5 action types + `detected_user_action` flag = 22 rows.
 * `unpause_campaign` is a single CHECK enum value with two sub-cadences
 * (<72h vs >72h pause); the >72h "full reset" branch is selected at runtime
 * via signal_data.pause_duration_h and is NOT a separate row here.
 *
 * Each row encodes:
 *   - actionType            : matches lifecycle_actions.action_type CHECK enum
 *                             (extended in 20260429_v5_lifecycle_actions_extensions.sql)
 *   - metaLearningImpact    : Meta delivery learning behavior — drives whether
 *                             the action surfaces proactively or only via
 *                             conflict-card user choice (full-reset actions
 *                             are NEVER proactive per master §15)
 *   - confidence            : research grade per master §15 (HIGH | MEDIUM |
 *                             LOW | UNVERIFIED)
 *   - suppressFindingsOn    : finding/stage keys the analyzer must skip while
 *                             this action's suppression window is active
 *   - reEvaluateAtDays      : day offsets after action for measurement +
 *                             outcome verdict; first entry is the primary
 *                             outcome window (used by recordOutcome.js)
 *
 * Lookups: getActionTypeRow(actionType) → row | null
 *          getOutcomeWindowMs(actionType) → milliseconds (primary cadence)
 *          isProactiveSafe(actionType) → bool (false for full-reset/terminal)
 *
 * Source: BLOT-V5-ARCHITECTURE.md §15 verbatim | confidence: per-row.
 */

// Source: master §15 table | confidence: per-row inline
export const ACTION_TYPE_TABLE = [
  { actionType: "creative_rotation",                metaLearningImpact: "partial reset on new ads",   confidence: "HIGH",       suppressFindingsOn: ["hook", "click"],          reEvaluateAtDays: [3, 5, 7] },
  { actionType: "creative_kill",                    metaLearningImpact: "none on remaining (2026 ASC)", confidence: "HIGH",     suppressFindingsOn: [],                          reEvaluateAtDays: [3] },
  { actionType: "add_creative_to_existing_adset",   metaLearningImpact: "none (2026 ASC)",            confidence: "HIGH",       suppressFindingsOn: [],                          reEvaluateAtDays: [3] },
  { actionType: "audience_edit",                    metaLearningImpact: "full reset",                 confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "budget_change_under_20pct",        metaLearningImpact: "none",                       confidence: "LOW",        suppressFindingsOn: [],                          reEvaluateAtDays: [1, 3] },
  { actionType: "budget_change_over_20pct",         metaLearningImpact: "full reset",                 confidence: "LOW",        suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "offer_change",                     metaLearningImpact: "none on Meta, full on funnel", confidence: "MEDIUM",   suppressFindingsOn: ["atc", "purchase"],         reEvaluateAtDays: [3, 5, 7] },
  { actionType: "lp_change",                        metaLearningImpact: "none on Meta, full post-click", confidence: "MEDIUM",  suppressFindingsOn: ["lpv", "atc", "purchase"], reEvaluateAtDays: [3, 5, 7] },
  { actionType: "link_landing_page_change",         metaLearningImpact: "resets pixel signal",        confidence: "MEDIUM",     suppressFindingsOn: ["lpv", "atc", "purchase"], reEvaluateAtDays: [3, 5, 7] },
  { actionType: "pause_campaign",                   metaLearningImpact: "terminal",                   confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [] },
  { actionType: "unpause_campaign",                 metaLearningImpact: "none",                       confidence: "MEDIUM",     suppressFindingsOn: [],                          reEvaluateAtDays: [1, 3] },
  // unpause_campaign at >72h pause path encoded via signal_data.pause_duration_h; default cadence above is the <72h case.
  { actionType: "optimization_event_change",        metaLearningImpact: "full reset",                 confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "placement_edit",                   metaLearningImpact: "full reset",                 confidence: "UNVERIFIED", suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "bid_strategy_change",              metaLearningImpact: "full reset",                 confidence: "MEDIUM",     suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "schedule_change",                  metaLearningImpact: "partial reset",              confidence: "UNVERIFIED", suppressFindingsOn: [],                          reEvaluateAtDays: [1, 3] },
  { actionType: "geo_edit",                         metaLearningImpact: "full reset on new geos",     confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "age_or_gender_edit",               metaLearningImpact: "full reset",                 confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 10] },
  { actionType: "product_swap",                     metaLearningImpact: "functionally new campaign",  confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 14] },
  { actionType: "pixel_reconnect",                  metaLearningImpact: "none on delivery; observability changes", confidence: "HIGH", suppressFindingsOn: ["observability"],   reEvaluateAtDays: [1, 3] },
  { actionType: "regenerate_plan",                  metaLearningImpact: "resets entire frame",        confidence: "HIGH",       suppressFindingsOn: ["all"],                     reEvaluateAtDays: [3, 7, 14] },
  { actionType: "remove_winning_ad",                metaLearningImpact: "partial reset on remaining mix", confidence: "MEDIUM", suppressFindingsOn: ["hook", "click"],          reEvaluateAtDays: [3, 5] },
  { actionType: "detected_user_action",             metaLearningImpact: "unknown",                    confidence: "LOW",        suppressFindingsOn: [],                          reEvaluateAtDays: [3, 7] },
];

const BY_TYPE = new Map(ACTION_TYPE_TABLE.map((r) => [r.actionType, r]));

// Source: master §15 — full-reset and terminal actions never proactive | confidence: HIGH
// Substring match handles "full reset", "full reset on new geos", "partial reset on new ads",
// "terminal", "functionally new campaign", "resets entire frame", "resets pixel signal".
// Partial-reset on creative actions stays proactive-safe — overridden via PROACTIVE_SAFE_OVERRIDES below.
const NON_PROACTIVE_KEYWORDS = ["full reset", "terminal", "functionally new", "resets entire", "resets pixel"];
const PROACTIVE_SAFE_OVERRIDES = new Set([
  "creative_rotation",                 // partial reset on new ads is OK — within Meta-safe-zone (§15)
  "remove_winning_ad",                 // partial reset on remaining mix is OK
  "schedule_change",                   // partial reset
]);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getActionTypeRow(actionType) {
  return BY_TYPE.get(actionType) || null;
}

/**
 * Primary outcome measurement window (ms) per master §15.
 * recordOutcome.js consumes this to replace the legacy 72h hardcode.
 * Returns null when the action has no scheduled re-evaluation (e.g. pause_campaign).
 */
export function getOutcomeWindowMs(actionType) {
  const row = BY_TYPE.get(actionType);
  if (!row || !row.reEvaluateAtDays.length) return null;
  return row.reEvaluateAtDays[0] * MS_PER_DAY;
}

/**
 * Master §15 + §10: full-reset / terminal actions surface only as conflict-card
 * user choices, never as proactive Blot recommendations.
 */
export function isProactiveSafe(actionType) {
  const row = BY_TYPE.get(actionType);
  if (!row) return false;
  if (PROACTIVE_SAFE_OVERRIDES.has(actionType)) return true;
  const impact = row.metaLearningImpact || "";
  return !NON_PROACTIVE_KEYWORDS.some((kw) => impact.includes(kw));
}
