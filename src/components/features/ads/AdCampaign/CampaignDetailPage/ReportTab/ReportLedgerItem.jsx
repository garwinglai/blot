"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { MoveIcon, AskBlotButton, ResolvedFooter, DismissMoveModal, CardAge, resolvedAtOf, sendToBlot, withTopic, MoveOrdinal } from "./reportMoveParts";

// A ledger item is a non-executable next-step Blot surfaced — a check to confirm, a question it
// needs answered, or a manual task to do. Unlike the executable action cards, nothing fires on
// Meta: the owner resolves it in chat (Blot records it with record_analysis_outcome and feeds it
// into the next analysis). The card shows only the directive + its state; reasoning rides into chat.

// What the owner's message bubble reads: a short question plus the card title (see withTopic).
// The card sends ledgerItemId, so the route already hands Blot the title, detail and signal data.
// A short opener also gets a short answer.
const SEED = "Okay, I'm ready. What's next?";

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
  const handlePrimary = () => open(withTopic(SEED, item.title), "proceed");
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
      const res = await fetch("/api/analysis-ledger", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, status: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      return data;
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
   * The reanalyze nudge fires for the same reason record_analysis_outcome raises it: a finished
   * task changes the read once Meta's numbers catch up.
   */
  async function handleToggleDone() {
    const next = resolved ? "open" : "completed";
    setTickedLocal(next === "completed"); // optimistic: the row is the source of truth on the refetch
    try {
      const data = await patchStatus(next);
      if (data?.suggests_reanalysis && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:campaign-health-dirty", { detail: { suggests_reanalysis: true } }));
      }
      onStatusChange?.();
    } catch (err) {
      setTickedLocal(null); // the write failed, so the row still rules — put the check back
      setError(err.message);
    }
  }

  return (
    <div className="flex gap-2.5">
      {/* ⚠️ The tick outranks the number: a check-off is a control, an ordinal is a label. */}
      {canTick || !ordinal || state !== "open"
        ? <MoveIcon state={state} label={item.title} busy={loading} onToggle={canTick ? handleToggleDone : null} />
        : <MoveOrdinal n={ordinal} />}
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-semibold leading-snug ${isHistory ? "text-ink/70" : "text-ink"}`}>{item.title}</p>
        {item.detail && state === "open" && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{item.detail}</p>}
        {resolved && item.answer_text && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">You said: {item.answer_text}</p>}
        {resolved && item.monitor_note && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Monitoring: {item.monitor_note}</p>}
        {isCleared && item.resolution_reason && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Cleared: {item.resolution_reason}</p>}
        {error && <p className="text-[11px] text-apricot mt-1">{error}</p>}
        {isHistory ? (
          <ResolvedFooter state={state} at={resolvedAt} onAskBlot={handleChat} />
        ) : (
          <>
            {/* Its own line. The Next / Not now / Ask Blot row is already as wide as a 300px card allows. */}
            {pageAuditId && (
              <button
                type="button"
                onClick={() => openPanel("landing", { auditId: pageAuditId, auditOnly: true })}
                className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-plum transition-colors hover:text-plum/80"
              >
                View page analysis
                <ArrowRightIcon className="w-3 h-3" />
              </button>
            )}
            <div className="mt-2.5 flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrimary}
                className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
              >
                Next
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate transition-colors hover:text-ink"
              >
                Not now
              </button>
              <AskBlotButton onClick={handleChat} className="ml-auto" />
            </div>
            <CardAge createdAt={item.created_at} />
          </>
        )}
      </div>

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
    </div>
  );
}
