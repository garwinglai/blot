"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useFieldSaver } from "../useFieldSaver";
import { useFieldLock } from "../adFormSource";
import { AD_FIELDS } from "@/lib/ads/meta/liveEditability";
import FieldShell from "./FieldShell";
import InstantFormEditorModal from "../../InstantFormEditor";
import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";
import { adNeedsPageLink } from "@/lib/ads/plan/pageLinkRule";

/**
 * Destination — where the ad click goes (labeled "Destination" in the UI;
 * persisted under the landing_url row key).
 *
 * This field IS the ad's link: push sends exactly what is here and nothing
 * else. Blot fills it with the product's page when it builds the ads, so an
 * empty field means there was no link to fill. Saved via useFieldSaver with
 * row_key="landing_url".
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
export default function LandingUrlField({ planId, adIndex, creative, planData = null, leadDestination = null, leadFormName = null, leadFormSpec = null, needed = false, onLeadFormSaved = null, onSaved }) {
  if (leadDestination === "INSTANT_FORM") {
    return <InstantFormDestination planId={planId} adIndex={adIndex} creative={creative} leadFormName={leadFormName} leadFormSpec={leadFormSpec} needed={needed} onLeadFormSaved={onLeadFormSaved} />;
  }
  return <WebsiteLandingUrl planId={planId} adIndex={adIndex} creative={creative} required={adNeedsPageLink(planData, creative)} needed={needed} onSaved={onSaved} />;
}

// Instant Form: the in-ad form for THIS ad. Prefers the ad's own form and
// falls back to the campaign form. Edit opens the full editor (config +
// Meta-like preview + a per-ad apply picker). Meta needs a privacy policy
// before the form can go live, so an unfinished form shows a red note.
function InstantFormDestination({ planId, adIndex, creative, leadFormName, leadFormSpec, needed = false, onLeadFormSaved }) {
  const [editing, setEditing] = useState(false);
  const adFormName = creative?.lead_form_name || leadFormName;
  const adSpec = creative?.lead_form_spec || leadFormSpec;
  const needsPrivacy = !!normalizePrivacyUrl(adSpec?.privacyPolicyUrl).error;

  return (
    <FieldShell
      needed={needed}
      label="Destination"
      info="Where people go when they tap this ad. This campaign collects their details in a form inside Facebook, so there is no page to send them to."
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

function WebsiteLandingUrl({ planId, adIndex, creative, required, needed = false, onSaved }) {
  const lock = useFieldLock(AD_FIELDS.DESTINATION);
  const { value, onChange, commit, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "landing_url",
    currentValue: creative.landing_url ?? "",
    onSaved,
  });
  const empty = !String(value || "").trim();

  return (
    <FieldShell
      needed={needed}
      label="Destination"
      info="Where people go when they tap this ad, like your product page or a landing page."
      hint={required ? null : "optional"}
      saving={saving}
      error={error}
      required={required}
      lock={lock}
    >
      <input
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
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
