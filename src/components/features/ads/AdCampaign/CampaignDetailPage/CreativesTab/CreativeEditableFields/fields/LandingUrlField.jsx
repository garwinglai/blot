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
  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "landing_url",
    currentValue: creative.landing_url || "",
    onSaved,
  });

  // Display the per-ad override when set; otherwise show the product URL
  // directly. The user sees the real destination without having to type.
  const displayed = value || planLandingUrl || "";
  const isUsingProductUrl = !value && Boolean(planLandingUrl);

  return (
    <FieldShell
      label="Landing URL"
      hint={isUsingProductUrl ? "from product URL" : null}
      saving={saving}
      error={error}
    >
      <input
        type="url"
        value={displayed}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://your-site.com/product"
        className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 focus:outline-none focus:ring-2 focus:ring-plum/30"
      />
    </FieldShell>
  );
}
