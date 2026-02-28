"use client";

/**
 * Home layout: left (assets, fixed width) + right (chat, flex-1).
 * expandedPanelWidth adds right padding to the chat container when the floating image panel is expanded.
 */
export default function HomeTwoPanelLayout({ leftPanel, rightPanel, expandedPanelWidth = 0 }) {
  return (
    <div className="flex-1 min-h-0 flex gap-4 p-4 overflow-hidden">
      <div className="hidden md:flex shrink-0 h-full min-h-0">{leftPanel}</div>
      <div
        className="flex flex-col overflow-hidden min-h-0 flex-1 min-w-0 transition-[padding] duration-300 ease-in-out"
        style={expandedPanelWidth > 0 ? { paddingRight: expandedPanelWidth } : undefined}
      >
        {rightPanel}
      </div>
    </div>
  );
}
