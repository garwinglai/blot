"use client";

import { ChatBubbleLeftIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolidIcon, XCircleIcon as XCircleSolidIcon } from "@heroicons/react/24/solid";
import { Modal } from "@/components/ui/Modal";

// Shared chrome for the report's move cards (executable actions AND ledger items). Both read
// like a to-do list — a gray empty check while open, a filled green check once done, a red ✕
// once passed on — and both open the pinned chat the same way. Kept here so the two cards stay
// in lockstep instead of drifting. Each card maps its own status to one of these three states.

// state: "open" | "done" | "dismissed"
const ICONS = { open: CheckCircleIcon, done: CheckCircleSolidIcon, dismissed: XCircleSolidIcon };
const ICON_COLORS = { open: "text-slate/35", done: "text-emerald-600", dismissed: "text-red-500" };
const RESOLVED_LABEL = { done: { text: "Done", color: "text-emerald-600" }, dismissed: { text: "Dismissed", color: "text-red-500" } };

/** The leading status check, sized + spaced for a card row. */
export function MoveIcon({ state }) {
  const Icon = ICONS[state] || CheckCircleIcon;
  return <Icon className={`w-4 h-4 shrink-0 mt-px ${ICON_COLORS[state] || ICON_COLORS.open}`} aria-hidden="true" />;
}

/** The "Ask Blot" affordance — same look everywhere it appears. */
export function AskBlotButton({ onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate transition-colors hover:text-ink ${className}`}
    >
      <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
      Ask Blot
    </button>
  );
}

/** Footer for a resolved card (done or dismissed): the status word + an Ask Blot follow-up. */
export function ResolvedFooter({ state, onAskBlot }) {
  const label = RESOLVED_LABEL[state] || RESOLVED_LABEL.done;
  return (
    <div className="mt-2.5 flex items-center justify-between gap-2">
      <span className={`text-[12px] font-medium ${label.color}`}>{label.text}</span>
      <AskBlotButton onClick={onAskBlot} />
    </div>
  );
}

/** Open the campaign-pinned chat seeded for this card (shared blot:auto-send handoff). */
export function sendToBlot(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("blot:auto-send", { detail }));
}

/**
 * Double-confirm modal for passing on a move. Dismissing is a hard rejection — Blot stops
 * surfacing it and remembers — so every "Not now" routes through this rather than a one-tap
 * dismiss. Shared by the executable action cards and the ledger cards so the confirm reads the
 * same everywhere; `heading`/`note` adapt the copy to the card type.
 */
export function DismissMoveModal({ isOpen, onClose, heading = "Dismiss this?", title, note, onAskBlot, onConfirm, loading = false, error = null, confirmLabel = "Dismiss" }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-sm">
      <p className="text-[15px] font-semibold text-ink">{heading}</p>
      {title && <p className="mt-1.5 text-[13px] text-ink/60 leading-relaxed">{title}</p>}
      {note && <p className="mt-3 text-[12px] text-ink/55 leading-relaxed">{note}</p>}
      {error && <p className="mt-2 text-[11px] text-apricot">{error}</p>}
      <div className="mt-5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onAskBlot}
          className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[12px] font-medium text-slate transition-colors hover:text-ink"
        >
          <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
          Ask Blot
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className="rounded-md bg-red-500 px-3 py-1.5 text-[12px] font-medium text-paper transition-colors hover:bg-red-600 disabled:opacity-50"
        >
          {loading ? `${confirmLabel}…` : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
