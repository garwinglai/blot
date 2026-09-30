"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PencilIcon } from "@heroicons/react/24/outline";

/**
 * A name you change by clicking it. It is the title of every settings pane (see
 * PaneHeader), so it is set as a title and edited as one.
 *
 * ⚠️ IT WRAPS, IT NEVER TRUNCATES. Campaign and ad set names are long ("Retargeting
 * · US · 25–54 · Sep") and a title cut to "Retargeting · US · 2…" hides exactly the
 * part that tells two ad sets apart. The rail truncates, because it is narrow and
 * carries the full name on hover. The title is where the full name lives.
 *
 * ⚠️ THE FIELD OPENS WHERE THE NAME WAS, AT THE SAME SIZE. Swapping a 17px title for
 * a 12px input box made the page jump and the edit look like a different control.
 * The textarea takes the title's own type and grows with the text, so a long name
 * is fully visible while it is being edited. Enter saves (no line breaks in a
 * name), Escape puts it back, and leaving the field saves — said under it, once.
 *
 * ⚠️ CLEARING IT IS A REAL ANSWER. An ad set's name follows its audience and an
 * ad's its angle unless overridden, so the automatic name is the placeholder, and
 * an empty field goes back to following it. The caller decides what "" means
 * (see overrideFor); this only reports the text.
 *
 * A failed save keeps the field open with the reason, because a field that closed
 * over an unchanged name reads as a rename that worked.
 */
export default function EditableName({
  value,
  // ⚠️ WHAT IT SHOWS CAN DIFFER FROM WHAT IT EDITS. An ad with nothing in it reads
  // "Not built yet", and without this the field would open on those words and
  // store them as the ad's name the moment anyone pressed Enter.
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
  // Grow with the text, so a long name never scrolls out of sight inside the box.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!editing || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [editing, text]);

  const shown = display ?? value;
  // A stand-in ("Not built yet") reads as a state, not as a name.
  const tone = value ? "" : "text-slate font-normal";

  if (disabled || !onSave) return <span className={`break-words ${tone} ${className}`}>{shown}</span>;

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

  const cancel = () => { setText(value); setError(null); setEditing(false); };

  if (!editing) {
    return (
      <button
        type="button"
        title={title}
        onClick={() => setEditing(true)}
        className={`group/name -mx-1.5 inline-flex max-w-full items-start gap-1.5 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-slate/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/40 ${className}`}
      >
        <span className={`min-w-0 break-words ${tone}`}>{shown}</span>
        {/* The one mark that says "this can change". Hidden at rest so a page of
            titles is not a page of pencils; always on where there is no hover. */}
        <PencilIcon
          aria-hidden="true"
          className="mt-[0.3em] h-3.5 w-3.5 shrink-0 text-slate opacity-0 transition-opacity group-hover/name:opacity-100 group-focus-visible/name:opacity-100 [@media(hover:none)]:opacity-100"
        />
      </button>
    );
  }

  return (
    <span className="block">
      <textarea
        ref={inputRef}
        rows={1}
        value={text}
        disabled={busy}
        placeholder={placeholder}
        aria-label={title}
        onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape") cancel();
        }}
        className={`-mx-1.5 block w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-md border border-plum/40 bg-card px-1.5 py-0.5 text-left leading-snug placeholder:font-normal placeholder:text-slate/70 focus:outline-none focus:ring-2 focus:ring-plum/25 disabled:opacity-60 ${className}`}
      />
      <span className="mt-1.5 block text-[11px] font-normal text-slate">
        {busy ? "Saving…" : (
          <>
            Enter to save · Esc to cancel
            {placeholder && <> · Leave it empty to name it automatically</>}
          </>
        )}
      </span>
      {error && <span className="mt-1 block text-[12px] font-normal text-apricot-deep">{error}</span>}
    </span>
  );
}
