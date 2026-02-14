"use client";

/**
 * Home layout: 2-panel (assets | chat) or 3-panel (assets | canvas | chat) when workspace has images.
 */
export default function HomeTwoPanelLayout({ leftPanel, middlePanel, rightPanel, showMiddle = false }) {
  return (
    <div className="flex-1 min-h-0 flex gap-4 p-4 overflow-hidden">
      <div className="hidden md:flex shrink-0 h-full min-h-0">{leftPanel}</div>
      {showMiddle && middlePanel && (
        <div className="hidden md:flex flex-1 min-w-0 min-h-0">{middlePanel}</div>
      )}
      <div
        className={`flex flex-col overflow-hidden min-h-0 ${showMiddle ? "md:w-[24rem] shrink-0" : "flex-1 min-w-0"}`}
      >
        {rightPanel}
      </div>
    </div>
  );
}
