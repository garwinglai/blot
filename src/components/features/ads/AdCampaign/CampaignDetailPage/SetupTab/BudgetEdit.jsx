"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import ConfirmSetupEdit from "./ConfirmSetupEdit";

const money = (cents) => `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/**
 * Change a live budget from the Setup tab.
 *
 * Routes through /api/campaign-actions/execute — the SAME executor Blot's approval cards
 * use. Not a shortcut: that route owns ownership verification, the Meta write, the
 * plan_data budget mirror and the decision_log entry, and a second path to the same field
 * would be a second place for all of that to drift.
 *
 * ⚠️ THE 20% LINE IS SHOWN, NOT ENFORCED. A jump over ~20% restarts the ad set's learning
 * phase, which is a real cost and sometimes exactly what the owner intends. Per the
 * house rule against hard blocks, it is named in the confirm step and the owner decides.
 */
export default function BudgetEdit({ entityType, entityId, currentCents, isDaily, onSaved }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(Math.round((currentCents || 0) / 100)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const nextCents = Math.round(Number(amount || 0) * 100);
  const changed = nextCents > 0 && nextCents !== currentCents;
  const pct = currentCents ? Math.round(((nextCents - currentCents) / currentCents) * 100) : 0;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/campaign-actions/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action_type: "scale",
          entity_type: entityType,
          entity_id: entityId,
          params: { new_budget_cents: nextCents, current_budget_cents: currentCents },
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
      setOpen(false);
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-1.5">
        <span className="text-[12px] text-slate">$</span>
        <input
          type="number"
          min="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-20 rounded-md border border-slate/20 bg-transparent px-2 py-1 text-[13px] text-ink tabular-nums focus:border-plum focus:outline-none"
          aria-label={`New ${isDaily ? "daily" : "lifetime"} budget in dollars`}
        />
        <Button size="sm" variant="ghost" disabled={!changed} onClick={() => { setError(null); setOpen(true); }}>
          Save
        </Button>
      </div>

      <ConfirmSetupEdit
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={save}
        busy={busy}
        error={error}
        title={`Change this ${entityType === "campaign" ? "campaign" : "ad set"} budget?`}
        from={currentCents ? `${money(currentCents)}${isDaily ? " per day" : " total"}` : null}
        to={`${money(nextCents)}${isDaily ? " per day" : " total"}`}
        consequence={
          Math.abs(pct) > 20
            ? `That is a ${pct > 0 ? "+" : ""}${pct}% change. Anything over about 20% restarts Meta's learning phase, so delivery is rougher for a few days while it re-optimises. Smaller steps every couple of days avoid that.`
            : `That is a ${pct > 0 ? "+" : ""}${pct}% change, small enough to keep Meta's learning intact.`
        }
      />
    </>
  );
}
