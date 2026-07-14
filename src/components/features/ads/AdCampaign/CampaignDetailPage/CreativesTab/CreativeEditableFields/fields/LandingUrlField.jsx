"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";
import InstantFormEditorModal from "../../InstantFormEditor";
import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";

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
export default function LandingUrlField({ planId, adIndex, creative, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onSaved }) {
  if (leadDestination === "INSTANT_FORM") {
    return <InstantFormDestination planId={planId} leadFormName={leadFormName} leadFormSpec={leadFormSpec} onLeadFormSaved={onLeadFormSaved} />;
  }
  return <WebsiteLandingUrl planId={planId} adIndex={adIndex} creative={creative} planLandingUrl={planLandingUrl} onSaved={onSaved} />;
}

// Instant Form: the campaign's in-ad form. It's campaign-wide, so it's the same
// on every ad. Edit opens the full form editor (config + Meta-like preview);
// the missing-privacy state is what the launch review points back to. Meta
// needs a privacy policy before the form can go live, so an unfinished form
// shows a red "Needs privacy policy" note.
function InstantFormDestination({ planId, leadFormName, leadFormSpec, onLeadFormSaved }) {
  const [editing, setEditing] = useState(false);
  const needsPrivacy = !!normalizePrivacyUrl(leadFormSpec?.privacyPolicyUrl).error;

  return (
    <FieldShell label="Destination" hint="in-ad form" as="div">
      <div className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 text-[10px] font-medium text-plum bg-plum/[0.08] px-1.5 py-0.5 rounded">
            Instant Form
          </span>
          <span className="text-ink truncate flex-1">{leadFormName || "Lead form"}</span>
          <button onClick={() => setEditing(true)}
            className="shrink-0 inline-flex items-center gap-1 text-[11px] text-plum hover:text-plum/80 transition-colors">
            <PencilSquareIcon className="w-3.5 h-3.5" /> Edit
          </button>
        </div>
        <p className={`text-[11px] mt-1.5 leading-snug ${needsPrivacy ? "text-red-500" : "text-slate/60"}`}>
          {needsPrivacy
            ? "Needs a privacy policy link before it can launch. Click Edit to add it."
            : "Leads fill this out inside the ad — no landing page. Same form across every ad."}
        </p>
      </div>
      {editing && (
        <InstantFormEditorModal
          isOpen={editing}
          onClose={() => setEditing(false)}
          planId={planId}
          spec={leadFormSpec}
          onSaved={onLeadFormSaved}
        />
      )}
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
