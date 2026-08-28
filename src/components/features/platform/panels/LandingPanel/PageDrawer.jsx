"use client";

import { useEffect, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import PageViewer from "./PageViewer";

/**
 * The whole page, on demand.
 *
 * ⚠️ ON DEMAND IS THE DESIGN. Findings now carry their own crop, so the full page is no longer the
 * evidence — it is the answer to a different question: how does this read end to end, and how far
 * down does the offer actually appear. Worth opening for; not worth a permanent third of the panel.
 *
 * ⚠️ THE TOGGLE OFFERS ONLY WHAT EXISTS. A desktop tab on an audit with no desktop capture is a tab
 * that loads nothing, and the owner reads that as broken rather than absent — so `devices` comes
 * from what the audit actually stored, and one device means no toggle at all.
 */
export default function PageDrawer({ auditId, devices = [], activeSection = 0, onClose }) {
  const [viewport, setViewport] = useState(devices[0] || "mobile");

  // Esc closes it. A full-screen overlay with only a mouse target is a trap for anyone typing.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      {/**
       * ⚠️ THE WHOLE PANEL, NOT A SLIVER OF IT. A partial drawer sounded right and read wrong: the
       * report underneath went on competing for attention while the picture — the thing you opened
       * — got the smaller half. Looking at the page is its own task, so it gets the whole surface
       * and one obvious way back out.
       *
       * ⚠️ FULL HEIGHT IS NOT NEGOTIABLE EITHER. This draws a whole landing page, eight phone
       * screens tall; a half-height drawer would letterbox it and make the one thing this view
       * exists for — how far down the page something sits — impossible to see.
       */}
      <div className="absolute inset-0 z-30 flex flex-col bg-raised">
        <header className="flex items-center justify-between gap-3 px-3 py-2 border-b border-silver shrink-0">
          {devices.length > 1 ? (
            <div className="flex gap-0.5 rounded-md bg-slate/8 p-0.5">
              {devices.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setViewport(d)}
                  className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    viewport === d ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
                  }`}
                >
                  {d === "desktop" ? "Desktop" : "Phone"}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[12px] font-medium text-slate">
              {viewport === "desktop" ? "On a desktop" : "On a phone"}
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the page view"
            className="p-1 -mr-1 text-slate hover:text-ink transition-colors"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        </header>

        {/* ⚠️ KEYED ON THE VIEWPORT so switching device remounts rather than reusing the last
          render's measured width — the two are different widths, and a stale one puts the band in
          the wrong place on the first frame after a switch. */}
        <div className="flex-1 min-h-0 p-3">
          <PageViewer key={viewport} auditId={auditId} viewport={viewport} activeSection={activeSection} />
        </div>
      </div>
    </>
  );
}
