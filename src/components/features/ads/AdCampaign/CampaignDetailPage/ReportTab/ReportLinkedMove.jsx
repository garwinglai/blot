"use client";

import { useState } from "react";
import { useMoney } from "@/contexts/CurrencyContext";
import { doneLine } from "./MoveChange";
import { MoveIcon, DismissMoveModal, resolvedAtOf, sendToBlot, withTopic, MoveOrdinal } from "./reportMoveParts";
import MoveCardFrame, { PrimaryButton, QuietButton } from "./MoveCardFrame";

/**
 * Two or more moves that are one decision, as a single card.
 *
 * Half of this advice is worse than none of it. Consolidation arrives as a pause plus a budget
 * move. The pause alone deletes that ad set's spend instead of pooling it. The raise alone spends
 * more into the split it was meant to fix. So the owner gets the whole move, or neither.
 *
 * The steps still execute one at a time through chat, each behind its own approval card.
 * "Do it for me" hands Blot the entire group.
 */
export default function ReportLinkedMove({ actions, campaignId, onStatusChange, ordinal = null }) {
  const { money } = useMoney();
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState(actions.every((a) => a.status === "dismissed"));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);

  // Ordered by the ranking Blot gave them: step 1 is the lead, and its title names the whole
  // move (the prompt asks for that explicitly), so the card header is the decision, not a step.
  const steps = [...actions].sort((a, b) => (a.priority_rank ?? Infinity) - (b.priority_rank ?? Infinity));
  const lead = steps[0];
  const title = lead.signal_data?.title || "Linked moves";

  const executedCount = steps.filter((a) => a.status === "executed").length;
  const allExecuted = executedCount === steps.length;
  const allCleared = steps.every((a) => a.status === "cleared");
  // Half-done is the outcome this card exists to prevent, so it renders as a warning, not as
  // "1 of 2 complete" progress.
  const partial = executedCount > 0 && !allExecuted;
  const isHistory = allExecuted || allCleared || dismissed;
  const state = allExecuted ? "done" : allCleared ? "cleared" : dismissed ? "dismissed" : "open";

  async function handleDismiss() {
    setLoading(true);
    setError(null);
    try {
      // Every member, because a group the owner passed on must not leave an orphan behind —
      // the same all-or-nothing rule the guard applies when the group is created.
      for (const a of steps) {
        const res = await fetch("/api/lifecycle-actions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actionId: a.id, status: "dismissed" }),
        });
        if (!res.ok) throw new Error((await res.json()).error || "Failed");
      }
      setConfirmOpen(false);
      setDismissed(true);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Chat opens on the LEAD step's id. The stream route reads its group and pulls the siblings,
  // so Blot works the whole sequence rather than the one card that was clicked.
  function openChat(question, intent) {
    setConfirmOpen(false);
    sendToBlot({ text: withTopic(question, title), campaignId, focusRecommendationId: lead.id, intent });
  }

  return (
    <>
      <MoveCardFrame
        mark={ordinal && state === "open" ? <MoveOrdinal n={ordinal} /> : <MoveIcon state={state} />}
        title={title}
        muted={isHistory}
        at={isHistory ? null : lead.created_at}
        error={error}
        resolved={isHistory ? { state, at: resolvedAtOf(lead) } : null}
        onAskBlot={() => openChat(isHistory ? "How's this tracking?" : "What's this about?", "explain")}
        actions={
          <>
            <PrimaryButton onClick={() => openChat(partial ? "Let's finish this." : "Okay, I'm ready. What's next?", "proceed")} arrow>
              {partial ? "Finish" : "Do it for me"}
            </PrimaryButton>
            <QuietButton onClick={() => setConfirmOpen(true)}>Not now</QuietButton>
          </>
        }
      >
        <ol className="space-y-1">
          {steps.map((a, i) => (
            <li key={a.id} className="flex gap-1.5">
              <span className="tabular-nums text-slate">{i + 1}.</span>
              <span className={a.status === "executed" ? "text-slate line-through" : ""}>
                {/* The step's exact change, or what was actually done once it ran. */}
                {(a.status === "executed" && a.signal_data?.executed && doneLine(a.signal_data.executed, money)) || a.proposed_value?.summary || a.signal_data?.title || a.action_type}
              </span>
            </li>
          ))}
        </ol>
        {!isHistory && (
          <p className="text-slate">
            {partial
              ? `Step ${executedCount} is done. Finish the rest, or this leaves your campaign worse off than before you started.`
              : "Both steps go together. Doing only one leaves the campaign worse off than doing neither."}
          </p>
        )}
        {lead.signal_data?.goal && !isHistory && !partial && <p>{lead.signal_data.goal}</p>}
      </MoveCardFrame>

      <DismissMoveModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        heading="Dismiss both moves?"
        title={title}
        note="These two go together, so Blot will pass on the whole thing and remember you declined. Want Blot to explain it first?"
        onAskBlot={() => openChat("What's this about?", "explain")}
        onConfirm={handleDismiss}
        loading={loading}
        error={error}
        confirmLabel="Dismiss both"
      />
    </>
  );
}
