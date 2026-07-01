"use client";

import { useState, useEffect, useRef } from "react";
import { PaintBrushIcon } from "@heroicons/react/24/outline";

const RECENTS_KEY = "blot:recentColors";
const MAX_RECENTS = 10;

function loadRecents() {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    return Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Pen-color control: a button showing the current color, which opens a popover
 * with a full color picker and the user's recently picked colors. Recents are
 * shared across the app (localStorage) so a color you used once is one click
 * away everywhere. Self-contained primitive — value in/out is a hex string.
 */
export default function ColorPopover({ value = "#1a1a1a", onChange }) {
  const [open, setOpen] = useState(false);
  const [recents, setRecents] = useState([]);
  const ref = useRef(null);

  useEffect(() => {
    setRecents(loadRecents());
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const commit = (color) => {
    onChange?.(color);
    setRecents((prev) => {
      const next = [color, ...prev.filter((c) => c.toLowerCase() !== color.toLowerCase())].slice(0, MAX_RECENTS);
      try {
        localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable — keep recents in memory only */
      }
      return next;
    });
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Text color"
        aria-label="Text color"
        className="relative flex flex-col items-center justify-center w-7 h-7 rounded hover:bg-slate/10 transition-colors"
      >
        <PaintBrushIcon className="w-4 h-4 text-slate" />
        <span className="absolute bottom-0.5 w-4 h-[3px] rounded border border-slate/20" style={{ backgroundColor: value }} />
      </button>

      {open && (
        <div className="absolute left-full top-0 ml-1 z-50 w-44 bg-paper border border-slate/20 rounded-lg shadow-lg p-2">
          <input
            type="color"
            value={value}
            onChange={(e) => commit(e.target.value)}
            className="w-full h-9 rounded cursor-pointer border border-slate/15 bg-paper p-0.5"
          />
          {recents.length > 0 && (
            <>
              <p className="text-[11px] text-slate/60 mt-2 mb-1">Recent</p>
              <div className="flex flex-wrap gap-1">
                {recents.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => commit(c)}
                    title={c}
                    className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 ${
                      c.toLowerCase() === value.toLowerCase() ? "border-plum scale-110" : "border-slate/30"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
