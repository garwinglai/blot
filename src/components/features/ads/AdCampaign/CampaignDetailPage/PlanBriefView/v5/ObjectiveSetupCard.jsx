"use client";

import { useState } from "react";
import { ChoicePicker, Button } from "@/components/ui";
import { objectiveChoices } from "@/lib/ads/plan/objectiveOptions";

/**
 * The objective, asked ON THE CAMPAIGN PAGE rather than in a modal on the way
 * to it.
 *
 * ⚠️ THIS WAS A STEP IN THE CREATE FLOW AND IT WAS THE WRONG PLACE FOR IT. Every
 * other decision in a campaign is one the owner can turn to Blot about mid-way,
 * because the chat is right there beside the form. A modal covers the chat, so
 * the one question with the widest blast radius — it re-derives the conversion
 * event, decides whether a pixel is needed, and changes what every ad set below
 * means — was the single question nobody could ask about.
 *
 * So the draft is created without one and lands here. Same list and same
 * explanations the editor uses (objectiveOptions), rendered from the same
 * component the modal renders (ChoicePicker), on the page, with Blot reachable.
 *
 * It replaces the Objective row until there is one to show, then disappears.
 */
export default function ObjectiveSetupCard({ onSave }) {
  const [objective, setObjective] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSave = async () => {
    if (!objective || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(objective);
      // No success state and no reset: the save writes the objective, the plan
      // re-renders with it, and this card is gone.
    } catch (err) {
      setError(err?.message || "Couldn't save the objective. Try again.");
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper p-4">
      <h3 className="text-[15px] font-semibold text-ink">What is this campaign for?</h3>
      <p className="text-[13px] text-slate leading-relaxed mt-1 mb-4">
        Meta optimizes delivery toward the outcome you pick here, and everything
        below follows from it. Not sure which one fits? Ask Blot in the chat.
      </p>

      <ChoicePicker
        options={objectiveChoices()}
        value={objective}
        onChange={setObjective}
        disabled={saving}
        label="Campaign objective"
        detailPlaceholder="Pick one to see what Meta does with it."
      />

      <div className="flex items-center justify-end gap-3 mt-4 pt-4 border-t border-slate/10">
        {error && <p className="min-w-0 text-[12px] text-apricot-deep">{error}</p>}
        <Button
          variant="primary"
          size="sm"
          onClick={handleSave}
          disabled={!objective || saving}
          loading={saving}
        >
          Set objective
        </Button>
      </div>
    </div>
  );
}
