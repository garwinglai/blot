/**
 * Apply a date selection to a URLSearchParams for the Meta data hooks.
 *
 * The selection is either a string preset ("last_7d", "maximum", …) or a custom
 * range object { start, end }. Custom ranges emit `since`/`until`; the API
 * routes read those back into a Meta `time_range`. Presets emit `datePreset`.
 *
 * Centralized so every hook (campaign, ad set, ad, insights) handles custom
 * ranges identically — passing the object straight to params.set() would
 * serialize it to "[object Object]" and silently break the fetch.
 */
export function setDateParams(params, datePreset) {
  if (!datePreset) return;
  if (typeof datePreset === "object") {
    if (datePreset.start) params.set("since", datePreset.start);
    if (datePreset.end) params.set("until", datePreset.end);
  } else {
    params.set("datePreset", datePreset);
  }
}
