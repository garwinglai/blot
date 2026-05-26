"use client";

import { useEffect, useState } from "react";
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
 * (what the ad IS), then headline + bodies (what it SAYS), then CTA
 * + description (the actionable / supporting bits).
 *
 * Primary text 2 is collapsed by default. Meta only renders the first
 * variant in the placement preview anyway, and most edits happen on
 * variant 1. If the ad already has a variant 2 from generation, we
 * auto-expand so the user doesn't lose visibility into existing content.
 */
export default function CreativeEditableFields({ creative, planId, planLandingUrl, onSaved, onPreviewChange }) {
  const adIndex = creative?.ad_index;
  const hasVariant2 = !!creative?.copy?.primary_texts?.[1]?.text?.trim();
  const [showVariant2, setShowVariant2] = useState(hasVariant2);

  // Reset when switching ads. Without this, expanding variant 2 on ad 3
  // would bleed into ad 5 when the user clicks through.
  useEffect(() => {
    setShowVariant2(hasVariant2);
  }, [adIndex, hasVariant2]);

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
        onSaved={onSaved}
      />
      <HeadlineField {...shared} />
      <PrimaryTextField {...shared} index={0} />
      {showVariant2 ? (
        <PrimaryTextField {...shared} index={1} />
      ) : (
        <button
          type="button"
          onClick={() => setShowVariant2(true)}
          className="text-[12px] text-plum hover:text-plum/80 transition-colors"
        >
          + Add a second primary text variant
        </button>
      )}
      <CtaField {...shared} />
      <DescriptionField {...shared} />
    </div>
  );
}
