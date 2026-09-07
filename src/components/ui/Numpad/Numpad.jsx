"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BackspaceIcon } from "@heroicons/react/24/outline";

/** Fixed size, so the flip-up arithmetic below can be done before it paints. */
const WIDTH = 176;
const HEIGHT = 248;
const EDGE = 8;

/**
 * Where the pad goes, given where its field ended up. It flips above the field
 * when the gap below is smaller than the pad is tall — a product row near the
 * bottom of the panel would otherwise open its pad off the window.
 */
function place(rect, vw, vh) {
  const below = vh - rect.bottom - EDGE;
  const up = below < HEIGHT && rect.top - EDGE > below;
  return {
    left: Math.round(Math.max(EDGE, Math.min(rect.left, vw - WIDTH - EDGE))),
    width: WIDTH,
    ...(up ? { bottom: Math.round(vh - rect.top + 6) } : { top: Math.round(rect.bottom + 6) }),
  };
}

// Keyboard order (7-8-9 on top), because the field it sits under is a number
// field and the thing people compare it to is the numeric keypad.
const DIGITS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"];

/**
 * A number pad that hangs off a field.
 *
 * ⚠️ IT NEVER TAKES FOCUS. `preventDefault` on mousedown is the whole trick: a
 * pad that stole focus would blur the field on its own first key, close itself,
 * and lose the caret. Because focus stays put, the keyboard and the keys write
 * to the same value and the two never disagree.
 *
 * ⚠️ IT IS PORTALLED. The product panel scrolls in both directions, so a pad
 * rendered inline is clipped by the scroll container for exactly the rows near
 * its edges. Position is measured from the anchor and re-measured on scroll.
 *
 * @param {boolean} open — mirrors the field's focus
 * @param {object} anchorRef — ref to the element the pad hangs off
 * @param {string} value — the field's raw string value
 * @param {function} onChange — handed the next raw string; the caller sanitizes
 * @param {function} onClose — Done, Escape, or a click outside
 * @param {boolean} decimal — false for whole-number fields (the "." key greys out)
 */
export default function Numpad({ open, anchorRef, value = "", onChange, onClose, decimal = true }) {
  const [rect, setRect] = useState(null);
  const floatRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) {
      setRect(null);
      return undefined;
    }
    const measure = () => {
      const el = anchorRef?.current;
      if (el) setRect(el.getBoundingClientRect());
    };
    measure();
    // `true` catches scrolls in ancestor containers — in a panel, the ancestor
    // is the only thing that scrolls.
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return undefined;
    // The portal is outside the field, so an outside test has to count both
    // halves of the control as inside.
    const onDown = (e) => {
      if (anchorRef?.current?.contains(e.target)) return;
      if (floatRef.current?.contains(e.target)) return;
      onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape" || e.key === "Enter") onClose?.();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, anchorRef, onClose]);

  if (!open || !rect) return null;

  const press = (key) => {
    if (key === "back") return onChange(value.slice(0, -1));
    if (key === ".") {
      if (!decimal || value.includes(".")) return;
      return onChange(value === "" ? "0." : `${value}.`);
    }
    onChange(value + key);
  };

  return createPortal(
    <div
      ref={floatRef}
      style={place(rect, window.innerWidth, window.innerHeight)}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-[120] rounded-xl border border-silver/60 bg-raised shadow-xl p-1.5"
      role="group"
      aria-label="Number pad"
    >
      <div className="grid grid-cols-3 gap-1">
        {DIGITS.map((d) => (
          <Key key={d} onClick={() => press(d)}>{d}</Key>
        ))}
        <Key onClick={() => press(".")} disabled={!decimal} label="Decimal point">.</Key>
        <Key onClick={() => press("0")}>0</Key>
        <Key onClick={() => press("back")} label="Delete last digit">
          <BackspaceIcon className="w-4 h-4" />
        </Key>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => onChange("")}
          className="h-8 rounded-lg text-[11px] font-medium text-slate hover:text-ink hover:bg-slate/10 transition-colors"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-8 rounded-lg text-[11px] font-medium text-on-plum bg-plum hover:bg-plum/90 transition-colors"
        >
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}

function Key({ children, onClick, disabled = false, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="h-9 flex items-center justify-center rounded-lg text-[14px] text-ink bg-paper border border-silver/40 hover:border-plum/40 hover:bg-plum/5 active:bg-plum/10 disabled:opacity-30 disabled:hover:border-silver/40 disabled:hover:bg-paper transition-colors"
    >
      {children}
    </button>
  );
}
