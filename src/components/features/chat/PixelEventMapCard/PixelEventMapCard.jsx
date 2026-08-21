"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import TargetPicker from "./TargetPicker";
import IgnoreWarningModal from "./IgnoreWarningModal";
import { labelForTarget } from "./eventTargets";
import { buildMapConfirmText } from "./mapPromptText";

/**
 * "What do your pixel's events mean?" — asked once per pixel, in chat.
 *
 * ⚠️ NOTHING IS PRE-SELECTED. Blot could read these names and guess, and it
 * would be wrong: a live pixel fires "Lead | Try Free" 30 times and every one is
 * a button click, with the account only existing after OAuth finishes. A
 * pre-filled guess gets accepted — that is what pre-filling is for — so a wrong
 * one is indistinguishable from a right one until the budget is spent. The owner
 * answers from scratch.
 *
 * Loads its own data (GET) rather than taking it through tool JSON: counts must
 * be current when someone scrolls back to a card from earlier in the thread.
 *
 * onConfirm(text) sends a follow-up user message so Blot resumes with the answer.
 */
export default function PixelEventMapCard({ onConfirm, disabled }) {
  const [data, setData] = useState(null);
  const [entries, setEntries] = useState({});
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [error, setError] = useState(null);
  const [settled, setSettled] = useState(null);   // "saved" | "skipped"

  useEffect(() => {
    let alive = true;
    fetch("/api/integrations/meta/pixel-event-map")
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setData(d);
        setEntries(d?.stored?.entries || {});
        setActive(d?.needs_mapping?.[0]?.name || null);
      })
      .catch(() => alive && setError("Could not load your pixel events."));
    return () => { alive = false; };
  }, []);

  const needed = data?.needs_mapping || [];
  const allMapped = needed.length > 0 && needed.every((e) => entries[e.name]);

  async function save({ ignore }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/pixel-event-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: data.pixel_id, ...(ignore ? { ignore: true } : { entries }) }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Could not save");
      setSettled(ignore ? "skipped" : "saved");
      setWarnOpen(false);
      onConfirm?.(buildMapConfirmText({ ignore, entries, needed }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <p className="mt-3 text-[12px] text-apricot">{error}</p>;
  if (!data) return <p className="mt-3 text-[12px] text-slate/70">Reading your pixel…</p>;
  // Nothing ambiguous, the read failed, or no pixel — say nothing rather than
  // render an empty card. null events means UNKNOWN, never "fired nothing".
  if (!needed.length || data.state === "unknown") return null;

  const locked = !!settled || disabled;

  return (
    // A stronger border and a soft lift so the card reads as a THING TO DO
    // rather than another paragraph. It sits on the same paper as the chat, so
    // a hairline border alone let it dissolve into the message above it.
    <div className="mt-3 overflow-hidden rounded-lg border border-ink/20 bg-paper shadow-[0_1px_3px_rgba(15,23,42,0.08)]">
      <div className="border-b border-ink/10 bg-ink/[0.02] px-3 py-2.5">
        <p className="text-[13px] font-semibold text-ink">What do your pixel events mean?</p>
        {/* Fixed copy, not written by Blot. Most people have never looked at
            their own pixel, so this says what happened and what to do — the two
            things the card cannot assume they already know. */}
        <p className="mt-0.5 text-[12px] leading-snug text-slate">
          We found a few events being recorded on your pixel. Map each one so I can use your data
          the right way.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-ink/10">
        <div className="max-h-[22rem] overflow-y-auto p-2">
          {needed.map((e) => {
            const answer = entries[e.name];
            return (
              <button
                key={e.name}
                type="button"
                disabled={locked}
                onClick={() => setActive(e.name)}
                className={`mb-1 w-full rounded-md border px-2.5 py-2 text-left transition-colors disabled:opacity-60 ${
                  active === e.name ? "border-plum bg-plum/5" : "border-transparent hover:border-ink/15"
                }`}
              >
                <span className="flex items-start gap-1.5">
                  {answer
                    ? <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
                    : <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-ink/25" />}
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[12px] text-ink">{e.name}</span>
                    <span className="block text-[11px] text-slate/70">
                      {e.count} in 28 days
                      {answer ? ` · ${labelForTarget(answer)}` : ""}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <TargetPicker
          eventName={active}
          value={entries[active]}
          disabled={locked}
          onPick={(target) => setEntries((prev) => ({ ...prev, [active]: target }))}
        />
      </div>

      {error && <p className="px-3 pb-1 text-[12px] text-apricot">{error}</p>}

      <div className="flex items-center justify-between gap-2 border-t border-ink/10 px-3 py-2.5">
        <span className="text-[12px] text-slate/70">
          {settled === "saved" ? "Saved."
            : settled === "skipped" ? "Mapping skipped."
              : `${needed.filter((e) => entries[e.name]).length} of ${needed.length} answered`}
        </span>
        {!settled && (
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWarnOpen(true)}
              disabled={busy || locked}
              className="text-[12px] text-slate transition-colors hover:text-ink disabled:opacity-50"
            >
              Skip mapping
            </button>
            <button
              type="button"
              onClick={() => save({ ignore: false })}
              disabled={!allMapped || busy || locked}
              className="rounded-md bg-plum px-3 py-1.5 text-[12px] font-medium text-cream transition-colors hover:bg-plum/90 disabled:bg-slate/30"
            >
              {busy ? "Saving" : "Save"}
            </button>
          </span>
        )}
      </div>

      <IgnoreWarningModal
        open={warnOpen}
        busy={busy}
        onCancel={() => setWarnOpen(false)}
        onConfirm={() => save({ ignore: true })}
      />
    </div>
  );
}
