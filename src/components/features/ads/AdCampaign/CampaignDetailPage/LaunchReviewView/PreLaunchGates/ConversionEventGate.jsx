"use client";

import { useEffect, useState } from "react";
import GateRow from "./GateRow";
import ConversionEventPicker from "../ConversionEventPicker";

/**
 * Which pixel event counts as a result.
 *
 * Unsettled, the picker renders inside the row rather than behind a modal, so
 * the owner cannot reach Launch without looking at it.
 *
 * Settled, it collapses to a green row with a quiet "Change", the same
 * affordance the pixel row uses.
 *
 * ⚠️ `locked` (already pushed) strips both. The live ad sets keep the event they
 * launched with, so re-pointing the plan would make it disagree with Meta.
 */
export default function ConversionEventGate({ gate, planId, onConnected, locked = false }) {
  const [changing, setChanging] = useState(false);
  /**
   * ⚠️ Hold the settled state locally after a save. The launch-check re-read
   * scans 28 days of pixel history and takes seconds. Until it lands `gate.ok` is
   * still false, which would re-open the picker and read as a failed save.
   */
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => { if (gate?.ok) setJustSaved(false); }, [gate?.ok]);

  if (!gate) return null;
  if (locked) return <GateRow {...gate} locked />;

  const settled = gate.ok || justSaved;

  /**
   * No picker while no conversion event is set (after an objective change, say).
   * The question has no subject yet, and the real target is unset on the Ad sets
   * tab. The row states what to do and where, and stays red until it is done.
   */
  if (gate.meta?.unset) return <GateRow {...gate} />;

  if (settled && !changing) {
    return (
      <GateRow
        {...gate}
        ok
        detail={justSaved && !gate.ok ? "Saving your choice…" : gate.detail}
        action={
          <button
            type="button"
            onClick={() => setChanging(true)}
            disabled={justSaved && !gate.ok}
            className="whitespace-nowrap text-[12px] font-medium text-plum hover:underline disabled:opacity-40"
          >
            Change
          </button>
        }
      />
    );
  }

  return (
    <GateRow {...gate}>
      <ConversionEventPicker
        planId={planId}
        candidates={gate.meta?.candidates || []}
        current={gate.meta?.picked || null}
        label={gate.meta?.label || "conversion"}
        onSaved={() => { setJustSaved(true); setChanging(false); onConnected?.(); }}
        onCancel={changing ? () => setChanging(false) : null}
      />
    </GateRow>
  );
}
