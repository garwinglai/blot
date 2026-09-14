"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { nextContactState } from "@/lib/admin/prospects/contactState";

/**
 * Local row state with optimistic outreach ticks.
 *
 * The optimistic guess uses nextContactState, the same pure rule the server
 * uses, so the checkbox and the database cannot drift.
 */
export function useContacts(serverRows) {
  const [rows, setRows] = useState(serverRows);
  const [pending, setPending] = useState(() => new Set());
  const [error, setError] = useState(null);

  // A fresh server read (list switch, sweep finished) replaces local state.
  useEffect(() => { setRows(serverRows); }, [serverRows]);

  const mark = useRef((id, on) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    })).current;

  const toggle = useCallback(async (pageId, field, value) => {
    setError(null);
    const before = rows.find((r) => r.page_id === pageId);
    if (!before) return;
    const guess = nextContactState(before, field, value);
    setRows((prev) => prev.map((r) => (r.page_id === pageId ? { ...r, ...guess } : r)));
    mark(pageId, true);

    try {
      const res = await fetch("/api/admin/prospects/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId, field, value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Failed (${res.status})`);
      // Reconcile against what was actually stored, not the guess.
      setRows((prev) => prev.map((r) => (r.page_id === pageId ? { ...r, ...json.contact } : r)));
    } catch (err) {
      // Roll back on failure. An unsaved tick would make you skip a business you
      // never messaged.
      setRows((prev) => prev.map((r) => (r.page_id === pageId ? before : r)));
      setError(`Could not save that tick: ${err.message}`);
    } finally {
      mark(pageId, false);
    }
  }, [rows, mark]);

  return { rows, toggle, pending, error };
}
