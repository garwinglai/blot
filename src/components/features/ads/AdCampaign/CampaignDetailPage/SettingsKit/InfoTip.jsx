"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * The explanation a field used to wear on its sleeve, folded behind an "i".
 *
 * ⚠️ THE PAGE READS AS A FORM AGAIN BECAUSE THE PROSE IS GONE FROM IT. Every
 * field carried a line of help and often a second line of Blot's reasoning, so
 * four settings filled a screen and the controls were the smallest thing on it.
 * The writing was good and still true — it is here, one click away, for the
 * reader who wants it and out of the way of the one who does not.
 *
 * Click, not hover: hover tooltips cannot be read on a touch screen and vanish
 * when you move toward them.
 */
export default function InfoTip({ label, children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label ? `About ${label}` : "More information"}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-semibold leading-none transition-colors ${
          open ? "border-plum bg-plum text-on-plum" : "border-silver text-slate hover:border-plum hover:text-plum"
        }`}
      >
        i
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className="absolute left-0 top-6 z-30 w-[280px] rounded-lg border border-silver bg-card p-3 text-[12.5px] leading-relaxed text-slate shadow-lg"
        >
          {/* A notch in the brand's own card colour, so the note reads as part of
              the page rather than an operating-system tooltip. */}
          <span className="absolute -top-[5px] left-2 h-2 w-2 rotate-45 border-l border-t border-silver bg-card" />
          <span className="relative block">{children}</span>
        </span>
      )}
    </span>
  );
}
