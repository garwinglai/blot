"use client";

import { useCallback, useRef, useState } from "react";
import { statusToastFor } from "./entityStatusMessage";

const ENDPOINT = { adset: "/api/ads/meta/adsets", ad: "/api/ads/meta/ads" };

/**
 * Owns the on/off switches for one list of ad sets or ads.
 *
 * One hook per tab rather than one per row: the rows are re-created on every
 * sort, filter and refetch, so per-row state would lose its in-flight request
 * the moment the table re-ordered underneath it. The tab outlives all of that.
 *
 * ⚠️ THE SWITCH MOVES FIRST AND SETTLES ON META'S ANSWER. Clicking a toggle
 * that sits still for two seconds reads as broken, so the requested position
 * shows immediately. But it is held as a REQUEST, not as truth: the row keeps
 * rendering that position only until the list has been refetched from Meta, and
 * whatever Meta says then is what stays. A refused write snaps straight back,
 * because a switch that stayed where you put it would be claiming a change Meta
 * never made.
 *
 * @param {"adset"|"ad"} level
 * @param {() => Promise<any>} onSettled — refetch the list this hook drives.
 */
export function useEntityStatusToggle({ level, onSettled }) {
  // id → the position the owner just asked for, held until Meta has answered
  // AND the list has been refetched.
  const [pending, setPending] = useState({});
  const [toast, setToast] = useState(null);
  // The guard has to be a ref: keeping it in `pending` would put that object in
  // the callback's deps, so every click would hand each row a new onToggle and
  // re-render the whole table mid-request.
  const inFlight = useRef(new Set());

  const toggle = useCallback(
    async (id, nextOn) => {
      if (!id || inFlight.current.has(id)) return;
      inFlight.current.add(id);
      setPending((p) => ({ ...p, [id]: nextOn }));

      let settled = null;
      try {
        const res = await fetch(`${ENDPOINT[level]}/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextOn ? "ACTIVE" : "PAUSED" }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Meta refused the change. Try it in Ads Manager.");
        }
        settled = statusToastFor({
          level,
          requested: data.requested,
          effectiveStatus: data.effectiveStatus,
        });
      } catch (err) {
        settled = {
          message: err?.message || "Couldn't change that on Meta. Nothing was changed.",
          tone: "error",
        };
      }

      // Pull the list back from Meta before releasing the optimistic position,
      // so the row never flashes the old value between the two. A failed
      // refetch is not a failed write, so it must not overwrite the message.
      if (settled.tone !== "error") {
        try {
          await onSettled?.();
        } catch {
          /* the row settles on the next revalidation */
        }
      }

      inFlight.current.delete(id);
      setPending((p) => {
        const next = { ...p };
        delete next[id];
        return next;
      });
      setToast(settled);
    },
    [level, onSettled],
  );

  return {
    toggle,
    /** The position to render for `id`: the pending request if there is one. */
    pendingFor: (id) => pending[id],
    isBusy: (id) => pending[id] !== undefined,
    toast,
    dismissToast: () => setToast(null),
  };
}
