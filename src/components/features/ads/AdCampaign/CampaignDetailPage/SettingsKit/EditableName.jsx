"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A name you change by clicking it.
 *
 * ⚠️ THE PENCIL IN THE TREE STAYS. That dialog does three things — rename, move
 * an ad to another ad set, delete — and this does one. Clicking the name is what
 * someone tries first; making them find a pencil on a different surface to fix a
 * typo is the kind of small tax that adds up across a build.
 *
 * ⚠️ CLEARING IT IS A REAL ANSWER, NOT AN EMPTY FIELD. An ad set's name follows
 * its audience and an ad's follows its angle unless someone overrides it, so the
 * automatic name is the placeholder: empty the field and the name goes back to
 * following the thing it describes. The caller decides what "" means (see
 * overrideFor) — this only reports the text.
 *
 * ⚠️ THE DOTTED UNDERLINE IS THE ONLY RESTING HINT. A title has no room for a
 * box or a pencil, and without some mark a renamable name and a fixed one read
 * the same until hovered.
 *
 * Enter or blur saves, Escape puts it back. A failed save keeps the field open
 * with the reason, because a field that closed over an unchanged name reads as a
 * rename that worked.
 */
export default function EditableName({
  value,
  // ⚠️ WHAT IT SHOWS CAN DIFFER FROM WHAT IT EDITS. An ad with nothing in it
  // reads "Not built yet", and without this the field would open on those words
  // and store them as the ad's name the moment anyone pressed Enter.
  display = null,
  placeholder = "",
  onSave = null,
  disabled = false,
  className = "",
  title = "Click to rename",
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  // The name can change under us while the field is closed (Blot renames an ad
  // set when its audience changes); while it is open the typing wins.
  useEffect(() => { if (!editing) setText(value); }, [value, editing]);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const shown = display ?? value;

  if (disabled || !onSave) return <span className={className}>{shown}</span>;

  async function commit() {
    if (busy) return;
    const next = text.trim();
    if (next === (value || "").trim()) { setEditing(false); setError(null); return; }
    setBusy(true);
    try {
      await onSave(next);
      setEditing(false);
      setError(null);
    } catch (err) {
      setError(err?.message || "Couldn't save that name. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        title={title}
        onClick={() => setEditing(true)}
        className={`-mx-1 max-w-full cursor-text truncate rounded px-1 text-left underline decoration-slate/40 decoration-dotted underline-offset-4 transition-colors hover:bg-slate/10 hover:decoration-plum focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${className}`}
      >
        {shown}
      </button>
    );
  }

  return (
    <span className="block">
      <input
        ref={inputRef}
        value={text}
        disabled={busy}
        placeholder={placeholder}
        aria-label={title}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape") { setText(value); setError(null); setEditing(false); }
        }}
        className={`-mx-1 w-full rounded border border-plum/40 bg-card px-1 text-left focus:outline-none focus:ring-2 focus:ring-plum/30 disabled:opacity-60 ${className}`}
      />
      {error && <span className="mt-1 block text-[12px] text-apricot-deep">{error}</span>}
    </span>
  );
}
