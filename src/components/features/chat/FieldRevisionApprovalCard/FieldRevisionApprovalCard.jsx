"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { buildPatchBody } from "./buildPatchBody";

/**
 * FieldRevisionApprovalCard — mini approval for a single-field swap.
 *
 * Renders propose_field_revision payload: current value vs proposed value
 * inline + rationale. Apply patches via the existing cohort-drafts/[planId]
 * /rows/[adIndex] PATCH (the same endpoint the form uses).
 *
 * For text fields except CTA we PATCH copy as a partial; CTA writes
 * directly to the `cta` row.
 */
export default function FieldRevisionApprovalCard({
  pendingAction,
  appliedStatus = null,
  onPersistStatus,
  onRefetchMessages,
  messageIdReady = true,
}) {
  const payload = pendingAction?.payload || {};
  const { plan_id, ad_index, field, current_value, proposed_value, rationale } = payload;
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState(null);

  const isDone = appliedStatus === "applied";
  const isKept = appliedStatus === "kept_as_is";

  async function handleApply() {
    if (!plan_id || ad_index == null || !field || !messageIdReady) return;
    setPhase("applying");
    setError(null);
    try {
      const body = buildPatchBody(field, proposed_value);
      const res = await fetch(`/api/cohort-drafts/${plan_id}/rows/${ad_index}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Apply failed (${res.status})`);
      }
      await onPersistStatus?.({ status: "applied", appliedChanges: { field, proposed_value } });
      onRefetchMessages?.();
      setPhase("done");
    } catch (err) {
      setError(err?.message || "Apply failed");
      setPhase("idle");
    }
  }

  async function handleKeep() {
    await onPersistStatus?.({ status: "kept_as_is", appliedChanges: null });
  }

  return (
    <div className="mt-3 p-3 rounded-lg border border-slate/15 bg-white">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate/65 mb-2">
        Ad {ad_index + 1} · {field}{isDone ? " · applied" : isKept ? " · kept as is" : ""}
      </p>
      <div className="space-y-2 text-[12px]">
        <Diff label="Current" text={current_value} muted />
        <Diff label="Proposed" text={proposed_value} />
      </div>
      {rationale && <p className="mt-2 text-[11px] text-slate/65 italic">{rationale}</p>}
      {!isDone && !isKept && (
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" onClick={handleApply} disabled={phase === "applying" || !messageIdReady}>
            {phase === "applying" ? "Applying…" : "Apply"}
          </Button>
          <Button size="sm" variant="ghost" onClick={handleKeep} disabled={phase === "applying"}>
            Keep mine
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}

function Diff({ label, text, muted }) {
  return (
    <div>
      <p className={`text-[10px] uppercase tracking-wide ${muted ? "text-slate/40" : "text-slate/70 font-semibold"}`}>{label}</p>
      <p className={muted ? "text-slate/55 line-through" : "text-ink"}>{text || "(empty)"}</p>
    </div>
  );
}

