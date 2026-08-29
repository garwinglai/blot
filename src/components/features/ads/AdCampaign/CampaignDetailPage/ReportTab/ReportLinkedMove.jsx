"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { MoveIcon, AskBlotButton, ResolvedFooter, DismissMoveModal, CardAge, resolvedAtOf, sendToBlot, withTopic } from "./reportMoveParts";

/**
 * Two or more moves that are ONE decision, as a single card.
 *
 * ⚠️ THE CARD EXISTS BECAUSE HALF OF THIS ADVICE IS WORSE THAN NONE OF IT. Consolidation
 * arrives as a pause plus a budget move. On separate cards the owner can approve the pause
 * and skip the raise, which deletes that ad set's spend instead of pooling it, or approve
 * the raise and skip the pause, which spends more into the split it was meant to fix. Two
 * of the four outcomes lose money, and one-card-per-action made them equally reachable.
 * Grouping is how the owner gets the choice they actually have: the whole move, or neither.
 *
 * The steps still execute one at a time through chat, each behind its own approval card —
 * the human-in-the-loop gate is untouched. What changes is that the DECISION is presented
 * whole, and "Next" hands Blot the entire group rather than one half of it.
 */
export default function ReportLinkedMove({ actions, campaignId, onStatusChange }) {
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
  /**
   * ⚠️ THE HALF-DONE STATE IS THE WHOLE POINT, SO IT CANNOT RENDER AS PROGRESS. The owner
   * ran one step and stopped — which is exactly the outcome this card exists to prevent, and
   * the moment they most need telling. It is called out in the card rather than shown as a
   * tidy "1 of 2 complete", because a progress bar reads like things are going fine.
   */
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
    <div className="flex gap-2.5">
      <MoveIcon state={state} />
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-semibold leading-snug ${isHistory ? "text-ink/70" : "text-ink"}`}>{title}</p>

        <ol className="mt-2 space-y-1">
          {steps.map((a, i) => (
            <li key={a.id} className="flex gap-1.5 text-[12px] leading-relaxed">
              <span className="tabular-nums text-slate/70">{i + 1}.</span>
              <span className={a.status === "executed" ? "text-slate line-through" : "text-ink/70"}>
                {a.signal_data?.title || a.action_type}
              </span>
            </li>
          ))}
        </ol>

        {!isHistory && (
          <p className="mt-2 text-[12px] leading-relaxed text-slate">
            {partial
              ? `Step ${executedCount} is done. Finish the rest, or this leaves your campaign worse off than before you started.`
              : "Both steps go together. Doing only one leaves the campaign worse off than doing neither."}
          </p>
        )}
        {lead.signal_data?.goal && !isHistory && !partial && (
          <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{lead.signal_data.goal}</p>
        )}
        {error && <p className="mt-1.5 text-[11px] text-apricot">{error}</p>}

        {isHistory ? (
          <ResolvedFooter state={state} at={resolvedAtOf(lead)} onAskBlot={() => openChat("How's this tracking?", "explain")} />
        ) : (
          <>
            <div className="mt-2.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => openChat(partial ? "Let's finish this." : "Okay, I'm ready. What's next?", "proceed")}
                className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
              >
                {partial ? "Finish" : "Next"}
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="rounded-md px-2 py-1 text-[12px] font-medium text-slate transition-colors hover:text-ink"
              >
                Not now
              </button>
              <AskBlotButton onClick={() => openChat("What's this about?", "explain")} className="ml-auto" />
            </div>
            <CardAge createdAt={lead.created_at} />
          </>
        )}
      </div>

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
    </div>
  );
}
