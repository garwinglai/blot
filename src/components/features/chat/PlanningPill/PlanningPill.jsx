"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  ChevronDownIcon,
  XMarkIcon,
  ArrowUpIcon,
  DocumentTextIcon,
} from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS, GLOW_COLORS_LIGHT } from "@/constants/glowColors";
import { useTheme } from "@/contexts/ThemeContext";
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
 * Three display modes, picked in order of precedence:
 *
 *   - VIEW PLAN MODE (intake complete + onViewPlan available): the pill
 *     becomes a glass-panel "View Plan" button that opens the campaign
 *     plan. A rotating-conic GlowEffect border fades in on hover (matches
 *     the GLOW_COLORS treatment used on the chat composer). Replaces the
 *     status checklist once there's a real plan to open — the checklist
 *     would be all-checks-no-action at that point.
 *
 *   - SCROLL MODE (active card exists AND scrolled out of view): pill is
 *     a single click target labeled "Resume: <step name>". Tapping it
 *     scrolls to the card. No expand chevron, no checklist. This is the
 *     fast path back when the user scrolled up to read history or wandered
 *     off into free-form chat above the active card.
 *
 *   - STATUS MODE (active card in view, intake incomplete): the classic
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
  conversationId = null,
  workingDraft,
  workingDraftInputs,
  messages,
  industryLabel = null,
  onCancel,
  // Opens the campaign plan panel. When provided AND intake is complete,
  // the pill flips to View Plan mode. Optional — without it the pill stays
  // in status mode after completion.
  onViewPlan = null,
  // Height of the bottom overlay (pill + input + footer). Used as a negative
  // rootMargin so a card scrolled "behind" the input bar reads as off-screen
  // — otherwise IntersectionObserver sees any pixel in the viewport and never
  // flips to scroll mode.
  overlayHeight = 0,
}) {
  const { isDark } = useTheme();
  const glowColors = isDark ? GLOW_COLORS : GLOW_COLORS_LIGHT;
  const [expanded, setExpanded] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  // Default true so the very first render shows status mode while the
  // observer settles. Flipping to scroll-mode only when we're CERTAIN the
  // card is off-screen avoids a frame of jank.
  const [isResumeTargetVisible, setIsResumeTargetVisible] = useState(true);
  const pillRef = useRef(null);

  // First-view tracking for the View Plan glow. The pill blinks its glow
  // border the first time a ready plan surfaces, and stops the moment the
  // user opens it — persisted per conversation so the blink doesn't return
  // on every reload. localStorage (not state alone) because the pill remounts
  // across panel switches and page loads.
  const viewedStorageKey = conversationId
    ? `blot:plan-viewed:${conversationId}`
    : null;
  const [hasViewedPlan, setHasViewedPlan] = useState(() => {
    if (typeof window === "undefined" || !viewedStorageKey) return false;
    try {
      return window.localStorage.getItem(viewedStorageKey) === "1";
    } catch {
      return false;
    }
  });

  const handleViewPlan = useCallback(() => {
    if (!hasViewedPlan) {
      setHasViewedPlan(true);
      if (viewedStorageKey) {
        try {
          window.localStorage.setItem(viewedStorageKey, "1");
        } catch {
          // Private mode / quota — the blink just won't persist; harmless.
        }
      }
    }
    onViewPlan?.();
  }, [hasViewedPlan, viewedStorageKey, onViewPlan]);
  // industryLabel drives the conditional sub_niche row — passing it through
  // so the pill knows which industries need SAC disambiguation in the
  // checklist.
  const pill = computePillState(workingDraft, { industryLabel });

  // Canonical "this draft became a plan" signal. The server stamps
  // user_inputs.proposed_at the moment a plan document emits (see
  // phaseDerivation.js — proposed_at is what flips the strategist into the
  // "emit" phase) and persists it BEFORE the done event, whereas the
  // working_draft → null cleanup is a fire-and-forget write AFTER the stream
  // closes. So on the post-propose render the client usually still holds the
  // full draft, and pill.isComplete alone is unreliable: it counts the
  // conditional sub_niche row that the server never requires to emit, so SAC
  // industries (Real Estate, Finance, Legal, …) read N-1/N and the pill stays
  // a checklist forever. proposed_at is the truthful, schema-driven signal.
  const draftProposed = !!workingDraft?.user_inputs?.proposed_at;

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
  // panel render.
  //
  // The negative bottom rootMargin shrinks the effective viewport by the
  // chat overlay height — without it, a card that has scrolled "behind"
  // the input bar still counts as intersecting (any pixel in viewport =
  // visible), so the pill never flips to scroll mode. Top rootMargin gets
  // a small buffer too so the flip happens once the card is meaningfully
  // out of the reading area, not just one pixel above.
  //
  // If the target DOM node doesn't exist yet (mid-stream, late mount), a
  // MutationObserver waits for it instead of bailing — otherwise the
  // effect would never re-run and scroll mode would stay broken until
  // the messageId itself changes.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const messageId = resumeTarget?.messageId;
    if (!messageId || pill?.isComplete) {
      setIsResumeTargetVisible(true);
      return undefined;
    }

    let intersectionObserver = null;
    let mutationObserver = null;

    const attach = (target) => {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            setIsResumeTargetVisible(entry.isIntersecting);
          }
        },
        {
          threshold: 0,
          rootMargin: `-40px 0px -${Math.max(0, overlayHeight)}px 0px`,
        }
      );
      intersectionObserver.observe(target);
    };

    const initial = document.getElementById(`message-${messageId}`);
    if (initial) {
      attach(initial);
    } else {
      // Target not in DOM yet — watch for it. ChatHistory is below body,
      // but observing body is fine for a short-lived wait. We bail the
      // moment the node appears.
      setIsResumeTargetVisible(true);
      mutationObserver = new MutationObserver(() => {
        const found = document.getElementById(`message-${messageId}`);
        if (found) {
          mutationObserver.disconnect();
          mutationObserver = null;
          attach(found);
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      if (intersectionObserver) intersectionObserver.disconnect();
      if (mutationObserver) mutationObserver.disconnect();
    };
  }, [resumeTarget?.messageId, pill?.isComplete, overlayHeight]);

  useEffect(() => {
    if (pill) {
      console.log("[blot:client:pill] render", {
        title: pill.title,
        filled: pill.filled,
        total: pill.total,
        isComplete: pill.isComplete,
        draftProposed,
        hasResumeTarget: !!resumeTarget,
        fields: pill.fields.map((f) => ({ key: f.key, filled: f.filled })),
      });
    } else {
      console.log("[blot:client:pill] hidden (no working_draft)");
    }
  }, [pill?.title, pill?.filled, pill?.isComplete, draftProposed, resumeTarget]);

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

  // VIEW PLAN MODE — a plan exists and can be opened. onViewPlan is only
  // wired up when the conversation has a resolved plan (hasPlan). It triggers
  // when any of:
  //   - working_draft has been cleared post-creation (synthetic trigger
  //     nulls it once the plan persists), OR
  //   - the draft has been proposed (proposed_at stamped — the canonical
  //     emit signal that survives the working_draft-null refetch race and
  //     doesn't depend on the client checklist agreeing with the server's
  //     required-field set), OR
  //   - the client checklist reads fully complete.
  // The pill becomes a glass-panel button with a rotating GLOW_COLORS
  // border animation that fades in on hover. No checklist or cancel here:
  // once the plan exists, the user's next action is to review it.
  if (onViewPlan && (!pill || draftProposed || pill.isComplete)) {
    return (
      <div className="flex justify-end pointer-events-none">
        <div className="relative pointer-events-auto group">
          {/* Rotating rainbow clipped to a thin ring: the glow fills this
              layer, but a content-box mask punches out the center so only the
              ~2px border paints. Without the mask the conic gradient bleeds
              through the translucent pill body. */}
          <div
            className={`absolute -inset-[1.5px] rounded-2xl p-[2px] transition-opacity duration-300 ${
              hasViewedPlan
                ? "opacity-0 group-hover:opacity-100"
                : "animate-plan-pill-blink group-hover:opacity-100"
            }`}
            aria-hidden="true"
            style={{
              WebkitMask:
                "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              WebkitMaskComposite: "xor",
              maskComposite: "exclude",
            }}
          >
            <GlowEffect
              colors={glowColors}
              mode="rotate"
              blur="none"
              duration={5}
              style={{ borderRadius: "1rem" }}
            />
          </div>
          <button
            type="button"
            onClick={handleViewPlan}
            className="relative inline-flex items-center gap-2 px-4 py-2 text-[12px] font-medium text-ink bg-paper/60 backdrop-blur-md border border-ink/10 rounded-2xl shadow-sm hover:bg-paper/75 transition-colors"
            aria-label="View campaign plan"
          >
            <DocumentTextIcon className="w-3.5 h-3.5" />
            <span>View Plan</span>
          </button>
        </div>
      </div>
    );
  }

  if (!pill) return null;
  const { filled, total, fields } = pill;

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
        <div className="flex justify-end pointer-events-none">
          <button
            type="button"
            onClick={handleResume}
            className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 text-[12px] font-medium bg-plum text-cream rounded-2xl shadow-md hover:bg-plum/90 transition-colors"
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
              className="px-3 py-2 text-sm font-medium rounded-lg text-ink hover:bg-coal/5 transition-colors"
            >
              Keep planning
            </button>
            <button
              type="button"
              onClick={handleConfirmCancel}
              className="px-3 py-2 text-sm font-medium rounded-lg bg-coal text-cream hover:bg-coal/90 transition-colors"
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
      <div className="flex justify-end pointer-events-none">
        <div
          ref={pillRef}
          className="pointer-events-auto inline-flex flex-col items-stretch w-fit max-w-[420px] bg-plum text-cream rounded-2xl shadow-md overflow-hidden"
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
            <div className="px-3 pb-2 pt-1 border-t border-cream/15 text-[12px] space-y-1.5">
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
            className="px-3 py-2 text-sm font-medium rounded-lg text-ink hover:bg-coal/5 transition-colors"
          >
            Keep planning
          </button>
          <button
            type="button"
            onClick={handleConfirmCancel}
            className="px-3 py-2 text-sm font-medium rounded-lg bg-coal text-cream hover:bg-coal/90 transition-colors"
          >
            Cancel plan
          </button>
        </div>
      </Modal>
    </>
  );
}
