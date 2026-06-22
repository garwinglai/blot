"use client";

import { useState } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";

const ACTION_LABELS = {
  kill_ad: "Pause this ad",
  kill_adset: "Pause this ad set",
  promote_winner: "Promote the winner",
  scale_budget: "Increase the budget",
  reduce_budget: "Reduce the budget",
  refresh_creative: "Refresh the creative",
  test_new_angle: "Test a new angle",
  test_new_audience: "Test a new audience",
};

const URGENCY = {
  now: { label: "Urgent", cls: "text-apricot bg-apricot/10 border-apricot/30" },
  soon: { label: "Soon", cls: "text-amber-600 bg-amber-400/12 border-amber-500/30" },
  monitor: { label: "Low priority", cls: "text-slate bg-slate/[0.08] border-slate/25" },
};

/**
 * One recommended move: the urgency, the move in plain words, its reason (always
 * shown — the explanation is the point), then act inline. Approve executes on
 * Meta + logs the decision; Ask hands the topic to Blot in chat.
 */
export default function ReportActionItem({ index, action, campaignId, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);

  const title = ACTION_LABELS[action.action_type] || action.action_type;
  const urgency = URGENCY[action.signal_data?.urgency] || null;

  async function handleStatus(status) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/lifecycle-actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId: action.id, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setDone(status === "approved" ? "Approved" : "Dismissed");
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleChat() {
    if (typeof window === "undefined") return;
    const text = `Let's talk about this recommendation: ${title}.${action.reasoning ? ` ${action.reasoning}` : ""}`;
    window.dispatchEvent(new CustomEvent("blot:auto-send", { detail: { text, campaignId } }));
  }

  return (
    <div className="flex gap-3.5">
      <span className="text-[13px] text-slate tabular-nums mt-px">{index}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[14px] font-semibold text-ink">{title}</p>
          {urgency && <span className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${urgency.cls}`}>{urgency.label}</span>}
        </div>
        {action.reasoning && <p className="text-[13px] text-ink/80 leading-relaxed mt-1.5">{action.reasoning}</p>}
        {error && <p className="text-[11px] text-apricot mt-2">{error}</p>}

        {done ? (
          <p className="text-[12px] text-emerald-600 mt-3">{done} ✓</p>
        ) : (
          <div className="flex items-center gap-1 mt-3">
            <button
              type="button"
              onClick={() => handleStatus("approved")}
              disabled={loading}
              className="text-[12px] font-medium text-paper bg-plum hover:bg-plum/90 transition-colors px-3.5 py-1.5 rounded-md disabled:opacity-50"
            >
              {loading ? "..." : "Approve"}
            </button>
            <button
              type="button"
              onClick={() => handleStatus("dismissed")}
              disabled={loading}
              className="text-[12px] font-medium text-slate hover:text-ink hover:bg-slate/5 transition-colors px-3 py-1.5 rounded-md disabled:opacity-50"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={handleChat}
              className="inline-flex items-center gap-1.5 text-[12px] text-slate hover:text-ink transition-colors px-2.5 py-1.5 rounded-md hover:bg-slate/5 ml-auto"
            >
              <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
              Ask
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
