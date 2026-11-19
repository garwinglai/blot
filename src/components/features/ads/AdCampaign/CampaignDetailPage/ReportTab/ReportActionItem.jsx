"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import MoveChange from "./MoveChange";
import MoveCautions from "./MoveCautions";
import { MoveIcon, MoveOrdinal, AskBlotButton, ResolvedFooter, DismissMoveModal, CardAge, resolvedAtOf, sendToBlot, withTopic } from "./reportMoveParts";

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
  test_new_angle: "Test a new angle in its own ad set",
  creative_rotation: "Turn this ad back on",
  audience_edit: "Change who this ad set reaches",
  geo_edit: "Change where this ad set reaches",
};

export default function ReportActionItem({ action, campaignId, onStatusChange, ordinal = null }) {
  const [loading, setLoading] = useState(false);
  // The owner passed on this move. Persisted server-side too (status: dismissed), but we keep
  // the card mounted with a red ✕ for the session so the decision reads back immediately.
  const [dismissed, setDismissed] = useState(action.status === "dismissed");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);

  const title = action.signal_data?.title || ACTION_LABELS[action.action_type] || action.action_type;
  // The owner already approved + executed this move (via the chat approval card). Show it complete:
  // a green check, no Next/Not now, just Ask Blot to follow up — and chat opens knowing it's done.
  const isExecuted = action.status === "executed";
  // Blot's latest read cleared this move on its own — the problem it addressed resolved (the metric
  // recovered, or the owner fixed it) — so it leaves the board with a reason instead of being acted on.
  const isCleared = action.status === "cleared";
  const isHistory = isExecuted || isCleared || dismissed;
  // Cards read like a to-do list: gray check while pending, green once done, neutral once cleared, red ✕ once passed on.
  const state = isExecuted ? "done" : isCleared ? "cleared" : dismissed ? "dismissed" : "open";
  // When the action was taken — executed on Meta, cleared by a read, or dismissed — for the footer.
  const resolvedAt = resolvedAtOf(action);

  async function handleDismiss() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/lifecycle-actions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId: action.id, status: "dismissed" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setConfirmOpen(false);
      setDismissed(true);
      // Refresh so the card leaves the live moves list and re-renders inside the collapsed
      // "Dismissed" section (fetchCampaignHealthData returns dismissed actions separately).
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Hand Blot the recommendation's id (focusRecommendationId) so the route looks up the exact
  // move — precise entity + the analysis's own reasoning — and the pinned chat opens working THAT
  // recommendation, not re-deriving it from prose.
  //
  // The owner's message says only what a person would say. The move's title, entity and reasoning
  // all reach Blot through the id, so naming them again in the bubble just showed the owner a
  // summary of the card they had just clicked.
  function handleChat() {
    setConfirmOpen(false);
    const question = isExecuted
      ? "How's this tracking?"
      : isCleared
        ? "Why did this clear?"
        : "What's this about?";
    sendToBlot({ text: withTopic(question, title), campaignId, focusRecommendationId: action.id, intent: "explain" });
  }

  // "Next steps" is NOT an approval — nothing fires on Meta. It opens the chat ready to do the
  // move together; any real change still gets confirmed there.
  function handleNextSteps() {
    sendToBlot({
      text: withTopic("Okay, I'm ready. What's next?", title),
      campaignId,
      focusRecommendationId: action.id,
      intent: "proceed",
    });
  }

  /**
   * ⚠️ A ROW, NOT A CARD, AND THE BUTTONS DECIDE WHERE IT WRAPS. Eight of these used to be
   * eight bordered boxes in two columns, which pushed the read most of a screen down. As rows
   * the title and the buttons share one line once there is room for both, and the panel is
   * drag-resizable — so the strip carries `w-full` and drops under the text below ~560px
   * rather than squeezing three controls into a column of crushed words.
   */
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      {ordinal && state === "open" ? <MoveOrdinal n={ordinal} /> : <MoveIcon state={state} />}
      <div className="min-w-[12rem] flex-1">
        <p className={`text-[13px] font-semibold leading-snug ${isHistory ? "text-ink/70" : "text-ink"}`}>{title}</p>
        <MoveChange action={action} />
        {!isHistory && <MoveCautions action={action} />}
        {action.signal_data?.goal && !isHistory && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{action.signal_data.goal}</p>}
        {isCleared && action.resolution_reason && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">Cleared: {action.resolution_reason}</p>}
        {error && <p className="text-[11px] text-apricot mt-1.5">{error}</p>}
        {isHistory && <ResolvedFooter state={state} at={resolvedAt} onAskBlot={handleChat} />}
        {!isHistory && <CardAge createdAt={action.created_at} />}
      </div>
      {!isHistory && (
        <div className="flex w-full shrink-0 items-center gap-1 @min-[560px]:w-auto @min-[560px]:self-center">
          <button
            type="button"
            onClick={handleNextSteps}
            className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1.5 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
          >
            Do it for me
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="rounded-md px-2 py-1.5 text-[12px] font-medium text-slate transition-colors hover:text-ink"
          >
            Not now
          </button>
          <AskBlotButton onClick={handleChat} className="ml-auto @min-[560px]:ml-0" />
        </div>
      )}

      <DismissMoveModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        heading="Dismiss this move?"
        title={title}
        note="Blot will stop showing this and remember you passed on it, so it won't raise it again unless the numbers get worse. Want Blot to explain it first?"
        onAskBlot={handleChat}
        onConfirm={handleDismiss}
        loading={loading}
        error={error}
      />
    </div>
  );
}
