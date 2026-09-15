"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import EventList from "./EventList";
import EventDrawer from "./EventDrawer";
import MapFooter from "./MapFooter";
import IgnoreWarningModal from "./IgnoreWarningModal";
import { buildMapConfirmText } from "./mapPromptText";

/** Room for the drawer's choices, however few events sit behind it. */
const DRAWER_MIN_HEIGHT = 352;
/** Long enough to see the choice land before the drawer closes. */
const CLOSE_AFTER_PICK_MS = 180;

/**
 * "What do your pixel's events mean?" — asked once per pixel, in chat.
 *
 * The card lists the events, and each one is answered in its own drawer. Seeing every
 * event first, then one question at a time, is easier to follow than a list and a
 * picker side by side.
 *
 * ⚠️ Nothing is pre-selected. Event names lie (a "Lead" event can fire on a
 * button click), and a pre-filled guess gets accepted, so a wrong one looks
 * right until the budget is spent. The owner answers from scratch.
 *
 * Loads its own data (GET) rather than taking it through tool JSON: counts must
 * be current when someone scrolls back to a card from earlier in the thread.
 *
 * onConfirm(text) sends a follow-up user message so Blot resumes with the answer.
 */
export default function PixelEventMapCard({ onConfirm, disabled }) {
  const [data, setData] = useState(null);
  const [entries, setEntries] = useState({});
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [error, setError] = useState(null);
  const [settled, setSettled] = useState(null);   // "saved" | "skipped"
  const openedFrom = useRef(null);
  const reduceMotion = useReducedMotion();
  const transition = reduceMotion ? { duration: 0 } : { type: "tween", duration: 0.26, ease: [0.32, 0.72, 0, 1] };

  useEffect(() => {
    let alive = true;
    fetch("/api/integrations/meta/pixel-event-map")
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setData(d);
        setEntries(d?.stored?.entries || {});
      })
      .catch(() => alive && setError("Could not load your pixel events."));
    return () => { alive = false; };
  }, []);

  const needed = data?.needs_mapping || [];
  const locked = !!settled || disabled;
  const event = !locked && needed.find((e) => e.name === open);

  function openEvent(name, row) {
    openedFrom.current = row;
    setOpen(name);
  }

  function close() {
    setOpen(null);
    requestAnimationFrame(() => openedFrom.current?.focus({ preventScroll: true }));
  }

  function pick(target) {
    setEntries((prev) => ({ ...prev, [open]: target }));
    setTimeout(close, reduceMotion ? 0 : CLOSE_AFTER_PICK_MS);
  }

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
  if (!data) return <p className="mt-3 text-[12px] text-slate">Reading your pixel…</p>;
  // Nothing ambiguous, the read failed, or no pixel — say nothing rather than
  // render an empty card. null events means UNKNOWN, never "fired nothing".
  if (!needed.length || data.state === "unknown") return null;

  return (
    // A stronger border and a soft lift so the card reads as a thing to do,
    // not another paragraph on the same paper as the chat.
    <div className="mt-3 overflow-hidden rounded-lg border border-ink/20 bg-paper shadow-[0_1px_3px_rgba(15,23,42,0.08)]">
      <div className="border-b border-ink/10 bg-ink/[0.02] px-3 py-2.5">
        <p className="text-[13px] font-semibold text-ink">What do your pixel events mean?</p>
        {/* Fixed copy, not written by Blot. */}
        <p className="mt-0.5 text-[12px] leading-snug text-slate">
          I found a few events on your pixel. Map each so I know what they are for.
        </p>
      </div>

      <div
        className="relative overflow-hidden transition-[min-height] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
        style={{ minHeight: event ? DRAWER_MIN_HEIGHT : 0 }}
      >
        <EventList events={needed} entries={entries} locked={locked} hidden={Boolean(event)} onOpen={openEvent} />
        <AnimatePresence>
          {event && (
            // ⚠️ `black`, not `ink`, for the dimming layer: ink flips to near-white in dark mode.
            <motion.div
              key="scrim"
              aria-hidden="true"
              className="absolute inset-0 bg-black/10"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={transition}
              onClick={close}
            />
          )}
          {event && (
            <EventDrawer key="drawer" event={event} value={entries[event.name]} onPick={pick} onClose={close} transition={transition} />
          )}
        </AnimatePresence>
      </div>

      {error && <p className="px-3 pb-1 text-[12px] text-apricot">{error}</p>}

      <MapFooter
        settled={settled}
        answered={needed.filter((e) => entries[e.name]).length}
        total={needed.length}
        busy={busy}
        locked={locked || Boolean(event)}
        canSave={needed.every((e) => entries[e.name])}
        onSkip={() => setWarnOpen(true)}
        onSave={() => save({ ignore: false })}
      />

      <IgnoreWarningModal
        open={warnOpen}
        busy={busy}
        onCancel={() => setWarnOpen(false)}
        onConfirm={() => save({ ignore: true })}
      />
    </div>
  );
}
