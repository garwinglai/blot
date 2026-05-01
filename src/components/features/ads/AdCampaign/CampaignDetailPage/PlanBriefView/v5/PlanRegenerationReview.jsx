"use client";

import { useState } from "react";

// Master §4 input_drift confirmation flow — when the input_drift branch
// fires, the analyzer pauses other findings until the user either
// confirms the new inputs (regenerate plan) or reverts the change. This
// component renders the structural diff and the two action buttons.
//
// The diff source is finding.signal_data.diff: { dimension, before, after }[].
// The analyzer-pause behavior lives in suppress_findings_on='all' on the
// drift recommendation row — UI just needs to surface confirm/revert.
export default function PlanRegenerationReview({ driftFinding, onConfirm, onRevert }) {
  const [busy, setBusy] = useState(null);
  if (!driftFinding) return null;
  const diffs = driftFinding.signal_data?.diff || driftFinding.finding?.diff || [];

  async function handle(action, fn) {
    if (!fn) return;
    setBusy(action);
    try { await fn(); } finally { setBusy(null); }
  }

  return (
    <article className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-4 space-y-3">
      <header>
        <h3 className="text-[14px] font-semibold text-ink">Review plan inputs</h3>
        <p className="text-[12px] text-ink/75 mt-1 leading-relaxed">
          The signals this plan was built against have shifted. Confirm the new inputs to regenerate the plan, or revert the changes to keep the existing plan running.
        </p>
      </header>

      {diffs.length > 0 && (
        <ul className="rounded-lg border border-slate/15 bg-paper divide-y divide-slate/10">
          {diffs.map((d, i) => (
            <li key={`${d.dimension}-${i}`} className="px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-ink/55">{d.dimension}</p>
              <div className="grid grid-cols-2 gap-3 mt-1 text-[12px]">
                <div className="text-ink/65"><span className="text-ink/45">Was: </span>{stringify(d.before)}</div>
                <div className="text-ink"><span className="text-ink/45">Now: </span>{stringify(d.after)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-end gap-3 pt-1">
        <button
          type="button"
          onClick={() => handle("revert", onRevert)}
          disabled={!!busy}
          className="text-[12px] font-medium text-ink/65 hover:text-ink/85 disabled:opacity-50"
        >
          {busy === "revert" ? "Reverting…" : "Revert changes"}
        </button>
        <button
          type="button"
          onClick={() => handle("confirm", onConfirm)}
          disabled={!!busy}
          className="text-[12px] font-medium px-3 py-1.5 rounded-full bg-plum text-paper hover:bg-plum/90 disabled:opacity-50"
        >
          {busy === "confirm" ? "Regenerating…" : "Confirm + regenerate plan"}
        </button>
      </div>
    </article>
  );
}

function stringify(v) {
  if (v == null) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
