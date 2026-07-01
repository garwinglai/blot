"use client";

import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";

/**
 * Landing URL — where the ad click goes.
 *
 * Pre-fills with the plan's product URL so the user sees the actual
 * destination in the input by default. They only need to edit when they
 * want a different per-ad destination (e.g. a collection page or future
 * lead form). An empty value means "fall back to the plan product URL"
 * — Meta push reads creative.landing_url first then falls back to the
 * plan URL, so an unedited row stays clean in the DB.
 *
 * Saved via useFieldSaver with row_key="landing_url" — only writes when
 * the user actually changes the displayed value, so we don't persist
 * the product URL onto every cohort row just by rendering the editor.
 */
export default function LandingUrlField({ planId, adIndex, creative, planLandingUrl, onSaved }) {
  // Each ad carries its own landing URL on the cohort row. Newly seeded
  // rows get the plan's product URL baked in at seed time (see ensureSeed
  // in runBatch.js). For legacy rows where landing_url is still null, fall
  // back to planLandingUrl as the initial display value so the field is
  // prefilled out of the gate. Nullish coalescing — NOT `||` — so an
  // explicit empty string (user-cleared override) stays empty instead of
  // snapping back to the plan URL.
  const initialValue = creative.landing_url ?? planLandingUrl ?? "";
  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "landing_url",
    currentValue: initialValue,
    onSaved,
  });

  // Hint reflects "no per-ad override yet" — the displayed URL is coming
  // from the plan, not from a user edit on this row.
  const isUsingProductUrl = creative.landing_url == null && Boolean(planLandingUrl);

  return (
    <FieldShell
      label="Landing URL"
      hint={isUsingProductUrl ? "from product URL" : null}
      saving={saving}
      error={error}
    >
      <input
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
      />
    </FieldShell>
  );
}
