"use client";

import { useState } from "react";
import { ChoiceModal } from "@/components/ui";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { objectiveChoices } from "@/lib/ads/plan/objectiveOptions";

// Objective editor — the campaign objective. Changing it cascades: the
// optimization event has to be re-derived for the new objective (Sales →
// Purchase, Leads → Lead, etc.), so the save path pairs this with the
// PATCH `regenerate: ["goal"]` flag. Sales/Leads also require a pixel —
// the brief surfaces that separately.
//
// The option list lives in lib/ads/plan/objectiveOptions so this editor and the
// objective step of campaign creation offer exactly the same choices.
export default function ObjectiveEditor({ isOpen, onClose, currentObjective, onSave }) {
  // Seeded once per open. Re-seeding on every prop change threw the owner's
  // pick away when the previous save's revalidation landed mid-edit — see
  // useSeedOnOpen.
  const [objective, setObjective] = useSeedOnOpen(isOpen, currentObjective || "OUTCOME_SALES");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSave = async () => {
    if (saving || objective === currentObjective) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(objective);
      onClose();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ChoiceModal
      isOpen={isOpen}
      onCancel={() => {
        setError(null);
        onClose();
      }}
      title="Objective"
      description="What you want the campaign to achieve. Changing this re-derives the optimization event to match."
      options={objectiveChoices()}
      value={objective}
      onChange={setObjective}
      onContinue={handleSave}
      continueLabel="Save"
      continueDisabled={objective === currentObjective}
      busy={saving}
      error={error}
    />
  );
}
