"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { ChevronDownIcon, XMarkIcon, ArrowUpIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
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
 * Two display modes, picked based on whether the active intake card is in
 * the viewport:
 *
 *   - SCROLL MODE (active card exists AND scrolled out of view): pill is
 *     a single click target labeled "Resume: <step name>". Tapping it
 *     scrolls to the card. No expand chevron, no checklist. This is the
 *     fast path back when the user scrolled up to read history or wandered
 *     off into free-form chat above the active card.
 *
 *   - STATUS MODE (active card in view OR intake complete): the classic
 *     expandable pill. Tapping toggles a checklist of fields with their
 *     fill state. Cancel button lives in the expanded view. The Resume
 *     button is intentionally NOT here — scroll mode covers that need;
 *     when the card is already visible, there's nothing to scroll to.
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
  industryLabel = null,
  onCancel,
}) {
  const [expanded, setExpanded] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  // Default true so the very first render shows status mode while the
  // observer settles. Flipping to scroll-mode only when we're CERTAIN the
  // card is off-screen avoids a frame of jank.
  const [isResumeTargetVisible, setIsResumeTargetVisible] = useState(true);
  const pillRef = useRef(null);
  // industryLabel drives the conditional sub_niche row — passing it through
  // so the pill knows which industries need SAC disambiguation in the
  // checklist.
  const pill = computePillState(workingDraft, { industryLabel });

  // Resume target: where to scroll when the user clicks Resume. Recomputed
  // when chat history or submitted-input state changes so the target stays
  // accurate (null vs. live target) as intake progresses.
  const resumeTarget = useMemo(() => {
    if (!pill) return null;
    if (pill.isComplete) {
      return findLatestPlanBriefMessage(messages);
    }
    return findLatestUnsubmittedCard(messages, workingDraftInputs);
  }, [pill?.isComplete, messages, workingDraftInputs]);

  // Scroll-mode trigger: an active (unsubmitted) intake card exists and
  // it's currently OUT of the viewport. We deliberately don't enter scroll
  // mode for the plan-brief target (intake complete) — at that point the
  // pill is purely a status indicator and the user reaches the plan via
  // the dedicated plan link / Review button.
  const isInScrollMode = useMemo(() => {
    if (!pill || pill.isComplete) return false;
    if (!resumeTarget?.messageId) return false;
    return !isResumeTargetVisible;
  }, [pill?.isComplete, resumeTarget?.messageId, isResumeTargetVisible]);

  // IntersectionObserver on the active intake card. We can't compose this
  // into resumeHelpers because the DOM element only exists in the chat
  // panel render. The observer re-attaches when the target message id
  // changes (new card surfaced) or when the target becomes available.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const messageId = resumeTarget?.messageId;
    // No target → can't be in scroll mode; reset visibility to true so the
    // status-mode render is stable.
    if (!messageId || pill?.isComplete) {
      setIsResumeTargetVisible(true);
      return undefined;
    }
    const target = document.getElementById(`message-${messageId}`);
    if (!target) {
      // Target message isn't in the DOM yet (mid-stream, virtualized list,
      // pre-scroll). Treat as "visible" so we stay in status mode until
      // the DOM catches up; the next render cycle re-runs this effect.
      setIsResumeTargetVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // threshold 0 means "any part touching viewport counts as
          // visible." Card is typically large; entering or leaving the
          // visible area is what we want to react to.
          setIsResumeTargetVisible(entry.isIntersecting);
        }
      },
      { threshold: 0 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [resumeTarget?.messageId, pill?.isComplete]);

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
  const { filled, total, isComplete, fields } = pill;

  // The "step name" surfaced in scroll mode is the label of the first
  // unfilled field. Falls back to the cardType-derived label if no field
  // is unfilled (defensive — shouldn't happen in scroll mode because
  // isInScrollMode requires !isComplete).
  const activeStepLabel = fields.find((f) => !f.filled)?.label || "intake";

  // SCROLL MODE — the entire pill is one click target that scrolls to the
  // active card. No expand chevron, no checklist, no Cancel inside this
  // mode (Cancel stays accessible by scrolling to the card and using the
  // pill's status mode there, OR via the modal if we needed it inline —
  // keeping the scroll-mode surface minimal is the point).
  if (isInScrollMode) {
    return (
      <>
        <div className="flex justify-center pointer-events-none mb-2">
          <button
            type="button"
            onClick={handleResume}
            className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 text-[12px] font-medium bg-plum text-paper rounded-2xl shadow-md hover:bg-plum/90 transition-colors"
            aria-label={`Scroll to ${activeStepLabel} card`}
          >
            <ArrowUpIcon className="w-3.5 h-3.5" />
            <span>Resume: {activeStepLabel}</span>
            <span className="opacity-80">
              {filled}/{total}
            </span>
          </button>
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

  // STATUS MODE — active card is in view, or intake is complete. Pill is
  // an expandable status indicator. Resume button intentionally absent —
  // scroll mode covers that need, and when the card is already visible
  // there's nothing to scroll to.
  return (
    <>
      <div className="flex justify-center pointer-events-none mb-2">
        <div
          ref={pillRef}
          className="pointer-events-auto inline-flex flex-col items-stretch w-fit max-w-[420px] bg-plum text-paper rounded-2xl shadow-md overflow-hidden"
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
            <span className="text-left">Planning Campaign</span>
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
              <div className="flex items-center justify-start pt-1">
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
