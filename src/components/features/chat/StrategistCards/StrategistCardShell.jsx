"use client";

import { useState, useCallback } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";

/**
 * Shared shell for strategist intake card wrappers.
 *
 * Two modes:
 *
 * 1. **Standalone (default)** — owns submit. POST → /api/strategist/intake-submit
 *    → onSendMessage(trigger_message). Renders the plum header chrome + saved
 *    UI. Used when the LLM surfaces a single intake card via request_intake_card.
 *
 * 2. **Embedded** — used by StrategistWizardCard when 2+ cards are surfaced
 *    together via request_intake_wizard. Skips its own header (wizard owns
 *    chrome) and DOES NOT POST on select. Instead, bubbles the buildPayload
 *    result up via `onChange(payload)` so the wizard can collect answers
 *    across steps and submit once at the end.
 *
 *   <StrategistCardShell
 *     title={...} subtitle={...} headerImage={...}
 *     conversationId={conversationId}
 *     onSendMessage={onSendMessage}
 *     buildPayload={(val) => ({ card_type, ...fields })}
 *
 *     // Embedded mode (optional):
 *     embedded={true}
 *     onChange={(payload) => collectInWizard(payload)}
 *     initialValue={prevAnswer || null}
 *   >
 *     {(handleSelect, isLocked) => (
 *       <InnerIntakeCard onSelect={handleSelect} disabled={isLocked} ... />
 *     )}
 *   </StrategistCardShell>
 */
export default function StrategistCardShell({
  title,
  subtitle,
  headerImage,
  conversationId,
  onSendMessage,
  disabled,
  buildPayload,
  children,
  // Embedded mode props (see docstring above).
  embedded = false,
  onChange,
  initialValue,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  // Embedded mode: track whether the user has interacted with the inner
  // card this session so we can render a subtle "captured" indicator and
  // tell the wizard's Next button it's safe to advance.
  const [hasEmbeddedAnswer, setHasEmbeddedAnswer] = useState(initialValue != null);

  const handleSelect = useCallback(async (val) => {
    const payload = buildPayload(val) || {};

    if (embedded) {
      // Wizard owns submit — bubble the built payload up. No POST, no
      // optimistic UI here. The wizard's Submit button handles the
      // round-trip when the user finishes all steps.
      setHasEmbeddedAnswer(true);
      setSubmitError(null);
      onChange?.(payload);
      return;
    }

    if (submitting || submitted) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/strategist/intake-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId, ...payload }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "save_failed");
      }
      const data = await res.json();
      setSubmitted(true);
      if (data?.trigger_message) {
        // Pass { source: "intake-submit", card_type } as request-body extras
        // so /api/chat/stream branches into runSyntheticTrigger (deterministic
        // path) instead of runStrategist (conversational LLM). Without this
        // flag, the trigger message goes through the LLM, which reflexively
        // calls extract_budget_intent on the synthetic "Set budget to $X..."
        // string and stalls — surfacing the "I hit a snag" message and
        // looping the budget card back to the user. The synthetic-trigger
        // handler skips the LLM entirely and emits a deterministic preamble.
        const extraBody = {
          source: "intake-submit",
          card_type: payload.card_type || null,
        };
        onSendMessage?.(data.trigger_message, null, extraBody);
      }
    } catch (err) {
      console.error("[StrategistCardShell] submit failed:", err);
      setSubmitError(err.message || "save_failed");
    } finally {
      setSubmitting(false);
    }
  }, [embedded, onChange, submitting, submitted, conversationId, onSendMessage, buildPayload]);

  const isLocked = disabled || submitting || submitted;

  // Embedded mode: render JUST the inner card + lightweight error display.
  // The wizard owns the header (title, subtitle, image) and the
  // saved-state indicator (it shows step progress instead).
  if (embedded) {
    return (
      <div className="flex flex-col gap-3">
        {/* Optional title/subtitle when embedded — the wizard usually shows
            a top-level header, but per-step titles still help orient the
            user to what THIS question is about. */}
        {(title || subtitle) && (
          <div className="flex flex-col gap-0.5">
            {title && (
              <span className="text-[14px] font-semibold text-ink">{title}</span>
            )}
            {subtitle && (
              <span className="text-[12px] leading-snug text-ink/60">{subtitle}</span>
            )}
          </div>
        )}
        <div>{children(handleSelect, isLocked)}</div>
        {submitError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t capture: {submitError}.</p>
          </div>
        )}
        {hasEmbeddedAnswer && !submitError && (
          <div className="flex items-center gap-1.5 text-emerald-700/80">
            <CheckCircleIcon className="w-3.5 h-3.5" />
            <p className="text-[12px]">Captured</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-plum/25 overflow-hidden bg-plum/5 shadow-sm">
      <div className="px-4 py-3 border-b border-plum/15 flex items-center gap-3">
        {headerImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={headerImage} alt="" className="w-10 h-10 rounded-md object-cover bg-paper" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-plum/10 border border-plum/15" />
        )}
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[14px] font-semibold text-ink truncate">{title || "Question"}</span>
          {subtitle && <span className="text-[12px] leading-snug text-ink/60">{subtitle}</span>}
        </div>
      </div>

      <div className="px-4 py-3 flex flex-col gap-3">
        {/*
          Post-submit lock: when the user has clicked Continue and the card
          is in the `submitted` state, freeze the inner intake card. We use
          pointer-events-none + opacity reduction (visual feedback) so even
          custom onClick handlers on <div role="button"> elements (the
          product picker rows, geo radius selectors, etc.) stop responding.
          aria-disabled signals the same to assistive tech. Inputs already
          honor disabled={isLocked}, but row-style clickable divs don't
          inherit that automatically — pointer-events-none catches them.
          We do NOT lock during `submitting` because the spinner inside the
          inner card needs to remain visible; only freeze on terminal state.
        */}
        <div
          className={submitted ? "pointer-events-none opacity-60" : ""}
          aria-disabled={submitted || undefined}
        >
          {children(handleSelect, isLocked)}
        </div>

        {submitError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t save: {submitError}. Try again.</p>
          </div>
        )}
        {submitted && (
          <div className="flex items-center gap-1.5">
            <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
            <p className="text-[12px] text-ink/60">Saved. Continuing the plan…</p>
          </div>
        )}
      </div>
    </div>
  );
}
