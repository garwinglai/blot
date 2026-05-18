/**
 * Pure state transition for working_draft.
 *
 * Applies a single field update (or a batch of fields) to the working_draft
 * and returns the new state. Used by:
 *   - update_inputs tools (LLM-driven field set)
 *   - synthetic triggers (intake-card submit, button-click)
 *   - server-side resolvers (deterministic prefill)
 *
 * NEVER mutates the input. Always returns a new object — safe to feed back
 * into Supabase metadata writes without aliasing.
 */

import { ALL_FIELDS } from "./fields";

/**
 * @param {Object|null} draft   — current working_draft (or null to create)
 * @param {Object} patch        — { field_name: value, ... } for user_inputs OR
 *                                full top-level keys (title, plan_id, etc.)
 * @param {Object} [options]
 * @param {string} [options.actor]  — "user" | "button" | "system" — recorded in history
 * @param {string} [options.lastIntakeCard] — card id just surfaced/submitted
 * @returns {Object} new working_draft
 */
export function advanceWorkingDraft(draft, patch = {}, options = {}) {
  const base = draft || {
    title: null,
    plan_id: null,
    user_inputs: {},
    detour_count: 0,
    last_intake_card: null,
    history: [],
    created_at: new Date().toISOString(),
  };

  // Split patch: keys matching ALL_FIELDS go under user_inputs; others stay at top level.
  const fieldPatch = {};
  const topLevelPatch = {};
  for (const [k, v] of Object.entries(patch)) {
    if (ALL_FIELDS.includes(k)) fieldPatch[k] = v;
    else topLevelPatch[k] = v;
  }

  const next = {
    ...base,
    ...topLevelPatch,
    user_inputs: { ...(base.user_inputs || {}), ...fieldPatch },
    updated_at: new Date().toISOString(),
  };

  if (options.lastIntakeCard) next.last_intake_card = options.lastIntakeCard;

  // History is best-effort — caps at 50 entries so metadata JSONB doesn't bloat.
  if (Object.keys(fieldPatch).length > 0) {
    const entry = {
      ts: next.updated_at,
      actor: options.actor || "system",
      fields: Object.keys(fieldPatch),
    };
    next.history = [...(base.history || []), entry].slice(-50);
  }

  return next;
}

/**
 * Reset detour counter — called by the route handler when a plan-related
 * tool fires this turn. Pure: returns new state.
 */
export function resetDetourCount(draft) {
  if (!draft) return draft;
  return { ...draft, detour_count: 0 };
}

/**
 * Increment detour counter — called by the route handler when this turn
 * had no plan-related tool calls but a plan is in progress.
 */
export function incrementDetourCount(draft) {
  if (!draft) return draft;
  return { ...draft, detour_count: (draft.detour_count || 0) + 1 };
}
