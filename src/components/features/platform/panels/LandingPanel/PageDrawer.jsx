"use client";

import { useEffect, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@/components/ui";
import PageViewer from "./PageViewer";

/**
 * The whole page, on demand: how it reads end to end, and how far down the offer appears.
 *
 * The toggle offers only what exists. `devices` comes from what the audit stored, and one device
 * means no toggle, so there is never a tab that loads nothing.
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
      {/* Covers the whole panel at full height. The page is many screens tall, and how far down
          something sits is what this view is for. */}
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
          <IconButton icon={XMarkIcon} label="Close the page view" onClick={onClose} className="-mr-1.5" />
        </header>

        {/* Keyed on the viewport so switching device remounts. A stale measured width from the
          other render would misplace the band on the first frame. */}
        <div className="flex-1 min-h-0 p-3">
          <PageViewer key={viewport} auditId={auditId} viewport={viewport} activeSection={activeSection} />
        </div>
      </div>
    </>
  );
}
