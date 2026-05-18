"use client";

import { useState, useCallback, useEffect } from "react";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { computePillState } from "./pillState";

/**
 * Sticky planning pill — anchors plan state above the chat composer.
 *
 * Shown whenever conversation.metadata.working_draft exists. Different from
 * ActiveCardPill (which points to a specific unsubmitted intake card); this
 * one shows OVERALL plan progress + offers resume/cancel actions.
 *
 * Click → emits onResume so the parent triggers the next intake card.
 * Cancel → onCancel clears working_draft (parent handles confirmation).
 *
 * Required field math lives in ./pillState.js so it can be unit tested
 * without a browser environment. Stays aligned with the agent's
 * nextRequiredField helper on the server.
 */

export default function PlanningPill({ workingDraft, onResume, onCancel }) {
  const [expanded, setExpanded] = useState(false);

  const handleToggle = useCallback(() => setExpanded((v) => !v), []);
  const handleResume = useCallback(
    (e) => {
      e.stopPropagation();
      onResume?.();
    },
    [onResume]
  );
  const handleCancel = useCallback(
    (e) => {
      e.stopPropagation();
      onCancel?.();
    },
    [onCancel]
  );

  const pill = computePillState(workingDraft);

  useEffect(() => {
    if (pill) {
      console.log("[blot:client:pill] render", {
        title: pill.title,
        filled: pill.filled,
        total: pill.total,
        isComplete: pill.isComplete,
        fields: pill.fields.map((f) => ({ key: f.key, filled: f.filled })),
      });
    } else {
      console.log("[blot:client:pill] hidden (no working_draft)");
    }
  }, [pill?.title, pill?.filled, pill?.isComplete]);

  if (!pill) return null;
  const { title, filled, total, isComplete, fields } = pill;

  return (
    <div className="flex justify-center pointer-events-none mb-2">
      <div
        className="pointer-events-auto inline-flex flex-col items-stretch min-w-[260px] max-w-[420px] bg-plum text-paper rounded-2xl shadow-md overflow-hidden"
        role="region"
        aria-label="Planning in progress"
      >
        <button
          type="button"
          onClick={handleToggle}
          className="flex items-center gap-2 px-3 py-2 text-[12px] font-medium hover:bg-plum/90 transition-colors"
          aria-expanded={expanded}
        >
          <span aria-hidden="true">●</span>
          <span className="flex-1 text-left truncate">Planning: {title}</span>
          <span className="opacity-80">
            {filled}/{total}
          </span>
          <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>

        {expanded && (
          <div className="px-3 pb-2 pt-1 border-t border-paper/15 text-[12px] space-y-1.5">
            <ul className="space-y-0.5">
              {fields.map((f) => (
                <li key={f.key} className="flex items-center gap-1.5">
                  <span aria-hidden="true">{f.filled ? "✓" : "○"}</span>
                  <span className={f.filled ? "" : "opacity-70"}>{f.label}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleResume}
                className="flex-1 px-2 py-1 text-[11px] font-medium rounded-md bg-paper text-plum hover:bg-paper/90 transition-colors"
              >
                {isComplete ? "Review plan" : "Resume"}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="px-2 py-1 text-[11px] font-medium rounded-md hover:bg-paper/15 transition-colors inline-flex items-center gap-1"
                aria-label="Cancel plan"
              >
                <XMarkIcon className="w-3 h-3" />
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
