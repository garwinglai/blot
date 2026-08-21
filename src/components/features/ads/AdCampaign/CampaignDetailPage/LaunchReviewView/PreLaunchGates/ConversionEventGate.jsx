"use client";

import { useEffect, useState } from "react";
import GateRow from "./GateRow";
import ConversionEventPicker from "../ConversionEventPicker";

/**
 * Which pixel event counts as a result.
 *
 * Unsettled, the picker renders INSIDE the row rather than behind a modal: the
 * whole point is that the owner cannot reach Launch without looking at it, and a
 * control you have to open is a control you can walk past.
 *
 * Settled, it collapses to a green row with a quiet "Change" — the same
 * affordance the pixel row uses, for the same reason. A decision you can see but
 * cannot revise reads as a mistake you are stuck with, and this one is a single
 * click to get wrong.
 *
 * ⚠️ `locked` (already pushed) STRIPS BOTH. The live ad sets carry whatever
 * event they launched with, so re-pointing the plan afterwards would only make
 * it lie about what is running on Meta.
 */
export default function ConversionEventGate({ gate, planId, onConnected, locked = false }) {
  const [changing, setChanging] = useState(false);
  /**
   * ⚠️ THE ROW MUST NOT SNAP BACK WHILE THE RE-CHECK IS IN FLIGHT. Saving
   * revalidates the launch checks, and that request re-reads 28 days of pixel
   * history — several seconds. Until it lands, `gate.ok` is still the stale
   * false, which would re-open the picker the instant the owner submitted it and
   * read as the save having failed. Hold the settled state locally and let the
   * server's answer take over when it arrives.
   */
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => { if (gate?.ok) setJustSaved(false); }, [gate?.ok]);

  if (!gate) return null;
  if (locked) return <GateRow {...gate} locked />;

  const settled = gate.ok || justSaved;

  /**
   * ⚠️ NO PICKER BEFORE THERE IS SOMETHING TO PICK FOR. With no conversion event
   * set — after an objective change, say — "which pixel event counts as one" has
   * no subject. Rendering the list anyway invited the owner to answer a question
   * whose premise was still missing, and to walk away believing the decision was
   * made while the real target sat unset on the Ad sets tab. The row states what
   * to do and where; the gate stays red until that happens.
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
