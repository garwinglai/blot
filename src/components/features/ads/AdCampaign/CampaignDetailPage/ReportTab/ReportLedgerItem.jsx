"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { MoveIcon, AskBlotButton, ResolvedFooter, DismissMoveModal, CardAge, resolvedAtOf, sendToBlot, withTopic } from "./reportMoveParts";

// A ledger item is a non-executable next-step Blot surfaced — a check to confirm, a question it
// needs answered, or a manual task to do. Unlike the executable action cards, nothing fires on
// Meta: the owner resolves it in chat (Blot records it with record_analysis_outcome and feeds it
// into the next analysis). The card shows only the directive + its state; reasoning rides into chat.

// What the OWNER's message bubble reads: a question a person would actually ask, plus the title of
// the card they clicked (see withTopic) and nothing else.
//
// It used to paste the card's whole body in ("Tell me about this: {title}. {the entire detail
// paragraph}"), which put a briefing document in the owner's own mouth. That was never needed:
// the card sends ledgerItemId alongside, the route looks the row up, and the title, detail and
// signal data reach Blot as a FOCUSED CHECK block either way. The long message was a duplicate of
// context Blot already had, shown only to the one person who did not need it.
//
// Terse also matters for the reply. A short opener elicits a short answer; anything like "walk me
// through it" literally asks for a walkthrough, which is the over-explaining we don't want.
const SEED = "Okay, I'm ready. What's next?";

export default function ReportLedgerItem({ item, campaignId, onStatusChange }) {
  const { openPanel } = useWorkspace();
  /**
   * The read this card came out of.
   *
   * ⚠️ A PAGE FIX IS THE ONE MOVE THE CARD CANNOT DESCRIBE. "Put the price above the fold" is a
   * sentence; what the owner needs is their own page on screen with the spot marked, which is the
   * Landing panel and already exists. Stamped by the analyzer (never by the model — an invented id
   * renders a button that opens nothing), so its absence just means this card is not about a page.
   */
  const pageAuditId = item.signal_data?.page_audit_id || null;
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(item.status === "dismissed");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);
  /**
   * The tick, held locally until the refetch catches up.
   *
   * ⚠️ A CHECKBOX THAT WAITS FOR A ROUND-TRIP READS AS BROKEN. `onStatusChange` revalidates the
   * whole health payload, which is several hundred milliseconds — and a check that does not fill in
   * when you click it gets clicked again. Same reason the dismiss above keeps its own flag. null
   * means "no local opinion, use the row".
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
   *
   * ⚠️ NOT ON A QUESTION. Its value IS the answer, so a question ticked off without one silently
   * loses the fact the card exists to capture. Answered in chat, or passed on — never ticked.
   *
   * ⚠️ AND NOT ON A CARD BLOT COMPLETED. record_analysis_outcome may have written a durable fact
   * and a monitor note alongside the completion; reopening the card would leave that fact orphaned,
   * still true and no longer explained by anything. The owner's own tick stays reversible, which is
   * what a checkbox promises. The route enforces both — this just doesn't offer what would be
   * refused.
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
   * Tick it off, or untick it.
   *
   * ⚠️ NO CONFIRM ON THE WAY IN, BECAUSE IT IS REVERSIBLE. A modal on a checkbox is the tax that
   * makes people stop using the checkbox, and the honest reason to show one — "you cannot undo
   * this" — is not true here: the same click puts it back (the route allows it only for a tick the
   * owner made themselves, never for one Blot recorded from a real answer).
   *
   * The reanalyze nudge fires for the same reason record_analysis_outcome raises it: a finished
   * task changes the read once Meta's numbers catch up, and it should not matter which way the
   * owner said so.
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
      <MoveIcon state={state} label={item.title} busy={loading} onToggle={canTick ? handleToggleDone : null} />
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
            {/* Its own line, not a fourth control in the row below. Next / Not now / Ask Blot is
                already the widest a 300px card gets, and this is a place to look rather than a
                decision about the card. */}
            {pageAuditId && (
              <button
                type="button"
                onClick={() => openPanel("landing", { auditId: pageAuditId })}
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
