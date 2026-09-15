"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useFieldSaver } from "../useFieldSaver";
import FieldShell from "./FieldShell";
import InstantFormEditorModal from "../../InstantFormEditor";
import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";
import { adNeedsPageLink } from "@/lib/ads/plan/pageLinkRule";

/**
 * Destination — where the ad click goes (labeled "Destination" in the UI;
 * persisted under the landing_url row key).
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
 *
 * Whether a link is required is Meta's rule for the objective (pageLinkRule): sales,
 * traffic and website leads can't launch without one, so an empty field says so and the
 * ad is marked unfinished. Awareness and engagement can run without one.
 */
export default function LandingUrlField({ planId, adIndex, creative, planData = null, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onSaved }) {
  if (leadDestination === "INSTANT_FORM") {
    return <InstantFormDestination planId={planId} adIndex={adIndex} creative={creative} leadFormName={leadFormName} leadFormSpec={leadFormSpec} onLeadFormSaved={onLeadFormSaved} />;
  }
  return <WebsiteLandingUrl planId={planId} adIndex={adIndex} creative={creative} planLandingUrl={planLandingUrl} required={adNeedsPageLink(planData, creative)} onSaved={onSaved} />;
}

// Instant Form: the in-ad form for THIS ad. Prefers the ad's own form and
// falls back to the campaign form. Edit opens the full editor (config +
// Meta-like preview + a per-ad apply picker). Meta needs a privacy policy
// before the form can go live, so an unfinished form shows a red note.
function InstantFormDestination({ planId, adIndex, creative, leadFormName, leadFormSpec, onLeadFormSaved }) {
  const [editing, setEditing] = useState(false);
  const adFormName = creative?.lead_form_name || leadFormName;
  const adSpec = creative?.lead_form_spec || leadFormSpec;
  const needsPrivacy = !!normalizePrivacyUrl(adSpec?.privacyPolicyUrl).error;

  return (
    <FieldShell
      label="Destination"
      info="Where people go when they tap this ad. This campaign collects leads with an in-ad Instant Form, so there's no landing page to send them to."
      hint="in-ad form"
      as="div"
    >
      <div className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 text-[10px] font-medium text-plum bg-plum/[0.08] px-1.5 py-0.5 rounded">
            Instant Form
          </span>
          <span className="text-ink truncate flex-1">{adFormName || "Lead form"}</span>
          <button onClick={() => setEditing(true)}
            className="shrink-0 inline-flex items-center gap-1 text-[11px] text-plum hover:text-plum/80 transition-colors">
            <PencilSquareIcon className="w-3.5 h-3.5" /> Edit
          </button>
        </div>
        <p className={`text-[11px] mt-1.5 leading-snug ${needsPrivacy ? "text-apricot-deep" : "text-slate"}`}>
          {needsPrivacy
            ? "Needs a privacy policy link before it can launch. Click Edit to add it."
            : "Leads fill this out inside the ad — no landing page."}
        </p>
      </div>
      {editing && (
        <InstantFormEditorModal
          isOpen={editing}
          onClose={() => setEditing(false)}
          planId={planId}
          currentAdIndex={adIndex}
          spec={adSpec}
          onSaved={onLeadFormSaved}
        />
      )}
    </FieldShell>
  );
}

function WebsiteLandingUrl({ planId, adIndex, creative, planLandingUrl, required, onSaved }) {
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
  const empty = !String(value || "").trim();

  return (
    <FieldShell
      label="Destination"
      info="Where people go when they tap this ad. Defaults to your product URL. Change it to send this ad somewhere specific, like a collection or landing page."
      hint={isUsingProductUrl ? "from product URL" : required ? null : "optional"}
      saving={saving}
      error={error}
      required={required}
    >
      <input
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://"
        aria-invalid={required && empty ? true : undefined}
        className={`w-full text-[12px] px-3 py-2 rounded-md border bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 ${required && empty ? "border-apricot-deep/60" : "border-slate/25"}`}
      />
      {required && empty && (
        <p className="text-[11px] mt-1.5 leading-snug text-apricot-deep">
          Meta sends people who tap this ad to a page, so it can&apos;t launch without a link.
        </p>
      )}
    </FieldShell>
  );
}
