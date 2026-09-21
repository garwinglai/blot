"use client";

import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import ChecklistRow from "./ChecklistRow";
import SuccessView from "./SuccessView";
import { LAUNCH_STEPS, buildAdsManagerUrl } from "./launchSteps";

// Launch progress modal. Each checklist row reflects a real server-streamed
// stage (see /api/plans/[id]/push SSE events) — no fake timer. `stages` is a
// map of stage key → { state, note }; an absent key renders as pending.
//
// phase: "running" | "confirm" | "blocked" | "success" | "error"
//
// ⚠️ NO CANCEL PHASE. See CampaignDetailContent — a launch in flight cannot be
// stopped safely from the client, and trying stranded the plan in `pushing`.
export default function LaunchProgressModal({
  isOpen, phase, stages = {}, result, adAccountId, warning, blocker, errorMessage,
  onConfirm, onClose, onRetry, onReviewGates, onGoLive,
  goLiveStatus = "idle", goLiveError = null, busy,
}) {
  // This modal is consequential (a launch is in flight or pending confirm), so
  // it never closes on a stray backdrop click or Escape — only the explicit
  // X / Cancel controls dismiss it.
  if (phase === "confirm") {
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton closeOnBackdrop={false} closeOnEscape={false}>
        <ConfirmBody warning={warning} onConfirm={onConfirm} onClose={onClose} busy={busy} />
      </Modal>
    );
  }

  // A hard blocker the fast gates caught server-side (e.g. a check the user
  // hadn't cleared raced past the Review step). Nothing was created on Meta.
  // Send the user back to the gates — that's where the one-click fix lives.
  if (phase === "blocked") {
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton closeOnBackdrop={false} closeOnEscape={false}>
        <BlockedBody blocker={blocker} onReviewGates={onReviewGates} onClose={onClose} />
      </Modal>
    );
  }

  if (phase === "error") {
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton closeOnBackdrop={false} closeOnEscape={false}>
        <ErrorBody message={errorMessage} onRetry={onRetry} onClose={onClose} busy={busy} />
      </Modal>
    );
  }

  // Success: the launch landed (everything paused on Meta). Its own view — the
  // verify link + the go-live choice — rather than re-showing the checklist.
  if (phase === "success") {
    // Wider than every other phase: the success view runs two columns when an ad
    // needs the AI box, and collapses to one when none does.
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl" showCloseButton closeOnBackdrop={false} closeOnEscape={false}>
        <SuccessView
          result={result}
          adAccountId={adAccountId}
          goLiveStatus={goLiveStatus}
          goLiveError={goLiveError}
          onGoLive={onGoLive}
          onClose={onClose}
        />
      </Modal>
    );
  }

  // Running: the live per-stage checklist. Not dismissable at all — a launch is
  // in flight.
  const steps = LAUNCH_STEPS.map((s) => {
    const st = stages[s.key];
    return { ...s, state: st?.state || "pending", note: st?.note || null };
  });

  return (
    <Modal isOpen={isOpen} onClose={() => {}} maxWidth="max-w-md" showCloseButton={false} closeOnBackdrop={false} closeOnEscape={false}>
      <div className="space-y-5">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Launching to Meta</h3>
          <p className="mt-1 text-[13px] text-slate">
            Everything is created paused. Nothing spends until you turn it on, so you can delete it
            afterwards if you change your mind.
          </p>
        </div>
        <div className="space-y-4">
          {steps.map((s) => (
            <ChecklistRow key={s.key} label={s.label} detail={s.detail} note={s.note} state={s.state} />
          ))}
        </div>
      </div>
    </Modal>
  );
}

function ConfirmBody({ warning, onConfirm, onClose, busy }) {
  // Pixel warnings get a dedicated explainer (what "no activity" really means +
  // how to check) instead of the generic one-line fix hint. Everything else
  // shows its first remediation step as a single next action.
  const isPixel = typeof warning?.type === "string" && warning.type.startsWith("pixel");
  const fix = !isPixel ? warning?.steps?.[0] : null;
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-deep shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{warning?.title || "Review before launching"}</h3>
          {warning?.reason && <p className="text-[13px] text-slate mt-1">{warning.reason}</p>}
          {fix && (
            <p className="text-[12px] text-slate mt-2">
              <span className="font-medium text-ink">To fix it first: </span>{fix}
            </p>
          )}
          {isPixel && <PixelWarningDetail />}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-on-plum text-[13px] font-medium hover:bg-plum/90 transition-colors disabled:bg-slate/30"
        >
          {busy ? "Working…" : "Launch anyway"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Real Meta tools for confirming a pixel is live. The Pixel Helper is the
// browser extension Meta ships for exactly this; Events Manager shows live
// activity and runs test events.
const PIXEL_HELPER_URL = "https://developers.facebook.com/docs/meta-pixel/support/pixel-helper/";
const EVENTS_MANAGER_URL = "https://business.facebook.com/events_manager2/";

// Two ways to check, and nothing else. Each warning's own `reason` says why the
// pixel may be quiet. This box only answers "how would I check?".
function PixelWarningDetail() {
  return (
    <div className="mt-3 rounded-lg border border-ink/10 bg-coal/[0.02] p-3 space-y-1.5">
      <p className="text-[12px] font-medium text-ink">Not sure? Two ways to check:</p>
      <PixelLink href={PIXEL_HELPER_URL} label="Meta Pixel Helper">
        a free add-on that shows what your pixel sends when you visit your site.
      </PixelLink>
      <PixelLink href={EVENTS_MANAGER_URL} label="Events Manager">
        send a test event and watch it show up.
      </PixelLink>
    </div>
  );
}

function PixelLink({ href, label, children }) {
  return (
    <p className="text-[12px] text-slate leading-snug">
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="font-medium text-plum hover:underline inline-flex items-center gap-1"
      >
        {label}
        <ArrowTopRightOnSquareIcon className="w-3 h-3" />
      </a>
      {": "}
      {children}
    </p>
  );
}

function BlockedBody({ blocker, onReviewGates, onClose }) {
  const fix = blocker?.steps?.[0] || null;
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-deep shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{blocker?.title || "One thing to finish first"}</h3>
          <p className="text-[13px] text-slate mt-1">
            Nothing was created on Meta. {blocker?.reason || "Clear the check below, then launch again."}
          </p>
          {fix && (
            <p className="text-[12px] text-slate mt-2">
              <span className="font-medium text-ink">Next step: </span>{fix}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onReviewGates}
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-on-plum text-[13px] font-medium hover:bg-plum/90 transition-colors"
        >
          Review what's needed
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}

function ErrorBody({ message, onRetry, onClose, busy }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ExclamationTriangleIcon className="w-5 h-5 text-apricot-deep shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Launch failed</h3>
          <p className="text-[13px] text-slate mt-1">
            Nothing was created in Meta. {message || "Something went wrong reaching Meta."}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          disabled={busy}
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-on-plum text-[13px] font-medium hover:bg-plum/90 transition-colors disabled:bg-slate/30"
        >
          {busy ? "Working…" : "Try again"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}
