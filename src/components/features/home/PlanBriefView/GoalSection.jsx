"use client";

import { useState } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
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
  const rec = pd.goal_recommendation;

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
        <>
          <p className="text-lg font-semibold text-ink/70 mb-3">
            {chosenLabel}
            {shortLabel && <span className="text-ink/40 font-normal"> ({shortLabel})</span>}
          </p>
          {rec && <GoalRecommendation rec={rec} />}
        </>
      )}
    </div>
  );
}

function GoalRecommendation({ rec }) {
  const Icon = rec.aligned ? CheckCircleIcon : ExclamationTriangleIcon;
  const iconColor = rec.aligned ? "text-emerald-600" : "text-amber-500";

  return (
    <div className="rounded-lg border border-slate/12 px-4 py-3 space-y-2">
      <div className="flex items-start gap-2">
        <Icon className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${iconColor}`} />
        <p className="text-sm text-ink/90 leading-snug">
          {rec.aligned
            ? "Your budget supports this goal."
            : `We recommend switching to ${rec.recommended_label}.`}
        </p>
      </div>

      {!rec.aligned && rec.description && (
        <p className="text-sm text-ink/70 leading-snug">{rec.description}</p>
      )}

      {rec.reasons?.length > 0 && (
        <ul className="space-y-1 pl-6">
          {rec.reasons.map((r, i) => (
            <li key={i} className="text-sm text-ink/70 leading-snug list-disc">
              {r}
            </li>
          ))}
        </ul>
      )}

      {rec.conclusion && !rec.aligned && (
        <p className="text-sm text-ink/60 leading-snug">{rec.conclusion}</p>
      )}
    </div>
  );
}
