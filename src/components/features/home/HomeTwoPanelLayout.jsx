"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CHAT_MIN_RATIO = 0.25;
const CHAT_MAX_RATIO = 0.75;
const CHAT_DEFAULT_RATIO = 0.5; // 50/50 split
const WORKSPACE_MIN_WIDTH = 220; // Min width to fit thumbnail strip (80px thumbs + padding)

/**
 * Home layout: 2-panel (assets | chat) or 3-panel (assets | canvas | chat) when workspace has images.
 * In 3-panel mode, the chat width is draggable. When workspace shows, default is smallest workspace (max chat).
 */
export default function HomeTwoPanelLayout({ leftPanel, middlePanel, rightPanel, showMiddle = false }) {
  const [chatRatio, setChatRatio] = useState(() =>
    showMiddle ? CHAT_MAX_RATIO : CHAT_DEFAULT_RATIO
  );
  const prevShowMiddle = useRef(showMiddle);

  useEffect(() => {
    if (showMiddle && !prevShowMiddle.current) {
      setChatRatio(CHAT_MAX_RATIO); // Smallest workspace width, chat takes the rest
    }
    prevShowMiddle.current = showMiddle;
  }, [showMiddle]);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startRatio = useRef(CHAT_DEFAULT_RATIO);
  const splitRef = useRef(null);

  const handleDragStart = useCallback(
    (e) => {
      if (!showMiddle) return;
      isDragging.current = true;
      startX.current = e.clientX;
      startRatio.current = chatRatio;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [showMiddle, chatRatio]
  );

  useEffect(() => {
    if (!showMiddle) return;

    const handleMove = (e) => {
      if (!isDragging.current || !splitRef.current) return;
      const splitWidth = splitRef.current.offsetWidth;
      if (splitWidth <= 0) return;
      const delta = startX.current - e.clientX; // drag left = increase chat
      const deltaRatio = delta / splitWidth;
      const next = Math.min(
        CHAT_MAX_RATIO,
        Math.max(CHAT_MIN_RATIO, startRatio.current + deltaRatio)
      );
      setChatRatio(next);
    };

    const handleEnd = () => {
      isDragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleEnd);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleEnd);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [showMiddle]);

  return (
    <div className="flex-1 min-h-0 flex gap-4 p-4 overflow-hidden">
      <div className="hidden md:flex shrink-0 h-full min-h-0">{leftPanel}</div>
      <div
        ref={splitRef}
        className="flex flex-1 min-w-0 min-h-0 gap-0 overflow-hidden"
      >
        {showMiddle && middlePanel && (
          <>
            <div
              className="flex-1 min-h-0"
              style={{
                flex: `${1 - chatRatio} 1 0`,
                minWidth: WORKSPACE_MIN_WIDTH,
              }}
            >
              {middlePanel}
            </div>
            <button
              type="button"
              aria-label="Resize chat panel"
              className="shrink-0 w-1 mx-1 self-stretch rounded-full hover:bg-slate/30 focus:bg-slate/30 focus:outline-none cursor-col-resize touch-none"
              onMouseDown={handleDragStart}
            />
          </>
        )}
        <div
          className="flex flex-col overflow-hidden min-h-0 flex-1 min-w-0"
          style={showMiddle ? { flex: `${chatRatio} 1 0`, minWidth: 0 } : undefined}
        >
          {rightPanel}
        </div>
      </div>
    </div>
  );
}
