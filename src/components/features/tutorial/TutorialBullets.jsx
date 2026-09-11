"use client";

import { useEffect, useRef, useState } from "react";

/**
 * How long between rows arriving.
 *
 * ⚠️ ROWS, NOT CHARACTERS, AND THE DISTINCTION IS THE WHOLE DESIGN. Typing a list
 * one letter at a time reads as a rendering fault — the bullet glyph and the
 * indent are structure, and structure that assembles itself letter by letter
 * looks broken rather than written. A row at a time is how a list gets written.
 *
 * Six rows at this pace is about half a second, which is under the prose that
 * follows it and long enough that the list does not simply appear.
 */
const STAGGER_MS = 90;

/**
 * How long a leading "Label:" may be before it stops being a label.
 *
 * ⚠️ A LENGTH GUARD, BECAUSE THE SEPARATOR IS ORDINARY PUNCTUATION. Copy is
 * edited far more often than this file, and the first sentence somebody writes
 * with a mid-sentence colon would otherwise render half of itself in bold. The
 * longest real label in the script is "Average order value (AOV)" at 25.
 */
const MAX_LABEL = 30;

/** Split "Price: what you charge" into its label and the rest. */
function split(text) {
  const at = text.indexOf(":");
  if (at <= 0 || at > MAX_LABEL) return [null, text];
  return [text.slice(0, at), text.slice(at + 1)];
}

/**
 * Blot's bulleted lists, where the leading word names the thing being described.
 *
 * ⚠️ WEIGHT, NOT COLOUR OR SIZE. These lists answer "what is this field" and
 * "what is this panel", so the reader scans the labels first and reads the body
 * only for the one they care about — which needs the labels findable, not loud.
 * A second colour would make a six-row menu look like six links, and every one
 * of these rows is prose.
 */
export default function TutorialBullets({ items, animate = false, onDone }) {
  // How many rows have arrived. Everything at once when the block is not being
  // typed — a reload replays the walkthrough, it does not perform it again.
  const [shown, setShown] = useState(() => (animate ? 0 : items.length));

  /**
   * ⚠️ THE COUNT, NOT THE ARRAY. Same rule as TypewriterLines: a caller that
   * rebuilds its bullet list inline hands back a new reference every render, and
   * with the array in the dependency list each one cleared the pending stagger
   * timeout. The list would stop part-way and never report finished, which stalls
   * the whole step.
   */
  useEffect(() => {
    if (shown >= items.length) return undefined;
    const id = setTimeout(() => setShown((n) => n + 1), STAGGER_MS);
    return () => clearTimeout(id);
  }, [shown, items.length]);

  // Reported once. The step block chains the prose below this list off it, so a
  // second call would restart the tail mid-sentence.
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current || shown < items.length) return;
    doneRef.current = true;
    onDone?.();
  }, [shown, items.length, onDone]);

  return (
    <ul className="my-2.5 space-y-1">
      {items.slice(0, shown).map((text) => {
        const [label, rest] = split(text);
        return (
          <li key={text} className="flex gap-2 text-[14px] leading-relaxed text-ink">
            <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-slate" aria-hidden="true" />
            <span>
              {label && <strong className="font-medium">{label}:</strong>}
              {rest}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
