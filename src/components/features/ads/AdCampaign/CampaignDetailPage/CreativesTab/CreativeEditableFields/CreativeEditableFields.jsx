"use client";

import HookField from "./fields/HookField";
import HeadlineField from "./fields/HeadlineField";
import PrimaryTextField from "./fields/PrimaryTextField";
import CtaField from "./fields/CtaField";
import DescriptionField from "./fields/DescriptionField";

/**
 * Editable form for one creative_cohort_drafts row.
 *
 * Sits below the placement preview in CreativePreviewArea and lets the user
 * edit every copy field directly. Chat advises; this form is the editor.
 *
 * Each field is its own component owning its useFieldSaver instance so dirty
 * tracking is per-field — a stream write to ad 3's headline won't clobber
 * the user's in-progress hook edit on the same ad.
 */
export default function CreativeEditableFields({ creative, planId, onSaved }) {
  if (!creative) return null;
  const adIndex = creative.ad_index;

  return (
    <div className="space-y-4 mt-6 max-w-xl">
      <HookField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} />
      <HeadlineField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} />
      <PrimaryTextField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} index={0} />
      <PrimaryTextField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} index={1} />
      <CtaField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} />
      <DescriptionField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} />
    </div>
  );
}
