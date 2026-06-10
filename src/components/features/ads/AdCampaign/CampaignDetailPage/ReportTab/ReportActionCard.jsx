"use client";

import { useState } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";

const ACTION_LABELS = {
  kill_ad: "Pause underperforming ad",
  kill_adset: "Pause underperforming ad set",
  promote_winner: "Promote winning creative",
  scale_budget: "Increase budget",
  reduce_budget: "Reduce budget",
  refresh_creative: "Refresh creatives",
  test_new_angle: "Test a new angle",
  test_new_audience: "Test a new audience",
};

const SEVERITY_DOT = { critical: "bg-red-500", warning: "bg-apricot", info: "bg-slate/40" };

/**
 * One recommendation, as a card. Approve executes on Meta + logs the decision
 * (PATCH /api/lifecycle-actions). "Chat with Blot" auto-sends a directive into
 * the active chat (scoped to this campaign) so Blot picks the topic up live.
 */
export default function ReportActionCard({ action, campaignId, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);

  const title = ACTION_LABELS[action.action_type] || action.action_type;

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
    <div className="rounded-xl border border-slate/12 bg-paper p-4">
      <div className="flex items-start gap-2">
        <span className={`inline-block w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${SEVERITY_DOT[action.severity] || "bg-slate/40"}`} aria-hidden="true" />
        <p className="text-[13px] font-medium text-ink">{title}</p>
      </div>
      {action.reasoning && (
        <p className="text-[12px] text-slate/70 leading-relaxed mt-1.5">{action.reasoning}</p>
      )}
      {error && <p className="text-[11px] text-apricot mt-2">{error}</p>}

      {done ? (
        <p className="text-[12px] text-emerald-600 mt-3">{done} ✓</p>
      ) : (
        <div className="flex items-center gap-2 mt-3">
          <button
            type="button"
            onClick={() => handleStatus("approved")}
            disabled={loading}
            className="text-[12px] font-medium text-paper bg-plum hover:bg-plum/90 transition-colors px-3 py-1.5 rounded-md disabled:opacity-50"
          >
            {loading ? "..." : "Approve"}
          </button>
          <button
            type="button"
            onClick={() => handleStatus("dismissed")}
            disabled={loading}
            className="text-[12px] font-medium text-slate hover:text-ink hover:bg-slate/5 transition-colors px-3 py-1.5 rounded-md disabled:opacity-50"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={handleChat}
            className="inline-flex items-center gap-1 text-[12px] text-slate hover:text-ink transition-colors px-2 py-1.5 rounded-md hover:bg-slate/5 ml-auto"
          >
            <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
            Chat
          </button>
        </div>
      )}
    </div>
  );
}
