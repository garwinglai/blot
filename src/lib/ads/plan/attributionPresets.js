/**
 * Attribution windows for a conversion ad set — how long after a click or view
 * Meta credits a conversion. Meta's default (and Blot's) is 7-day click + 1-day
 * view, which fits most DTC. Shorter windows attribute more conservatively.
 * Only valid on conversion-optimized ad sets (OFFSITE_CONVERSIONS); Meta rejects
 * it elsewhere, so push gates on that.
 *
 * Shared by the editor (options), transform (validation), push (→ Meta
 * attribution_spec), and the card row (label).
 */

export const ATTRIBUTION_DEFAULT = "7d_click_1d_view";

export const ATTRIBUTION_PRESETS = {
  "7d_click_1d_view": {
    label: "7-day click, 1-day view",
    description: "Meta's default. Credits a click within 7 days or a view within 1 day. Best for most.",
    spec: [{ event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 }],
  },
  "7d_click": {
    label: "7-day click",
    description: "Credits clicks within 7 days only — ignores view-throughs.",
    spec: [{ event_type: "CLICK_THROUGH", window_days: 7 }],
  },
  "1d_click_1d_view": {
    label: "1-day click, 1-day view",
    description: "Tighter window. Credits a click or view within 1 day. More conservative.",
    spec: [{ event_type: "CLICK_THROUGH", window_days: 1 }, { event_type: "VIEW_THROUGH", window_days: 1 }],
  },
  "1d_click": {
    label: "1-day click",
    description: "Strictest. Credits clicks within 1 day only.",
    spec: [{ event_type: "CLICK_THROUGH", window_days: 1 }],
  },
};

/** Normalize a stored value to a valid preset key, else the default. */
export function attributionKey(value) {
  return value && ATTRIBUTION_PRESETS[value] ? value : ATTRIBUTION_DEFAULT;
}

/** Meta attribution_spec array for a preset key (defaulted). */
export function attributionSpec(value) {
  return ATTRIBUTION_PRESETS[attributionKey(value)].spec;
}

/** Human label for a preset key (defaulted). */
export function attributionLabel(value) {
  return ATTRIBUTION_PRESETS[attributionKey(value)].label;
}
