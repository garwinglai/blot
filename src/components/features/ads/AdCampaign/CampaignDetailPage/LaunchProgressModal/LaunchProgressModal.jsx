"use client";

import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon, CheckCircleIcon, ClockIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import ChecklistRow from "./ChecklistRow";
import { LAUNCH_STEPS, buildAdsManagerUrl } from "./launchSteps";

// Launch progress modal. Each checklist row reflects a real server-streamed
// stage (see /api/plans/[id]/push SSE events) — no fake timer. `stages` is a
// map of stage key → { state, note }; an absent key renders as pending.
//
// phase: "running" | "confirm" | "blocked" | "success" | "error"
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
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton closeOnBackdrop={false} closeOnEscape={false}>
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
          <p className="text-[13px] text-slate mt-1">
            Everything is created paused. Nothing spends until you turn it on.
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

// Created on Meta, all paused. The user verifies in Ads Manager, then takes it
// live now or later. Once live, the view switches to the confirmation state.
function SuccessView({ result, adAccountId, goLiveStatus, goLiveError, onGoLive, onClose }) {
  const url = buildAdsManagerUrl(adAccountId, result?.metaCampaignId);
  const held = (result?.creativeWarnings || []).length > 0;
  const busy = goLiveStatus === "busy";

  if (goLiveStatus === "done") {
    return (
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <CheckCircleIcon className="w-6 h-6 text-sage shrink-0" />
          <div>
            <h3 className="text-[15px] font-semibold text-ink">You're live</h3>
            <p className="text-[13px] text-slate mt-1">
              Your campaign is running in Meta now. You can manage it any time in Ads Manager.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a href={url} target="_blank" rel="noopener noreferrer" className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-ink/15 text-ink text-[13px] font-medium hover:bg-coal/[0.03] transition-colors">
            Open in Meta Ads Manager
            <ArrowTopRightOnSquareIcon className="w-4 h-4" />
          </a>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors">
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <CheckCircleIcon className="w-6 h-6 text-sage shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-[15px] font-semibold text-ink">
              {held ? "Campaign created, paused" : "Campaign pushed to Meta"}
            </h3>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 text-[12px] font-medium text-plum hover:underline"
            >
              View in Meta
              <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-[13px] text-slate mt-1">
            {held
              ? "Your campaign and ad sets are in your Meta account, paused. The ads finish once your Meta app is approved, then you can take it live."
              : "It's paused in your Meta account. Nothing spends yet."}
          </p>
        </div>
      </div>

      <SummaryLine result={result} />

      {!held && <NextSteps />}

      {goLiveStatus === "error" && goLiveError && (
        <p className="text-[12px] text-red-500">{goLiveError}</p>
      )}

      {held ? (
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors">
            Done
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoLive}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors disabled:bg-slate/30 disabled:cursor-not-allowed"
          >
            {busy && <span className="w-3.5 h-3.5 rounded-full border-2 border-cream border-t-transparent animate-spin" />}
            {busy ? "Going live…" : "Go live now"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors disabled:opacity-50"
          >
            Go live later
          </button>
        </div>
      )}
    </div>
  );
}

// What happens after a push. Sets expectations up front: it's paused, Meta
// reviews the ads when you go live, spending only starts after approval (not the
// moment you click), and Blot notifies the user the instant review clears.
function NextSteps() {
  const steps = [
    "Meta is reviewing your ads now. Up to 24 hours.",
    "It stays paused until you go live, here or in Meta.",
    "Spending starts only once approved and live.",
    "We'll notify you when it's approved.",
  ];
  return (
    <div className="rounded-lg border border-ink/10 bg-coal/[0.02] px-3.5 py-3">
      <div className="flex items-center gap-1.5 mb-2">
        <ClockIcon className="w-4 h-4 text-slate shrink-0" />
        <p className="text-[12px] font-medium text-ink">What happens next</p>
      </div>
      <ul className="space-y-1.5">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2 text-[12px] text-slate leading-snug">
            <span className="w-1 h-1 rounded-full bg-slate/50 shrink-0 mt-[7px]" />
            <span>{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SummaryLine({ result }) {
  const c = result?.campaignsCreated || 0;
  const a = result?.adSetsCreated || 0;
  const ad = result?.adsCreated || 0;
  const parts = [];
  if (c) parts.push(`${c} campaign${c === 1 ? "" : "s"}`);
  if (a) parts.push(`${a} ad set${a === 1 ? "" : "s"}`);
  if (ad) parts.push(`${ad} ad${ad === 1 ? "" : "s"}`);
  if (!parts.length) return null;
  return (
    <div className="rounded-lg border border-ink/10 bg-coal/[0.02] px-3 py-2 text-[12px] text-slate">
      {parts.join(" · ")} created
    </div>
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
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{warning?.title || "Review before launching"}</h3>
          {warning?.reason && <p className="text-[13px] text-slate mt-1">{warning.reason}</p>}
          {fix && (
            <p className="text-[12px] text-slate/80 mt-2">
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
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors disabled:bg-slate/30"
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

function PixelWarningDetail() {
  return (
    <div className="mt-3 rounded-lg border border-ink/10 bg-coal/[0.02] p-3 space-y-2.5">
      <p className="text-[12px] text-slate leading-snug">
        This can happen for a few reasons: the pixel was just created, it's on a
        different domain than your landing page, or it isn't installed yet. If you
        know it's live, launch now and Meta will start recording conversions as
        traffic arrives.
      </p>
      <div className="space-y-1.5">
        <p className="text-[12px] font-medium text-ink">Not sure it's working? Check it:</p>
        <PixelLink href={PIXEL_HELPER_URL} label="Meta Pixel Helper">
          a free browser extension that shows whether your pixel fires when you visit your site.
        </PixelLink>
        <PixelLink href={EVENTS_MANAGER_URL} label="Events Manager">
          open your pixel, send a test event, and watch live activity.
        </PixelLink>
      </div>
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
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{blocker?.title || "One thing to finish first"}</h3>
          <p className="text-[13px] text-slate mt-1">
            Nothing was created on Meta. {blocker?.reason || "Clear the check below, then launch again."}
          </p>
          {fix && (
            <p className="text-[12px] text-slate/80 mt-2">
              <span className="font-medium text-ink">Next step: </span>{fix}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onReviewGates}
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors"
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
        <ExclamationTriangleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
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
          className="flex-1 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors disabled:bg-slate/30"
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
