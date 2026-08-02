/**
 * planFieldConcept — map plan-edit fields to the human CONCEPT they touch.
 *
 * A plan edit can name the same idea at different levels: `optimization_event`
 * (plan) and `adset_optimization_event` (ad set) are one concept to a user.
 * The cascade detector and the strategist rethink both re-derive fields
 * independently, so without a shared notion of "same concept" they happily
 * restate an edit the user just made. This gives both a single dedupe key.
 */

const CONCEPT_BY_FIELD = {
  optimization_event: "optimization_event",
  adset_optimization_event: "optimization_event",
  budget_cents: "budget",
  adset_budget: "budget",
  set_ad_set_count: "ad_set_count",
  ad_set_count: "ad_set_count",
  test_ads: "ad_count",
  ad_count: "ad_count",
  test_angles: "angles",
  region: "region",
  adset_geo: "region",
  "audience.description": "audience",
  "audience.type": "audience",
  adset_audience: "audience",
  adset_interests: "audience",
};

/** The concept a field belongs to (defaults to the field name itself). */
export function fieldConcept(field) {
  return CONCEPT_BY_FIELD[field] || field;
}

/** Normalize a value for concept-equality: case- and whitespace-insensitive strings. */
export function normalizeConceptValue(value) {
  if (value == null) return null;
  if (typeof value === "number") return value;
  if (typeof value === "string") return value.trim().toUpperCase();
  return value;
}

/**
 * Build a concept → normalized-value map of what the user explicitly edited.
 * Accepts changes shaped as { field, new_value } or { field, newValue }.
 */
export function editedConceptValues(changes) {
  const map = new Map();
  for (const c of changes || []) {
    if (!c?.field) continue;
    const value = c.new_value !== undefined ? c.new_value : c.newValue;
    map.set(fieldConcept(c.field), normalizeConceptValue(value));
  }
  return map;
}

/**
 * True when the user explicitly edited this field's concept. Downstream
 * derivations (cascades, strategist suggestions) that touch a concept the user
 * just set are dropped: re-deriving the same value is redundant, and re-deriving
 * a DIFFERENT value contradicts the user's explicit choice and — for an applyable
 * suggestion — would silently revert their ask. The user owns the fields they
 * edit; a genuine soundness concern still surfaces through the warnings channel.
 */
export function conceptWasEdited(editedMap, field) {
  return editedMap.has(fieldConcept(field));
}
