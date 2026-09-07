"use client";

import { useCallback, useRef, useState } from "react";
import Numpad from "./Numpad";

/**
 * A number field that opens a {@link Numpad} while it has focus.
 *
 * The caller owns the chrome around it — a bordered field in a modal, a
 * borderless cell in a table row — and this owns the two things both need to
 * agree on: what counts as a valid value, and the pad.
 *
 * The pad hangs off the input itself, so no wrapper ref has to be threaded
 * through; both the keyboard and the pad's keys land in `write`, which is why
 * "1000" can't be typed into a field capped at 100 either way.
 *
 * @param {string} value — raw string, e.g. "12.50" (not a number: a half-typed
 *   "12." is a legitimate state and a number can't hold it)
 * @param {function} onChange — handed the sanitized next string
 * @param {function} [onCommit] — on blur, for formatting the parked value
 * @param {function} [format] — how the value reads while unfocused
 * @param {boolean} [decimal=true] — false for whole numbers (margin)
 * @param {number} [max] — a ceiling the value can never be typed past
 */
export default function NumpadInput({
  value = "",
  onChange,
  onCommit,
  format,
  decimal = true,
  max = null,
  className = "",
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);

  const write = useCallback(
    (raw) => {
      let next = decimal ? String(raw).replace(/[^0-9.]/g, "") : String(raw).replace(/[^0-9]/g, "");
      // One decimal point only — a second one is dropped rather than rejecting
      // the whole keystroke.
      const dot = next.indexOf(".");
      if (dot !== -1) next = next.slice(0, dot + 1) + next.slice(dot + 1).replace(/\./g, "");
      // "05" is what a pad produces if a leading zero survives; "0." must not.
      if (next.length > 1 && next[0] === "0" && next[1] !== ".") next = next.replace(/^0+/, "");
      if (max != null && next !== "" && parseFloat(next) > max) return;
      onChange(next);
    },
    [decimal, max, onChange],
  );

  // Blur rather than just closing the pad, so the field's own onBlur runs and
  // the parked value gets formatted — the pad's Done and a click outside end
  // the edit exactly the way tabbing away does.
  const close = useCallback(() => inputRef.current?.blur(), []);

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={!focused && format ? format(value) : value}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onCommit?.();
        }}
        onChange={(e) => write(e.target.value)}
        className={className}
        {...rest}
      />
      <Numpad
        open={focused}
        anchorRef={inputRef}
        value={value}
        onChange={write}
        onClose={close}
        decimal={decimal}
      />
    </>
  );
}
