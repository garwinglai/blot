"use client";

import { useState } from "react";

/**
 * Pick which of the pixel's own events counts as this campaign's conversion.
 *
 * ⚠️ ONE EVENT, NOT SEVERAL. Meta's promoted_object holds a single event name,
 * so a multi-select would promise something the platform cannot do. When a pixel
 * splits the same conversion across several buttons the honest move is to say so
 * (below) rather than quietly optimise on a fraction of the owner's own signal.
 *
 * ⚠️ SAVING STAMPS conversion_event_confirmed_at, WHICH IS WHAT OPENS THE GATE.
 * Picking "the standard event" is a real answer and passes too: the gate exists
 * to make sure the owner LOOKED, not to force a change. Without the stamp there
 * is no way to tell "chose the standard event" from "never opened this".
 */
export default function ConversionEventPicker({ planId, candidates, current, label = "conversion", onSaved = null, onCancel = null }) {
  const [picked, setPicked] = useState(current || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_data: {
            // Empty string clears the pick and falls back to the standard event.
            optimization_custom_event: picked || null,
            conversion_event_confirmed_at: new Date().toISOString(),
          },
        }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      onSaved?.();
    } catch (e) {
      setError(e.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const total = candidates.reduce((n, c) => n + c.count, 0);

  return (
    <div className="mt-3 border-t border-ink/10 pt-3">
      <div className="space-y-1.5">
        {candidates.map((c) => (
          <Option
            key={c.name}
            checked={picked === c.name}
            onChange={() => setPicked(c.name)}
            label={c.name}
            note={`${c.count} in 28 days`}
          />
        ))}
        <Option
          checked={!picked}
          onChange={() => setPicked("")}
          label={`Standard ${label} event`}
          note="Meta's own name, 0 so far"
        />
      </div>

      {candidates.length > 1 && (
        <p className="mt-2 text-[12px] leading-snug text-slate">
          These {candidates.length} events total {total} fires, but Meta optimizes on one.
          If they all mean the same thing, fire a single event from every button and tell them
          apart with a parameter. You keep the breakdown and stop splitting the signal.
        </p>
      )}

      {error && <p className="mt-2 text-[12px] text-apricot">{error}</p>}

      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-plum px-3 py-1.5 text-[12px] font-medium text-cream transition-colors hover:bg-plum/90 disabled:opacity-60"
        >
          {saving && (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-cream/40 border-t-cream" />
          )}
          {saving ? "Saving" : "Use this event"}
        </button>
        {onCancel && !saving && (
          <button
            type="button"
            onClick={onCancel}
            className="text-[12px] text-slate transition-colors hover:text-ink"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function Option({ checked, onChange, label, note }) {
  return (
    <label className="flex cursor-pointer items-baseline gap-2 text-[12px]">
      <input type="radio" checked={checked} onChange={onChange} className="mt-0.5 accent-plum" />
      <span className="font-mono text-ink">{label}</span>
      <span className="text-slate/70">{note}</span>
    </label>
  );
}
