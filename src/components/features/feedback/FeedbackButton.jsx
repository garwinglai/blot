"use client";

import { useEffect, useRef, useState } from "react";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import FeedbackModal from "./FeedbackModal";
import FeedbackMenu from "./FeedbackMenu";
import RailRow from "@/components/features/platform/AppRail/RailRow";
import { useRailMenu } from "@/components/features/platform/AppRail/RailContext";
import { useClickOutside } from "@/hooks";
import { initConsoleCapture } from "@/lib/utils/consoleCapture";

/**
 * Feedback: one row, then pick note or bug.
 *
 * ⚠️ IT USED TO OWN THE BOTTOM-LEFT DOCK — a fixed card holding this button, the
 * notification bell and the usage meter, floating beside the sidebar at z-[90].
 * That card is gone; the three are rows in the one rail now, and this component
 * is just its own button again. The console capture came with it, because it has
 * to be running before the bug report that reads it is opened.
 */
export default function FeedbackButton() {
  const [modalType, setModalType] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useClickOutside(menuRef, () => setMenuOpen(false));
  useRailMenu("feedback", menuOpen);

  useEffect(() => {
    initConsoleCapture();
  }, []);

  const pick = (type) => {
    setMenuOpen(false);
    setModalType(type);
  };

  return (
    <div ref={menuRef} className={`relative ${menuOpen ? "z-50" : ""}`}>
      <RailRow
        icon={ChatBubbleLeftEllipsisIcon}
        label="Feedback"
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
      />
      {menuOpen && <FeedbackMenu onSelect={pick} />}

      <FeedbackModal
        isOpen={modalType !== null}
        onClose={() => setModalType(null)}
        type={modalType || "bug"}
      />
    </div>
  );
}
