"use client";

import { useState } from "react";
import { ChatBubbleLeftIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { SectionTitle } from "./EditorialSection";

const ACTION_LABELS = {
  kill_ad: "Pause underperforming ad",
  kill_adset: "Pause underperforming ad set",
  promote_winner: "Promote winning creative",
  scale_budget: "Increase budget",
  reduce_budget: "Reduce budget",
  refresh_creative: "Refresh creatives",
  test_new_angle: "Test new angle",
  test_new_audience: "Test new audience",
};

const SEVERITY_DOT = {
  critical: "bg-red-500",
  warning: "bg-apricot",
  watch: "bg-amber-400",
  info: "bg-slate/40",
};

function dispatchPrefill(text) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("blot:chat-prefill", { detail: { text } }));
}

/**
 * Editorial Overview's recommendations table — replaces the list-style
 * DiagnosisActionsSection. Reads pending lifecycle_actions and renders them
 * as a compact table. Approve / Dismiss handlers reuse the existing
 * /api/lifecycle-actions PATCH endpoint.
 */
export default function RecommendationsTable({ actions = [], onStatusChange }) {
  if (actions.length === 0) {
    return (
      <section className="mt-10 first:mt-0">
        <SectionTitle>Needs your approval</SectionTitle>
        <p className="text-[13px] text-slate/55 italic">No actions needed right now.</p>
      </section>
    );
  }

  return (
    <section className="mt-10 first:mt-0">
      <SectionTitle>Needs your approval</SectionTitle>
      <div className="rounded-xl border border-slate/10 overflow-hidden">
        <table className="w-full">
          <tbody className="divide-y divide-slate/8">
            {actions.map((action) => (
              <ActionRow key={action.id} action={action} onStatusChange={onStatusChange} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ActionRow({ action, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  const title = ACTION_LABELS[action.action_type] || action.action_type;
  const dotClass = SEVERITY_DOT[action.severity] || "bg-slate/40";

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
      if (status === "approved") setDone(true);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleAskBlot() {
    const prefix = `Tell me more about this recommendation: ${title}`;
    const detail = action.reasoning ? `\n\nContext: ${action.reasoning}` : "";
    dispatchPrefill(`${prefix}${detail}`);
  }

  return (
    <tr>
      <td className="pl-4 pr-2 py-3 align-top w-3">
        <span className={`inline-block w-1.5 h-1.5 rounded-full mt-1.5 ${dotClass}`} aria-hidden="true" />
      </td>
      <td className="px-2 py-3 align-top">
        <p className="text-[13px] text-ink font-medium">{title}</p>
        {action.reasoning && (
          <p className="text-[12px] text-slate/70 leading-relaxed mt-0.5">{action.reasoning}</p>
        )}
        {error && <p className="text-[11px] text-apricot mt-1">{error}</p>}
      </td>
      <td className="px-2 py-3 align-top whitespace-nowrap text-right">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={handleAskBlot}
            aria-label="Ask Blot about this"
            className="inline-flex items-center gap-1 text-[12px] text-slate hover:text-ink transition-colors px-2 py-1 rounded hover:bg-slate/5"
          >
            <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
            Ask
          </button>
          {!done && (
            <button
              type="button"
              onClick={() => handleStatus("approved")}
              disabled={loading}
              className="text-[12px] font-medium text-plum bg-plum/10 hover:bg-plum/15 transition-colors px-2.5 py-1 rounded-md disabled:opacity-50"
            >
              {loading ? "..." : "Approve"}
            </button>
          )}
          {done && <span className="text-[12px] text-emerald-600 px-2">Done ✓</span>}
          {!done && (
            <button
              type="button"
              onClick={() => handleStatus("dismissed")}
              disabled={loading}
              aria-label="Dismiss"
              className="text-slate/50 hover:text-ink transition-colors p-1 rounded hover:bg-slate/5 disabled:opacity-50"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
