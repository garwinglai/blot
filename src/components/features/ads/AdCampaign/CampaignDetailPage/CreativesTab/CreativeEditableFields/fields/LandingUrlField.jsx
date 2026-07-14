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
 *
 * Instant Form campaigns don't send clicks to a URL — leads fill out a
 * Meta form inside the ad. The destination is campaign-wide (one form for
 * every ad, set in the brief + created in the launch review), so for those
 * plans this field SHOWS the attached form instead of a URL input.
 */
export default function LandingUrlField({ planId, adIndex, creative, planLandingUrl, leadDestination = null, leadFormName = null, onSaved }) {
  if (leadDestination === "INSTANT_FORM") {
    return <InstantFormDestination leadFormName={leadFormName} />;
  }
  return <WebsiteLandingUrl planId={planId} adIndex={adIndex} creative={creative} planLandingUrl={planLandingUrl} onSaved={onSaved} />;
}

// Instant Form: read-only display of the campaign's in-ad form. The form is
// campaign-wide, so it's the same on every ad; it's created in the launch
// review (privacy policy URL), which is where the "not set up yet" state
// points. Editing the form's questions is a separate step (launch review).
function InstantFormDestination({ leadFormName }) {
  return (
    <FieldShell label="Destination" hint="in-ad form" as="div">
      <div className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 text-[10px] font-medium text-plum bg-plum/[0.08] px-1.5 py-0.5 rounded">
            Instant Form
          </span>
          <span className="text-ink truncate">{leadFormName || "Not created yet"}</span>
        </div>
        <p className="text-[11px] text-slate/60 mt-1.5 leading-snug">
          {leadFormName
            ? "Leads fill this out inside the ad — no landing page. Same form across every ad."
            : "You'll add your privacy policy and create the form in the launch review."}
        </p>
      </div>
    </FieldShell>
  );
}

function WebsiteLandingUrl({ planId, adIndex, creative, planLandingUrl, onSaved }) {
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
