"use client";

import { useState } from "react";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  PauseCircleIcon,
  TrophyIcon,
} from "@heroicons/react/24/outline";

// The card is just the directive + the decision. Title = the model's short imperative
// (signal_data.title), falling back to a generic per-action label. The reasoning
// (action.reasoning) and goal stay OFF the card and ride into chat when the owner asks Blot.
const ACTION_LABELS = {
  kill_ad: "Pause this ad",
  kill_adset: "Pause this ad set",
  promote_winner: "Promote the winner",
  scale_budget: "Increase the budget",
  reduce_budget: "Reduce the budget",
  refresh_creative: "Refresh the creative",
};

// Each move type carries a matching icon in the card's left rail, so every card aligns the
// same way and the glyph signals the move at a glance.
const ACTION_ICON = {
  scale_budget: ArrowTrendingUpIcon,
  reduce_budget: ArrowTrendingDownIcon,
  kill_ad: PauseCircleIcon,
  kill_adset: PauseCircleIcon,
  refresh_creative: ArrowPathIcon,
  promote_winner: TrophyIcon,
};

export default function ReportActionItem({ action, campaignId, onStatusChange }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);

  const title = action.signal_data?.title || ACTION_LABELS[action.action_type] || action.action_type;
  const urgent = action.signal_data?.urgency === "now";
  // The owner already approved + executed this move (via the chat approval card). Show it complete:
  // a green check, no Next/Not now, just Ask Blot to follow up — and chat opens knowing it's done.
  const isExecuted = action.status === "executed";
  const Icon = isExecuted ? CheckCircleIcon : ACTION_ICON[action.action_type] || ArrowPathIcon;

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

  // Hand Blot the recommendation's id (focusRecommendationId) so the route looks up the exact
  // move — precise entity + the analysis's own reasoning — and the pinned chat opens working THAT
  // recommendation, not re-deriving it from prose. The user-facing message stays a clean sentence.
  function handleChat() {
    if (typeof window === "undefined") return;
    const text = isExecuted
      ? `Following up on this — we already approved and executed it: ${title}. How is it tracking?`
      : `Tell me about this recommendation: ${title}.`;
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: { text, campaignId, focusRecommendationId: action.id },
    }));
  }

  // "Next steps" is NOT an approval — nothing fires on Meta. It opens the chat seeded to
  // walk through HOW we'd do this move together; any real change still gets confirmed there.
  function handleNextSteps() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: { text: `Let's work on this: ${title}.`, campaignId, focusRecommendationId: action.id },
    }));
  }

  return (
    <div className="flex gap-2.5">
      <Icon className={`w-4 h-4 shrink-0 mt-px ${isExecuted ? "text-emerald-600" : urgent ? "text-apricot" : "text-slate/70"}`} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-semibold leading-snug ${isExecuted ? "text-ink/70" : "text-ink"}`}>{title}</p>
        {action.signal_data?.goal && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{action.signal_data.goal}</p>}
        {error && <p className="text-[11px] text-apricot mt-1.5">{error}</p>}
        {isExecuted ? (
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-emerald-600">Done</span>
            <button
              type="button"
              onClick={handleChat}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate transition-colors hover:text-ink"
            >
              <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
              Ask Blot
            </button>
          </div>
        ) : done ? (
          <p className="text-[12px] text-slate mt-2">{done}</p>
        ) : (
          <div className="mt-2.5 flex items-center gap-1">
            <button
              type="button"
              onClick={handleNextSteps}
              className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
            >
              Next
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleStatus("dismissed")}
              disabled={loading}
              className="rounded-md px-2 py-1 text-[12px] font-medium text-slate transition-colors hover:text-ink disabled:opacity-50"
            >
              {loading ? "..." : "Not now"}
            </button>
            <button
              type="button"
              onClick={handleChat}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate transition-colors hover:text-ink"
            >
              <ChatBubbleLeftIcon className="w-3.5 h-3.5" />
              Ask Blot
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
