"use client";

import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";
import ChecklistRow from "./ChecklistRow";
import { LAUNCH_STEPS, buildAdsManagerUrl } from "./launchSteps";

// Launch progress modal. Each checklist row reflects a real server-streamed
// stage (see /api/plans/[id]/push SSE events) — no fake timer. `stages` is a
// map of stage key → { state, note }; an absent key renders as pending.
//
// phase: "running" | "confirm" | "success" | "error"
export default function LaunchProgressModal({
  isOpen, phase, stages = {}, result, adAccountId, warning, errorMessage,
  onConfirm, onClose, onRetry, busy,
}) {
  if (phase === "confirm") {
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton>
        <ConfirmBody warning={warning} onConfirm={onConfirm} onClose={onClose} busy={busy} />
      </Modal>
    );
  }

  if (phase === "error") {
    return (
      <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md" showCloseButton>
        <ErrorBody message={errorMessage} onRetry={onRetry} onClose={onClose} busy={busy} />
      </Modal>
    );
  }

  const isSuccess = phase === "success";
  const steps = LAUNCH_STEPS.map((s) => {
    const st = stages[s.key];
    return { ...s, state: st?.state || "pending", note: st?.note || null };
  });

  return (
    <Modal isOpen={isOpen} onClose={isSuccess ? onClose : () => {}} maxWidth="max-w-md" showCloseButton={isSuccess}>
      <div className="space-y-5">
        <Header isSuccess={isSuccess} result={result} />
        <div className="space-y-4">
          {steps.map((s) => (
            <ChecklistRow key={s.key} label={s.label} detail={s.detail} note={s.note} state={s.state} />
          ))}
        </div>
        {isSuccess && (
          <SuccessFooter result={result} adAccountId={adAccountId} onClose={onClose} />
        )}
      </div>
    </Modal>
  );
}

function Header({ isSuccess, result }) {
  if (!isSuccess) {
    return (
      <div>
        <h3 className="text-[15px] font-semibold text-ink">Launching to Meta</h3>
        <p className="text-[13px] text-slate mt-1">
          Everything is created paused. Nothing spends until you turn it on in Meta.
        </p>
      </div>
    );
  }
  const held = (result?.creativeWarnings || []).length > 0;
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-ink">
        {held ? "Campaign created in Meta" : "Launched to Meta"}
      </h3>
      <p className="text-[13px] text-slate mt-1">
        {held
          ? "Your campaign and ad sets are live in Ads Manager (paused). Creatives finish once your Meta app is approved."
          : "Your campaign is in Ads Manager, paused and ready for you to turn on."}
      </p>
    </div>
  );
}

function SuccessFooter({ result, adAccountId, onClose }) {
  const url = buildAdsManagerUrl(adAccountId, result?.metaCampaignId);
  return (
    <div className="flex items-center gap-2 pt-1">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors"
      >
        Open in Meta Ads Manager
        <ArrowTopRightOnSquareIcon className="w-4 h-4" />
      </a>
      <button
        type="button"
        onClick={onClose}
        className="px-4 py-2 rounded-lg text-[13px] font-medium text-slate hover:bg-slate/5 transition-colors"
      >
        Done
      </button>
    </div>
  );
}

function ConfirmBody({ warning, onConfirm, onClose, busy }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ExclamationTriangleIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{warning?.title || "Review before launching"}</h3>
          {warning?.reason && <p className="text-[13px] text-slate mt-1">{warning.reason}</p>}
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
