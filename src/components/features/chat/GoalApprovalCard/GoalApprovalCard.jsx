"use client";

import { useState } from "react";
import { mutate } from "swr";
import { Button } from "@/components/ui/Button";
import { useMoney } from "@/contexts/CurrencyContext";
import { formatCount } from "@/lib/utils/formatting";
import DiffRow from "../PlanEditApprovalCard/DiffRow";
import { Shell, Status } from "../PlanEditApprovalCard/CardShell";

/**
 * The goal card: the only way a campaign's goal moves. revise_goal proposes it; Apply sets it.
 * Shows the old and new goal and what the window buys at each, so the change is never silent.
 */
export default function GoalApprovalCard({ pendingAction, messageId, appliedStatus = null, onRefetchMessages }) {
  const p = pendingAction?.payload || {};
  const { money } = useMoney();
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState(null);
  const ready = Boolean(messageId) && !String(messageId).startsWith("temp-");
  const noun = p.result_noun || "result";
  const plural = p.result_plural || `${noun}s`;
  const status = appliedStatus || (phase === "done" ? "applied" : null);

  async function persist(next) {
    if (!ready) return;
    await fetch(`/api/messages/${messageId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pending_action_status: next, applied_changes: { goal_cents: p.goal_cents } }),
    }).catch(() => null);
    onRefetchMessages?.();
  }

  async function apply() {
    setPhase("applying");
    setError(null);
    const res = await fetch(`/api/plans/${p.plan_id}/goal`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goal_cents: p.goal_cents, why: p.why, reprice: p.reprice === true, conversation_id: p.conversation_id, product_id: p.product_id }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setPhase("idle");
      setError(data?.error || "The goal could not be set. Try again.");
      return;
    }
    setPhase("done");
    mutate((key) => typeof key === "string" && key.includes(p.plan_id));
    await persist("applied");
  }

  const days = p.window_days ? ` over ${p.window_days} days` : "";
  const rows = (
    <>
      <DiffRow status={status === "applied" ? "done" : null} label={`Goal per ${noun}`}
        fromDisplay={money(p.was_cents)} toDisplay={money(p.goal_cents)} faded={status === "kept_as_is"} />
      {p.results_was != null && p.results_now != null && (
        <DiffRow label={`${plural[0].toUpperCase()}${plural.slice(1)} at the goal${days}`}
          fromDisplay={`about ${formatCount(p.results_was)}`} toDisplay={`about ${formatCount(p.results_now)}`} faded={status === "kept_as_is"} />
      )}
    </>
  );
  const note = [
    p.realistic_cents ? `The new goal is break-even. The best the market has shown is ${money(p.realistic_cents)}.` : null,
    p.expected_cents ? `Expected cost stays ${money(p.expected_cents)}, what the market charges.` : null,
  ].filter(Boolean).join(" ") || null;

  if (status) {
    return <Shell summary="Change the goal" after={<Status text={status === "applied" ? "Goal set" : "Kept the goal"} muted={status !== "applied"} />}>{rows}</Shell>;
  }
  return (
    <Shell summary="Change the goal" after={(
      <>
        {p.why && <p className="mt-2 text-[12.5px] leading-snug text-slate">{p.why}</p>}
        {note && <p className="mt-1 text-[12px] text-slate">{note}</p>}
        {error && <p className="mt-2 text-[12.5px] text-apricot-deep">{error}</p>}
        <div className="mt-3 flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={apply} disabled={!ready} loading={phase === "applying"}>Set this goal</Button>
          <Button variant="ghost" size="sm" onClick={() => persist("kept_as_is")} disabled={phase === "applying" || !ready}>
            Keep {money(p.was_cents)}
          </Button>
        </div>
      </>
    )}>{rows}</Shell>
  );
}
