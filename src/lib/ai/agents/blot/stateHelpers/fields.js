/**
 * Single source of truth for the intake field schema.
 *
 * The unified agent treats intake as a structured checklist; this file
 * declares which fields exist, which are required, and how to display them.
 * State helpers (next-required, completeness, prefill) read from here so
 * adding a field is a one-line change.
 */

/**
 * cardName must match a case in ChatMessage.jsx's intake_card_request switch:
 *   product_pick, product_pricing, budget_schedule, meta_pixel, geo,
 *   customer_list, sub_niche, catalog.
 * Mismatches render as null (card silently missing). Keep this aligned.
 */
export const INTAKE_FIELDS = {
  product_id_choice: {
    label: "Product",
    required: true,
    cardName: "product_pick",
    prefillable: false,
  },
  budget_choice: {
    label: "Budget",
    required: true,
    cardName: "budget_schedule",
    prefillable: false,
  },
  audience_choice: {
    label: "Audience",
    required: true,
    cardName: "customer_list",
    prefillable: true, // can prefill from past campaigns or customer list
  },
  geo_choice: {
    label: "Geo",
    required: true,
    cardName: "geo",
    prefillable: true, // can prefill from brand kit
  },
  customer_list_choice: {
    label: "Customer list",
    required: false,
    cardName: "customer_list",
    prefillable: false,
  },
  pixel_choice: {
    label: "Pixel",
    required: false,
    cardName: "meta_pixel",
    prefillable: true, // can prefill from Meta integration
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
