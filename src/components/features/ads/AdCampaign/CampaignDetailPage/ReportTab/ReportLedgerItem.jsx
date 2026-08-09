"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { MoveIcon, AskBlotButton, ResolvedFooter, DismissMoveModal, CardAge, resolvedAtOf, sendToBlot } from "./reportMoveParts";
import LandingPagePreview from "@/components/features/ads/LandingPagePreview";

// A ledger item is a non-executable next-step Blot surfaced — a check to confirm, a question it
// needs answered, or a manual task to do. Unlike the executable action cards, nothing fires on
// Meta: the owner resolves it in chat (Blot records it with record_analysis_outcome and feeds it
// into the next analysis). The card shows only the directive + its state; reasoning rides into chat.

// The primary button reads "Next" on every card. Clicking it means "help me with this", NOT
// "here's my answer". Keep the seed SHORT and neutral — a terse opener elicits a terse reply
// (matching prompt style to output). Anything like "walk me through it" literally asks Blot for a
// walkthrough, which is the over-explaining we don't want. The card's kind rides in the analyst's
// campaign context, so Blot already knows whether to ask for a number, a change, or a confirmation.
const SEED = (t) => `Help me with this: ${t}`;

export default function ReportLedgerItem({ item, campaignId, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(item.status === "dismissed");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pageOpen, setPageOpen] = useState(false);
  const [error, setError] = useState(null);

  // A landing-page fix is the one ledger kind the owner can't act on from the words alone — they
  // have to find the spot on their own page. Blot recorded which page and which part when it read
  // it, so offer to show them rather than making them hunt.
  const hasPage = !!item.signal_data?.page_url;

  const resolved = item.status === "answered" || item.status === "completed";
  // Blot's latest read cleared this on its own (the metric recovered, or the owner changed
  // something that resolved it) — history, with a reason, not something the owner still handles.
  const isCleared = item.status === "cleared";
  const isDismissed = dismissed || item.status === "dismissed";
  const isHistory = resolved || isCleared || isDismissed;
  const state = resolved ? "done" : isCleared ? "cleared" : isDismissed ? "dismissed" : "open";
  // When the action was taken — answered/completed, cleared by a read, or dismissed — for the footer.
  const resolvedAt = resolvedAtOf(item);

  // Open the pinned chat seeded for THIS item so Blot works the exact ledger row (it resolves
  // item.id and records the outcome there), with ledgerItemId so the tool knows which row to update.
  const open = (text) => sendToBlot({ text, campaignId, ledgerItemId: item.id });
  const handlePrimary = () => open(SEED(item.title));
  const handleChat = () => {
    setConfirmOpen(false);
    open(resolved
      ? `Following up on this — it's done: ${item.title}. How is it tracking?`
      : isCleared
        ? `This cleared from my report: ${item.title}. What changed?`
        : `Tell me about this: ${item.title}.${item.detail ? ` ${item.detail}` : ""}`);
  };

  async function handleDismiss() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analysis-ledger", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, status: "dismissed" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setConfirmOpen(false);
      setDismissed(true);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex gap-2.5">
      <MoveIcon state={state} />
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-semibold leading-snug ${isHistory ? "text-ink/70" : "text-ink"}`}>{item.title}</p>
        {item.detail && state === "open" && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{item.detail}</p>}
        {resolved && item.answer_text && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">You said: {item.answer_text}</p>}
        {resolved && item.monitor_note && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Monitoring: {item.monitor_note}</p>}
        {isCleared && item.resolution_reason && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Cleared: {item.resolution_reason}</p>}
        {/* Its own quiet line rather than a fourth button: it belongs to every state of a page
            fix (including after it's done, to confirm the change landed) and the button row
            below only exists while the card is open. */}
        {hasPage && (
          <button
            type="button"
            onClick={() => setPageOpen(true)}
            className="mt-1.5 text-[12px] font-medium text-plum transition-colors hover:text-plum/80"
          >
            See the page
          </button>
        )}
        {error && <p className="text-[11px] text-apricot mt-1">{error}</p>}
        {isHistory ? (
          <ResolvedFooter state={state} at={resolvedAt} onAskBlot={handleChat} />
        ) : (
          <>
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

      {hasPage && (
        <LandingPagePreview
          isOpen={pageOpen}
          onClose={() => setPageOpen(false)}
          source={{
            request: { itemId: item.id },
            title: item.title,
            detail: item.detail,
            url: item.signal_data.page_url,
            findings: [{
              label: item.detail || item.title,
              issue: item.detail ? item.title : null,
              viewport: item.signal_data.page_viewport,
              section: item.signal_data.page_section,
            }],
          }}
        />
      )}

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
