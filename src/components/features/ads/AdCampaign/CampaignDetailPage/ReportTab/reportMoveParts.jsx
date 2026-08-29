"use client";

import Image from "next/image";
import { ChatBubbleLeftIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolidIcon, XCircleIcon as XCircleSolidIcon } from "@heroicons/react/24/solid";
import { Modal } from "@/components/ui/Modal";
import { relativeTime } from "@/lib/utils/dateFormat";

// Shared chrome for the report's move cards (executable actions AND ledger items). Both read
// like a to-do list — a gray empty check while open, a filled green check once the owner does it,
// a neutral check once Blot's read clears it on its own, a red ✕ once passed on — and both open
// the pinned chat the same way. Kept here so the two cards stay in lockstep instead of drifting.

// state: "open" | "done" | "cleared" | "dismissed"
const ICONS = { open: CheckCircleIcon, done: CheckCircleSolidIcon, cleared: CheckCircleSolidIcon, dismissed: XCircleSolidIcon };
const ICON_COLORS = { open: "text-slate/35", done: "text-sage-deep", cleared: "text-slate", dismissed: "text-apricot-deep" };
const RESOLVED_LABEL = {
  done: { text: "Done by you", color: "text-sage-deep" },
  cleared: { text: "Cleared by", color: "text-slate", brand: true },
  dismissed: { text: "Dismissed", color: "text-apricot-deep" },
};

/** Blot's logo mark, inline with text and sized to it. Ships both marks; the `.dark` class swaps
 *  which one shows (light mark on light, white mark on dark) — reads in both themes. */
export function BlotMark() {
  return (
    <>
      <Image src="/logo/primary.svg" alt="Blot" width={12} height={12} unoptimized className="inline-block h-3 w-3 align-[-0.125em] dark:hidden" />
      <Image src="/logo/primary_white.svg" alt="Blot" width={12} height={12} unoptimized className="hidden h-3 w-3 align-[-0.125em] dark:inline-block" />
    </>
  );
}

/** When a resolved card's action was taken — executed on Meta, answered/completed, cleared by a
 *  read, or dismissed. Works on both a move and a ledger row; null while still open. */
export function resolvedAtOf(row) {
  return row.executed_at || row.resolved_at || row.signal_data?.dismissed_at || null;
}

/** The leading status check, sized + spaced for a card row. */
export function MoveIcon({ state, onToggle = null, label = "", busy = false }) {
  const Icon = ICONS[state] || CheckCircleIcon;
  const className = `w-4 h-4 shrink-0 ${ICON_COLORS[state] || ICON_COLORS.open}`;
  if (!onToggle) return <Icon className={`${className} mt-px`} aria-hidden="true" />;

  /**
   * ⚠️ IT LOOKS LIKE A CHECKBOX, SO IT HAS TO BE ONE. The whole moves column reads as a checklist
   * and every card leads with a check — but ticking one used to be possible only by opening a chat
   * and telling Blot you had done it. For a task the owner finished in thirty seconds two days ago,
   * that is a conversation to close a to-do.
   *
   * A real button, not a div with a click: it has to be reachable by keyboard and announce its
   * state, because for some people this is the only way to complete anything on this board.
   */
  const done = state === "done";
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy}
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${label}" as not done` : `Mark "${label}" done`}
      title={done ? "Not done after all" : "Mark done"}
      className="group -m-1 p-1 shrink-0 self-start rounded disabled:cursor-wait"
    >
      <Icon className={`${className} transition-colors ${done ? "group-hover:text-slate" : "group-hover:text-sage-deep"}`} />
    </button>
  );
}

/** How long a still-open card has been on the board — so persistence reads as continuity, not
 *  staleness. Sits under the card's buttons, right-aligned. */
export function CardAge({ createdAt }) {
  if (!createdAt) return null;
  return <p className="mt-2 text-right text-[11px] text-slate">Flagged {relativeTime(createdAt)}</p>;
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

/** Footer for a resolved card (done / cleared / dismissed): the status word, WHEN the action was
 *  taken, and an Ask Blot follow-up. */
export function ResolvedFooter({ state, at, onAskBlot }) {
  const label = RESOLVED_LABEL[state] || RESOLVED_LABEL.done;
  return (
    <div className="mt-2.5 flex items-center justify-between gap-2">
      <span className={`text-[11px] font-medium ${label.color}`}>
        {label.text}
        {label.brand && <> <BlotMark /></>}
        {at && <span className="font-normal text-slate"> · {relativeTime(at)}</span>}
      </span>
      <AskBlotButton onClick={onAskBlot} />
    </div>
  );
}

/**
 * Tag a card's opener with the card's TITLE, so the owner's own message says which one they
 * clicked.
 *
 * The message is otherwise the same four words on every card ("What's this about?"), and clicking
 * three in a row produced three identical bubbles with nothing in the scrollback to tell them
 * apart. The title is the topic and belongs in their message. The detail paragraph under it is the
 * briefing, and does not — that reaches Blot through the card's id either way.
 */
export function withTopic(question, title) {
  return title ? `${question} "${title}"` : question;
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
          className="rounded-md bg-apricot px-3 py-1.5 text-[12px] font-medium text-paper transition-colors hover:bg-apricot disabled:opacity-50"
        >
          {loading ? `${confirmLabel}…` : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
