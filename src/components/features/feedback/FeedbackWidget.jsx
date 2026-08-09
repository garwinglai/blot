"use client";

import { useEffect, useRef, useState } from "react";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import FeedbackModal from "./FeedbackModal";
import FeedbackMenu from "./FeedbackMenu";
import DockButton from "@/components/features/platform/Dock/DockButton";
import { NotificationBell } from "@/components/features/platform/NotificationBell";
import { UsageMeter } from "@/components/features/platform/UsageMeter";
import { useClickOutside } from "@/hooks";
import { initConsoleCapture } from "@/lib/utils/consoleCapture";

export default function FeedbackWidget() {
  const [modalType, setModalType] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useClickOutside(menuRef, () => setMenuOpen(false));

  useEffect(() => {
    initConsoleCapture();
  }, []);

  const pick = (type) => {
    setMenuOpen(false);
    setModalType(type);
  };

  return (
    <>
      {/* z-[90] keeps the whole dock — and the dropdowns that open from it —
          above the sidebar (z-[70]) and panels, so an open list is never
          clipped behind them. */}
      <div className="fixed bottom-6 left-6 z-[90] flex flex-col items-center gap-1.5">
        {/* Notifications — dropdown opens up-and-right to stay onscreen. */}
        <NotificationBell variant="circle" />

        {/* Usage, and challenge progress for anyone running the challenge. */}
        <UsageMeter />

        {/* Feedback — one button, then pick note or bug. */}
        <div ref={menuRef} className={`relative ${menuOpen ? "z-50" : ""}`}>
          <DockButton
            label="Feedback"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
          >
            <ChatBubbleLeftEllipsisIcon className="w-5 h-5" />
          </DockButton>
          {menuOpen && <FeedbackMenu onSelect={pick} />}
        </div>
      </div>

      <FeedbackModal
        isOpen={modalType !== null}
        onClose={() => setModalType(null)}
        type={modalType || "bug"}
      />
    </>
  );
}
