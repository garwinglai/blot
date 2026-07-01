// Window filter options → Meta date_presets. "All time" is canonical: the
// persisted analysis + recommendations are always all-time; the other windows
// re-scope only the numbers via the deterministic /scope endpoint.
export const WINDOWS = [
  { value: "maximum", label: "All time" },
  { value: "last_7d", label: "Last 7 days" },
  { value: "last_14d", label: "Last 14 days" },
  { value: "last_30d", label: "Last 30 days" },
  { value: "last_90d", label: "Last 90 days" },
];

export const WINDOW_LABEL = Object.fromEntries(WINDOWS.map((w) => [w.value, w.label]));
