"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared fetch/select state for the launch-review pickers (Facebook page, ad
 * account) — the same shape PixelGate hand-rolls, factored out so each gate only
 * declares its endpoints. On open it POSTs `listUrl`, pre-selects the current
 * pin, and `submit()` POSTs `selectUrl` then awaits the caller's `onDone` (SWR
 * refresh) and closes.
 *
 * The config callbacks (extractItems, buildSelectBody, onDone, onClose) are
 * typically inline arrows recreated every render, so they're held in a ref and
 * kept OUT of the load/submit dep arrays. Otherwise `load` would change every
 * render and the open-effect would setState → re-render → refire → "Maximum
 * update depth exceeded." Only the stable URL primitives gate the callbacks.
 *
 * @param {object} a
 * @param {boolean} a.isOpen
 * @param {string} a.listUrl
 * @param {(data:object)=>Array<{id:string,name:string}>} a.extractItems
 * @param {(data:object)=>(string|null)} [a.extractCurrent]
 * @param {string} a.selectUrl
 * @param {(id:string)=>object} a.buildSelectBody
 * @param {()=>Promise<any>} [a.onDone]
 * @param {()=>void} a.onClose
 */
export function useGatePicker({
  isOpen, listUrl, listBody, extractItems, extractCurrent,
  selectUrl, buildSelectBody, onDone, onClose,
}) {
  const [items, setItems] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const inFlightRef = useRef(false);

  // Latest config, read at call time — keeps load/submit stable across renders.
  const cfg = useRef(null);
  cfg.current = { extractItems, extractCurrent, buildSelectBody, onDone, onClose, listBody };

  const load = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setFetchError(null);
    try {
      const body = cfg.current.listBody;
      const res = await fetch(listUrl, {
        method: "POST",
        ...(body
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
          : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      const list = cfg.current.extractItems(data) || [];
      const cur = cfg.current.extractCurrent ? cfg.current.extractCurrent(data) : null;
      setItems(list);
      setCurrentId(cur);
      setSelectedId((prev) => (prev && list.some((i) => i.id === prev) ? prev : cur));
    } catch (err) {
      setFetchError(err?.message || "Couldn't load options");
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [listUrl]);

  useEffect(() => {
    if (!isOpen) return;
    setItems([]);
    setSelectedId(null);
    setSubmitError(null);
    load();
  }, [isOpen, load]);

  const submit = useCallback(async () => {
    if (!selectedId || submitting || loading) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch(selectUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg.current.buildSelectBody(selectedId)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      await cfg.current.onDone?.();
      cfg.current.onClose();
    } catch (err) {
      setSubmitError(err?.message || "Couldn't save selection");
      setSubmitting(false);
    }
  }, [selectedId, submitting, loading, selectUrl]);

  return {
    items, currentId, loading, fetchError,
    selectedId, setSelectedId, submitting, submitError, submit, retry: load,
  };
}
