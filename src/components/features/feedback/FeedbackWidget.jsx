"use client";

import { useState, useEffect } from "react";
import FeedbackModal from "./FeedbackModal";
import { NotificationBell } from "@/components/features/platform/NotificationBell";
import { initConsoleCapture } from "@/lib/utils/consoleCapture";

export default function FeedbackWidget() {
  const [modalType, setModalType] = useState(null);

  useEffect(() => {
    initConsoleCapture();
  }, []);

  return (
    <>
      {/* z-[90] keeps the whole dock — and the notification dropdown that opens
          from it — above the sidebar (z-[70]) and panels, so an open alerts list
          is never clipped behind them. */}
      <div className="fixed bottom-6 left-6 z-[90] flex flex-col items-center gap-3">
        {/* Notifications — same circular shape as note / bug so the three read
            as one bottom-left dock. Dropdown opens up-and-right to stay onscreen. */}
        <NotificationBell variant="circle" />

        {/* Leave a note */}
        <button
          onClick={() => setModalType("note")}
          className="group relative w-10 h-10 rounded-full bg-paper border border-silver/40
                     shadow-md flex items-center justify-center
                     text-slate hover:text-plum hover:border-plum/40
                     hover:-translate-y-0.5 hover:shadow-lg
                     transition-all duration-200"
          aria-label="Leave a note"
        >
          <span className="text-base font-semibold select-none">?</span>
          <span
            className="absolute left-full ml-3 top-1/2 -translate-y-1/2
                       whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium
                       bg-coal text-cream shadow-lg
                       opacity-0 pointer-events-none
                       group-hover:opacity-100
                       transition-opacity duration-150"
          >
            Leave a note
          </span>
        </button>

        {/* Report a bug */}
        <button
          onClick={() => setModalType("bug")}
          className="group relative w-10 h-10 rounded-full bg-paper border border-silver/40
                     shadow-md flex items-center justify-center
                     text-slate hover:text-apricot hover:border-apricot/40
                     hover:-translate-y-0.5 hover:shadow-lg
                     transition-all duration-200"
          aria-label="Report a bug"
        >
          <span className="text-base font-semibold select-none">!</span>
          <span
            className="absolute left-full ml-3 top-1/2 -translate-y-1/2
                       whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium
                       bg-coal text-cream shadow-lg
                       opacity-0 pointer-events-none
                       group-hover:opacity-100
                       transition-opacity duration-150"
          >
            Report a bug
          </span>
        </button>
      </div>

      <FeedbackModal
        isOpen={modalType !== null}
        onClose={() => setModalType(null)}
        type={modalType || "bug"}
      />
    </>
  );
}
