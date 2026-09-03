"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { nextContactState } from "@/lib/admin/prospects/contactState";

/**
 * Local row state with optimistic outreach ticks.
 *
 * ⚠️ THE OPTIMISTIC GUESS REUSES THE SERVER'S OWN RULE. nextContactState is
 * pure and imported by both sides, so "ticking LinkedIn also ticks Contacted"
 * cannot drift between what the checkbox shows and what the database stores —
 * which is exactly the bug you get from re-implementing the rule in the UI.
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
      // ⚠️ ROLL BACK ON FAILURE. A tick that silently did not save is worse than
      // no tick at all — you would skip that business believing you had messaged it.
      setRows((prev) => prev.map((r) => (r.page_id === pageId ? before : r)));
      setError(`Could not save that tick: ${err.message}`);
    } finally {
      mark(pageId, false);
    }
  }, [rows, mark]);

  return { rows, toggle, pending, error };
}
