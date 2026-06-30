"use client";

import { useState } from "react";
import { MoveIcon, AskBlotButton, ResolvedFooter, sendToBlot } from "./reportMoveParts";

// A ledger item is a non-executable next-step Blot surfaced — a check to confirm, a question it
// needs answered, or a manual task to do. Unlike the executable action cards, nothing fires on
// Meta: the owner resolves it in chat (Blot records it with record_analysis_outcome and feeds it
// into the next analysis). The card shows only the directive + its state; reasoning rides into chat.

// Per-kind primary action: the verb + the seed text that opens the pinned chat.
const KIND = {
  question: { verb: "Answer", seed: (t) => `Here's the answer to your question: ${t}.` },
  manual_task: { verb: "Mark done", seed: (t) => `I did this: ${t}. Here's what I changed:` },
  advisory: { verb: "Confirm", seed: (t) => `About this check: ${t}.` },
};

export default function ReportLedgerItem({ item, campaignId, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(item.status === "dismissed");
  const [error, setError] = useState(null);

  const kind = KIND[item.kind] || KIND.advisory;
  const resolved = item.status === "answered" || item.status === "completed";
  const isDismissed = dismissed || item.status === "dismissed";
  const state = resolved ? "done" : isDismissed ? "dismissed" : "open";

  // Open the pinned chat seeded for THIS item so Blot works the exact ledger row (it resolves
  // item.id and records the outcome there), with ledgerItemId so the tool knows which row to update.
  const open = (text) => sendToBlot({ text, campaignId, ledgerItemId: item.id });
  const handlePrimary = () => open(kind.seed(item.title));
  const handleChat = () => open(resolved
    ? `Following up on this — it's done: ${item.title}. How is it tracking?`
    : `Tell me about this: ${item.title}.${item.detail ? ` ${item.detail}` : ""}`);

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
        <p className={`text-[13px] font-semibold leading-snug ${resolved || isDismissed ? "text-ink/70" : "text-ink"}`}>{item.title}</p>
        {item.detail && !isDismissed && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{item.detail}</p>}
        {resolved && item.answer_text && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">You said: {item.answer_text}</p>}
        {resolved && item.monitor_note && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Monitoring: {item.monitor_note}</p>}
        {error && <p className="text-[11px] text-apricot mt-1">{error}</p>}
        {resolved || isDismissed ? (
          <ResolvedFooter state={state} onAskBlot={handleChat} />
        ) : (
          <div className="mt-2.5 flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrimary}
              className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
            >
              {kind.verb}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              disabled={loading}
              className="rounded-md px-2 py-1 text-[12px] font-medium text-slate transition-colors hover:text-ink disabled:opacity-50"
            >
              {loading ? "…" : "Not now"}
            </button>
            <AskBlotButton onClick={handleChat} className="ml-auto" />
          </div>
        )}
      </div>
    </div>
  );
}
