"use client";

/**
 * Two-panel layout for Home: left assets panel + right chat area.
 */
export default function HomeTwoPanelLayout({ leftPanel, rightPanel }) {
  return (
    <div className="flex-1 min-h-0 flex gap-4 p-4 overflow-hidden">
      <div className="hidden md:flex shrink-0 h-full min-h-0">{leftPanel}</div>
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden min-h-0">
        {rightPanel}
      </div>
    </div>
  );
}
