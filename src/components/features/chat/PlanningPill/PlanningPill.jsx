"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import Modal from "@/components/ui/Modal";
import { computePillState } from "./pillState";
import {
  findLatestUnsubmittedCard,
  findLatestPlanBriefMessage,
  scrollToIntakeCard,
} from "./resumeHelpers";

/**
 * Sticky planning pill — anchors plan state above the chat composer and
 * subsumes the old ActiveCardPill. Shown whenever working_draft exists.
 *
 * Resume is scroll-only:
 *   - Intake incomplete → scroll to the latest unsubmitted intake card.
 *   - Intake complete   → scroll to the latest plan brief in history.
 *   - Neither available → button is disabled. We deliberately do NOT call
 *     the /api/blot/plan/resume endpoint anymore. Resume is a navigation
 *     affordance, not a way to advance the conversation.
 *
 * Cancel opens an in-UI confirmation modal (replaces window.confirm). Modal
 * confirm calls onCancel; deny just closes.
 *
 * Click outside the pill (when expanded) collapses it.
 */
export default function PlanningPill({
  workingDraft,
  workingDraftInputs,
  messages,
  onCancel,
}) {
  const [expanded, setExpanded] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const pillRef = useRef(null);
  const pill = computePillState(workingDraft);

  // Resume target: where to scroll when the user clicks Resume. Recomputed
  // when chat history or submitted-input state changes so the button stays
  // accurate (disabled vs. live target) as intake progresses.
  const resumeTarget = useMemo(() => {
    if (!pill) return null;
    if (pill.isComplete) {
      return findLatestPlanBriefMessage(messages);
    }
    return findLatestUnsubmittedCard(messages, workingDraftInputs);
  }, [pill?.isComplete, messages, workingDraftInputs]);

  useEffect(() => {
    if (pill) {
      console.log("[blot:client:pill] render", {
        title: pill.title,
        filled: pill.filled,
        total: pill.total,
        isComplete: pill.isComplete,
        hasResumeTarget: !!resumeTarget,
        fields: pill.fields.map((f) => ({ key: f.key, filled: f.filled })),
      });
    } else {
      console.log("[blot:client:pill] hidden (no working_draft)");
    }
  }, [pill?.title, pill?.filled, pill?.isComplete, resumeTarget]);

  // Click-outside-to-collapse — only attach the listener while expanded
  // so we don't run a global mousedown handler when the pill is closed.
  useEffect(() => {
    if (!expanded) return;
    function handleClickOutside(e) {
      if (pillRef.current && !pillRef.current.contains(e.target)) {
        setExpanded(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [expanded]);

  const handleToggle = useCallback(() => setExpanded((v) => !v), []);

  const handleResume = useCallback(
    (e) => {
      e?.stopPropagation();
      if (!resumeTarget) {
        // Defensive: button should be disabled in this state; log if we get here.
        console.log("[blot:client:pill] resume clicked with no target — no-op");
        return;
      }
      console.log("[blot:client:pill] resume scroll", resumeTarget);
      scrollToIntakeCard(resumeTarget.messageId);
      setExpanded(false);
    },
    [resumeTarget]
  );

  const handleCancelClick = useCallback(
    (e) => {
      e.stopPropagation();
      setShowCancelModal(true);
    },
    []
  );

  const handleConfirmCancel = useCallback(() => {
    console.log("[blot:client:pill] cancel confirmed");
    setShowCancelModal(false);
    onCancel?.();
  }, [onCancel]);

  const handleDismissCancel = useCallback(() => {
    setShowCancelModal(false);
  }, []);

  if (!pill) return null;
  const { title, filled, total, isComplete, fields } = pill;
  const resumeDisabled = !resumeTarget;
  const resumeLabel = isComplete ? "Review plan" : "Resume";

  return (
    <>
      <div className="flex justify-center pointer-events-none mb-2">
        <div
          ref={pillRef}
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
                  disabled={resumeDisabled}
                  title={
                    resumeDisabled
                      ? isComplete
                        ? "No plan brief in this conversation yet"
                        : "No active card to jump to"
                      : undefined
                  }
                  className="flex-1 px-2 py-1 text-[11px] font-medium rounded-md bg-paper text-plum hover:bg-paper/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-paper"
                >
                  {resumeLabel}
                </button>
                <button
                  type="button"
                  onClick={handleCancelClick}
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

      <Modal
        isOpen={showCancelModal}
        onClose={handleDismissCancel}
        title="Cancel this plan?"
      >
        <p className="text-sm text-slate leading-relaxed">
          Your progress will be lost. To restart, click <span className="font-medium text-ink">Plan</span> in chat or @mention a product.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDismissCancel}
            className="px-3 py-2 text-sm font-medium rounded-lg text-ink hover:bg-ink/5 transition-colors"
          >
            Keep planning
          </button>
          <button
            type="button"
            onClick={handleConfirmCancel}
            className="px-3 py-2 text-sm font-medium rounded-lg bg-ink text-paper hover:bg-ink/90 transition-colors"
          >
            Cancel plan
          </button>
        </div>
      </Modal>
    </>
  );
}
