"use client";

import AssetField from "./fields/AssetField";
import LandingUrlField from "./fields/LandingUrlField";
import HeadlineField from "./fields/HeadlineField";
import PrimaryTextField from "./fields/PrimaryTextField";
import CtaField from "./fields/CtaField";
import DescriptionField from "./fields/DescriptionField";

/**
 * Editable form for one creative_cohort_drafts row.
 *
 * Sits to the LEFT of the placement preview in CreativePreviewArea and lets
 * the user edit every copy field directly. Chat advises; this form is the editor.
 *
 * Each field is its own component owning its useFieldSaver instance so dirty
 * tracking is per-field — a stream write to ad 3's headline won't clobber
 * the user's in-progress edit on the same ad.
 *
 * Field order mirrors Meta's ad anatomy: asset + destination first
 * (what the ad IS), then headline + body (what it SAYS), then CTA
 * + description (the actionable / supporting bits).
 */
export default function CreativeEditableFields({ creative, planId, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onSaved, onPreviewChange }) {
  const adIndex = creative?.ad_index;

  if (!creative) return null;
  const shared = { planId, adIndex, creative, onSaved, onPreviewChange };

  return (
    <div className="space-y-4">
      <AssetField {...shared} />
      <LandingUrlField
        planId={planId}
        adIndex={adIndex}
        creative={creative}
        planLandingUrl={planLandingUrl}
        leadDestination={leadDestination}
        leadFormName={leadFormName}
        leadFormSpec={leadFormSpec}
        onLeadFormSaved={onLeadFormSaved}
        onSaved={onSaved}
      />
      <HeadlineField {...shared} />
      <PrimaryTextField {...shared} />
      <CtaField {...shared} />
      <DescriptionField {...shared} />
    </div>
  );
}
