"use client";

/** Home layout: left (assets, fixed width) + optional middle toolbar + right (chat + workspace, flex-1). */
export default function HomeTwoPanelLayout({ leftPanel, middleToolbar, rightPanel }) {
  return (
    <div className="flex-1 min-h-0 flex gap-4 p-4 overflow-hidden">
      <div className="hidden md:flex shrink-0 h-full min-h-0">{leftPanel}</div>
      {middleToolbar && <div className="hidden md:flex shrink-0 self-center">{middleToolbar}</div>}
      <div className="flex overflow-hidden min-h-0 flex-1 min-w-0">
        {rightPanel}
      </div>
    </div>
  );
}
