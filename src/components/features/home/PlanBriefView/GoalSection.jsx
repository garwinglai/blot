"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { getObjectiveDisplay, getObjectiveShortLabel } from "@/lib/utils/businessLanguage";
import SelectableChip from "@/components/ui/Chip/SelectableChip";

const GOAL_OPTIONS = [
  { key: "OUTCOME_SALES", label: "Drive sales (Sales)" },
  { key: "OUTCOME_TRAFFIC", label: "Get more visitors (Traffic)" },
  { key: "OUTCOME_ENGAGEMENT", label: "Boost engagement (Engagement)" },
  { key: "OUTCOME_LEADS", label: "Grow your customer list (Leads)" },
  { key: "OUTCOME_AWARENESS", label: "Get your brand noticed (Awareness)" },
];

export default function GoalSection({ plan, data, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const pd = data || plan?.plan_data || {};
  const chosenLabel = pd.user_goal_label || getObjectiveDisplay(pd.objective) || null;
  const shortLabel = getObjectiveShortLabel(pd.objective);

  if (!chosenLabel && !editing) return null;

  async function handleSelect(option) {
    if (!onUpdate || saving) return;
    setSaving(true);
    await onUpdate(
      { objective: option.key, user_goal_label: option.label },
      { regenerate: ["goal"] }
    );
    setSaving(false);
    setEditing(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-medium text-ink">Goal</h4>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="text-slate hover:text-ink transition-colors">
            <PencilSquareIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-wrap gap-2">
          {GOAL_OPTIONS.map((opt) => (
            <SelectableChip
              key={opt.key}
              label={opt.label}
              selected={pd.objective === opt.key}
              disabled={saving}
              onClick={() => handleSelect(opt)}
            />
          ))}
        </div>
      ) : (
        <p className="text-lg font-semibold text-ink/70 mb-3">
          {chosenLabel}
          {shortLabel && <span className="text-ink/40 font-normal"> ({shortLabel})</span>}
        </p>
      )}
    </div>
  );
}
