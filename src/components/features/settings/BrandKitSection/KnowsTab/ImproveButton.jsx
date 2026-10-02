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
 * Blot rewrites the text into what its strategy and ad steps need. Only shows once there is a
 * proper line to work from. The drawer keeps the owner's version for Undo, since an improvement
 * is a suggestion, not a verdict.
 *
 * `body` is what the endpoint takes. `onImproved` gets the whole answer ({ text } for a fact or a
 * Business field, { topic, reason } for an Off-limits rule) plus `note`.
 */
export default function ImproveButton({ endpoint = "/api/brand-kit/facts/improve", body, text, ready, onImproved, disabled = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // An Off-limits rule is often two words ("Competitor names"), so its drawer says when it is ready.
  if (!(ready ?? canImprove(text))) return null;

  const improve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !(data.text || data.topic)) throw new Error(data.error || "Blot could not improve this one. Try again.");
      onImproved(data);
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
