"use client";

import { useState } from "react";
import MoveChange from "./MoveChange";
import MoveCautions from "./MoveCautions";
import { MoveIcon, MoveOrdinal, DismissMoveModal, resolvedAtOf, sendToBlot, withTopic } from "./reportMoveParts";
import MoveCardFrame, { PrimaryButton, QuietButton } from "./MoveCardFrame";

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

  return (
    <>
      <MoveCardFrame
        mark={ordinal && state === "open" ? <MoveOrdinal n={ordinal} /> : <MoveIcon state={state} />}
        title={title}
        muted={isHistory}
        at={isHistory ? null : action.created_at}
        error={error}
        resolved={isHistory ? { state, at: resolvedAt } : null}
        onAskBlot={handleChat}
        actions={
          <>
            <PrimaryButton onClick={handleNextSteps} arrow>Do it for me</PrimaryButton>
            <QuietButton onClick={() => setConfirmOpen(true)}>Not now</QuietButton>
          </>
        }
      >
        <MoveChange action={action} />
        {!isHistory && <MoveCautions action={action} />}
        {action.signal_data?.goal && !isHistory && <p>{action.signal_data.goal}</p>}
        {isCleared && action.resolution_reason && <p>Cleared: {action.resolution_reason}</p>}
      </MoveCardFrame>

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
    </>
  );
}
