"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import BlotMark from "@/components/ui/BlotMark";

/** Enough to improve: a few real words, not a fragment. Below this there is nothing to work with. */
export const canImprove = (text) => {
  const t = String(text || "").trim();
  return t.length >= 12 && t.split(/\s+/).length >= 3;
};

/**
 * Blot rewrites the line into better ad material (POST /api/brand-kit/facts/improve). Only shows
 * once there is a proper line to work from. The drawer keeps the owner's version for Undo, since
 * an improvement is a suggestion, not a verdict.
 */
export default function ImproveButton({ kind, text, onImproved, disabled = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!canImprove(text)) return null;

  const improve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/brand-kit/facts/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, text: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.text) throw new Error(data.error || "Blot could not improve this one. Try again.");
      onImproved(data.text, data.note || null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button variant="plum-soft" size="xs" onClick={improve} loading={busy} disabled={disabled || busy}>
        {!busy && <BlotMark size={13} />}
        {busy ? "Improving" : "Improve with AI"}
      </Button>
      {error && <p className="text-right text-xs text-apricot-deep">{error}</p>}
    </div>
  );
}
