/**
 * Single source of truth for the intake field schema.
 *
 * Field keys + isFilled predicates mirror what the existing strategist's
 * intake-submit endpoint actually writes to working_draft.user_inputs.
 * If these go out of sync, the planning pill won't check off as cards
 * complete and the next-required computation lies.
 *
 * Cross-reference with ActiveCardPill.isCardSubmitted — both surfaces must
 * agree on what "submitted" means for each card_type.
 *
 * cardName must match a case in ChatMessage.jsx's intake_card_request
 * switch: product_pick, product_pricing, budget_schedule, meta_pixel,
 * geo, customer_list, sub_niche, catalog.
 */

// Declaration order = intake surfacing order. The runtime walks REQUIRED_FIELDS
// (the `required: true` entries) and surfaces the first unfilled one. After the
// conversational restructure the only hard blockers are:
//   1. Product       — anchors everything else (+ its economics via the
//                       virtual product_pricing gate).
//   2. Budget        — gathered conversationally; the recommendation defaults
//                       geo (US) + audience (cold) so it never waits on them.
//   (Assets becomes required in Phase 4, asked last.)
//
// Audience, Geo, and Pixel are NON-BLOCKING (required: false). They default in
// the budget rec + plan builders, surface as soft nudges, and are editable in
// the plan document.
//
// Mirror REQUIRED_FIELDS in src/components/features/chat/PlanningPill/pillState.js —
// PlanningPill's copy is intentionally duplicated for client-bundle separation.
// Out-of-sync sets between the two break the pill's checklist.
export const INTAKE_FIELDS = {
  product_id_choice: {
    label: "Product",
    required: true,
    cardName: "product_pick",
    prefillable: false,
    isFilled: (ui) => !!ui?.product_id_choice,
  },
  // Audience — NON-BLOCKING. Defaults to cold prospecting in the budget rec +
  // plan builders. Surfaced as a soft nudge (gapClassifier SOFT), editable in
  // the plan doc. Kept in the schema so isFilled still resolves when the user
  // does pick a list.
  customer_list_choice: {
    label: "Audience",
    required: false,
    cardName: "customer_list",
    prefillable: false,
    // String id ("cold_prospecting" sentinel OR a real customer_list row UUID).
    isFilled: (ui) => !!ui?.customer_list_choice,
  },
  // Geo — NON-BLOCKING. Defaults to US-national. Surfaced as a soft nudge,
  // editable in the plan doc.
  geo_intent: {
    label: "Geo",
    required: false,
    cardName: "geo",
    prefillable: false,
    isFilled: (ui) => !!ui?.geo_intent,
  },
  budget_intent: {
    label: "Budget",
    required: true,
    // No card — budget is gathered CONVERSATIONALLY. Blot talks the number
    // through, always offers a recommendation, and calls the `set_budget` tool
    // when the user agrees. set_budget writes { budget_intent: { confirmed_at,
    // ... } } — the same shape the retired budget_schedule card used to write.
    // confirmed_at is what marks the field filled (staged ≠ confirmed).
    cardName: null,
    prefillable: false,
    isFilled: (ui) => !!ui?.budget_intent?.confirmed_at,
  },
  pixel_id_choice: {
    label: "Pixel",
    required: false,
    cardName: "meta_pixel",
    prefillable: false,
    // Meta pixel card may legitimately submit with null (user skipped, Blot
    // auto-picks). Presence of the KEY — set or null — means card was answered.
    isFilled: (ui) => ui && "pixel_id_choice" in ui,
  },
  // Asset references captured from #-mentions during plan chat. NOT an
  // intake card — no cardName, no required gate. Auto-accumulated across
  // turns by persistAssetMentions so the creative phase can read what the
  // user already shared without re-asking. Empty array is fine.
  asset_ids: {
    label: "Assets",
    required: false,
    cardName: null,
    prefillable: true,
    isFilled: (ui) => Array.isArray(ui?.asset_ids) && ui.asset_ids.length > 0,
  },
};

export const REQUIRED_FIELDS = Object.entries(INTAKE_FIELDS)
  .filter(([, meta]) => meta.required)
  .map(([key]) => key);

export const ALL_FIELDS = Object.keys(INTAKE_FIELDS);

/** Lookup the human-readable label for a field. Returns the raw key if unknown. */
export function fieldLabel(field) {
  return INTAKE_FIELDS[field]?.label || field;
}

/** Lookup the intake card name for a field. Returns null if no card exists. */
export function cardForField(field) {
  return INTAKE_FIELDS[field]?.cardName || null;
}

/**
 * Reverse lookup: which schema field does a given card_type fill?
 * Used by the request_intake_card safety rail to detect already-filled
 * cards (the LLM should never surface a card whose underlying field is
 * already set in user_inputs).
 *
 * Returns null when the card_type isn't a known intake card (e.g. legacy
 * aliases like "budget" / "schedule" → resolved by caller via INTAKE_FIELDS
 * iteration, or non-schema cards like "catalog" / "sub_niche" which don't
 * gate the required-field set).
 */
export function fieldForCard(cardName) {
  if (!cardName) return null;
  for (const [field, meta] of Object.entries(INTAKE_FIELDS)) {
    if (meta.cardName === cardName) return field;
  }
  return null;
}

/** Check if a field is filled, using its declared isFilled predicate. */
export function isFieldFilled(field, userInputs) {
  const meta = INTAKE_FIELDS[field];
  if (!meta) return false;
  return meta.isFilled(userInputs || {});
}
