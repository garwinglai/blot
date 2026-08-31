"use client";

import { useEffect, useRef, useState } from "react";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import FeedbackModal from "./FeedbackModal";
import FeedbackMenu from "./FeedbackMenu";
import DockButton from "@/components/features/platform/Dock/DockButton";
import { RAIL_CARD, DOCK_WIDTH_PX } from "@/components/features/platform/railCard";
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
          clipped behind them. Docked to the same left edge as the nav cards, so
          the three still read as one rail, but narrower than them: these rows
          are icon-only and don't need a label's width (see DOCK_WIDTH_PX).
          overflow stays visible: the dropdowns open out of this card. */}
      <div
        style={{ width: DOCK_WIDTH_PX }}
        className={`fixed bottom-6 left-0 z-[90] flex flex-col gap-0.5 py-1.5 px-1.5 ${RAIL_CARD}`}
      >
        {/* Notifications — dropdown opens up-and-right to stay onscreen. */}
        <NotificationBell variant="dock" />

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
