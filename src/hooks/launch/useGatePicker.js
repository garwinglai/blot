"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared fetch/select state for the launch-review pickers (Facebook page, ad
 * account) — the same shape PixelGate hand-rolls, factored out so each gate only
 * declares its endpoints. On open it POSTs `listUrl`, pre-selects the current
 * pin, and `submit()` POSTs `selectUrl` then awaits the caller's `onDone` (SWR
 * refresh) and closes.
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
  isOpen, listUrl, extractItems, extractCurrent = () => null,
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

  const load = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch(listUrl, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      const list = extractItems(data) || [];
      const cur = extractCurrent(data);
      setItems(list);
      setCurrentId(cur);
      setSelectedId((prev) => (prev && list.some((i) => i.id === prev) ? prev : cur));
    } catch (err) {
      setFetchError(err?.message || "Couldn't load options");
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [listUrl, extractItems, extractCurrent]);

  useEffect(() => {
    if (!isOpen) return;
    setItems([]); setSelectedId(null); setSubmitError(null);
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
        body: JSON.stringify(buildSelectBody(selectedId)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      await onDone?.();
      onClose();
    } catch (err) {
      setSubmitError(err?.message || "Couldn't save selection");
      setSubmitting(false);
    }
  }, [selectedId, submitting, loading, selectUrl, buildSelectBody, onDone, onClose]);

  return {
    items, currentId, loading, fetchError,
    selectedId, setSelectedId, submitting, submitError, submit, retry: load,
  };
}
