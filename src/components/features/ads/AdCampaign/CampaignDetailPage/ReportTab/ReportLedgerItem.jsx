"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { MoveIcon, DismissMoveModal, resolvedAtOf, sendToBlot, withTopic, MoveOrdinal } from "./reportMoveParts";
import MoveCardFrame, { PrimaryButton, QuietButton } from "./MoveCardFrame";
import { patchLedger } from "./ledgerApi";

// A ledger item is a non-executable next-step Blot surfaced — a check to confirm, a question it
// needs answered, or a manual task to do. Unlike the executable action cards, nothing fires on
// Meta: the owner ticks it off or resolves it in chat (Blot records it with record_analysis_outcome
// and feeds it into the next analysis). The card shows only the directive + its state; reasoning
// rides into chat. An OPEN question renders as ReportQuestionItem instead, which answers in place.
// This card still draws a question once it is answered or passed on.


export default function ReportLedgerItem({ item, campaignId, onStatusChange, ordinal = null }) {
  const { openPanel } = useWorkspace();
  /**
   * The page read this card came out of, opened in the Landing panel.
   * ⚠️ Stamped by the analyzer, never by the model. An invented id renders a button that opens
   * nothing. Absent means the card is not about a page.
   */
  const pageAuditId = item.signal_data?.page_audit_id || null;
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(item.status === "dismissed");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);
  /**
   * The tick, held locally until the refetch catches up. `onStatusChange` revalidates the whole
   * health payload, and a check that does not fill in on click gets clicked again.
   * null means no local opinion, use the row.
   */
  const [tickedLocal, setTickedLocal] = useState(null);

  const resolved = tickedLocal ?? (item.status === "answered" || item.status === "completed");
  // Blot's latest read cleared this on its own (the metric recovered, or the owner changed
  // something that resolved it) — history, with a reason, not something the owner still handles.
  const isCleared = item.status === "cleared";
  const isDismissed = dismissed || item.status === "dismissed";
  const isHistory = resolved || isCleared || isDismissed;
  const state = resolved ? "done" : isCleared ? "cleared" : isDismissed ? "dismissed" : "open";
  // When the action was taken — answered/completed, cleared by a read, or dismissed — for the footer.
  const resolvedAt = resolvedAtOf(item);

  /**
   * Whether this card's check is the owner's to click.
   * Not on a question: its value is the answer, and ticking it off loses that fact.
   * Not on a card Blot completed: record_analysis_outcome may have written a durable fact with it,
   * and reopening the card would orphan that fact. Only the owner's own tick is reversible.
   * The route enforces both. This only hides what would be refused.
   */
  const ownerTicked = tickedLocal === true || item.signal_data?.completed_by === "owner";
  const canTick = item.kind !== "question" && !isCleared && !isDismissed && (!resolved || ownerTicked);

  // Open the pinned chat seeded for THIS item so Blot works the exact ledger row (it resolves
  // item.id and records the outcome there), with ledgerItemId so the tool knows which row to update.
  const open = (text, intent) => sendToBlot({ text, campaignId, ledgerItemId: item.id, intent });
  const handleChat = () => {
    setConfirmOpen(false);
    open(withTopic(
      resolved
        ? "How's this tracking?"
        : isCleared
          ? "Why did this clear?"
          : "What's this about?",
      item.title,
    ), "explain");
  };

  async function patchStatus(next) {
    setLoading(true);
    setError(null);
    try {
      return await patchLedger({ itemId: item.id, status: next });
    } finally {
      setLoading(false);
    }
  }

  async function handleDismiss() {
    try {
      await patchStatus("dismissed");
      setConfirmOpen(false);
      setDismissed(true);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    }
  }

  /**
   * Tick it off, or untick it. No confirm, because the same click puts it back.
   * patchLedger raises the reanalyze nudge for the same reason record_analysis_outcome does: a
   * finished task changes the read once Meta's numbers catch up.
   */
  async function handleToggleDone() {
    const next = resolved ? "open" : "completed";
    setTickedLocal(next === "completed"); // optimistic: the row is the source of truth on the refetch
    try {
      await patchStatus(next);
      onStatusChange?.();
    } catch (err) {
      setTickedLocal(null); // the write failed, so the row still rules — put the check back
      setError(err.message);
    }
  }

  return (
    <>
      <MoveCardFrame
        // ⚠️ The tick outranks the number: a check-off is a control, an ordinal is a label. Open,
        // the number shows its rank and "Mark done" is the control. Done, the tick takes the
        // number's place and stays clickable so the owner can undo their own tick.
        mark={state !== "open" || !ordinal
          ? <MoveIcon state={state} label={item.title} busy={loading} onToggle={canTick ? handleToggleDone : null} />
          : <MoveOrdinal n={ordinal} />}
        title={item.title}
        muted={isHistory}
        at={isHistory ? null : item.created_at}
        error={error}
        resolved={isHistory ? { state, at: resolvedAt } : null}
        onAskBlot={handleChat}
        actions={
          <>
            {/* ⚠️ MARK DONE, NOT "NEXT". A fix off Meta (the page, the pixel, the offer) only the
                owner can make, so the main button records that they made it. Ask Blot still
                opens the chat for help with how. */}
            <PrimaryButton onClick={handleToggleDone} disabled={loading}>Mark done</PrimaryButton>
            <QuietButton onClick={() => setConfirmOpen(true)}>Not now</QuietButton>
          </>
        }
      >
        {item.detail && state === "open" && <p>{item.detail}</p>}
        {resolved && item.answer_text && <p>You said: {item.answer_text}</p>}
        {resolved && item.monitor_note && <p>Monitoring: {item.monitor_note}</p>}
        {isCleared && item.resolution_reason && <p>Cleared: {item.resolution_reason}</p>}
        {pageAuditId && !isHistory && (
          <button
            type="button"
            onClick={() => openPanel("landing", { auditId: pageAuditId, auditOnly: true })}
            className="inline-flex items-center gap-1 self-start font-medium text-plum transition-colors hover:text-plum/80"
          >
            View page analysis
            <ArrowRightIcon className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </MoveCardFrame>

      <DismissMoveModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        heading="Dismiss this?"
        title={item.title}
        note="Blot will stop showing this and remember you passed on it. It won't ask again unless something changes. Want Blot to explain why it matters first?"
        onAskBlot={handleChat}
        onConfirm={handleDismiss}
        loading={loading}
        error={error}
      />
    </>
  );
}
