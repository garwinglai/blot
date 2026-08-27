"use client";

import { ChoiceModal } from "@/components/ui";
import { objectiveChoices } from "@/lib/ads/plan/objectiveOptions";

/**
 * The objective step of a hand-built campaign — the same question Ads Manager
 * asks first, from the same list the draft's own objective editor offers, so
 * changing your mind later shows you exactly these five again.
 *
 * App promotion is absent because the push rejects it. See objectiveOptions.
 */
export default function ObjectiveChoiceModal({ isOpen, value, onChange, onCancel, onContinue, busy, error }) {
  return (
    <ChoiceModal
      isOpen={isOpen}
      title="What should this campaign do?"
      description="Meta optimizes delivery toward whatever you pick here. It sets what counts as a result and how the campaign is judged."
      options={objectiveChoices()}
      value={value}
      onChange={onChange}
      onCancel={onCancel}
      onContinue={onContinue}
      continueLabel="Create campaign"
      busy={busy}
      error={error}
      detailPlaceholder="Pick a goal to see what Meta optimizes for and what it's good for."
    />
  );
}
