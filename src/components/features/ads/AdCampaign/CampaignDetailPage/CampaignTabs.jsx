"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DatePresetFilter from "../DatePresetFilter";
import UpdatedStamp from "./UpdatedStamp";

const TABS = [
  { id: "report", label: "Blot's Analysis" },
  { id: "campaign", label: "Meta's Data" },
  // How the campaign is CONFIGURED, read live from Meta. Last because it is the one you
  // open deliberately — the read and the numbers are what an owner comes here for.
  { id: "setup", label: "Campaign Setup" },
];

export default function CampaignTabs({
  activeTab,
  onTabChange,
  datePreset,
  onDatePresetChange,
  startDate,
  rightSlot,
  fetchedAt = null,
  onRefresh = null,
}) {
  // Date range only applies to the raw-data Campaign tab. The Report tab carries
  // its own analyze freshness + reanalyze control.
  const showDatePicker = activeTab === "campaign";

  // Sliding underline: a single plum bar that slides between tabs on click.
  // Tabs have different widths ("Meta's Data" vs "Blot's Analysis"), so we measure
  // the active button's live offset/width and animate the indicator's transform
  // + width to match — fluid left-to-right motion instead of a hard swap.
  //
  // A quiet underline, not a filled pill: the view-mode toggle two rows below
  // already uses bg-plum/15 to say "which of these is selected", and a screen
  // whose job is to show numbers shouldn't spend the accent colour twice.
  const btnRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const el = btnRefs.current[activeTab];
    if (!el) return;
    setPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
  }, [activeTab]);

  // Re-measure on resize so the pill stays aligned if the row reflows.
  useEffect(() => {
    function remeasure() {
      const el = btnRefs.current[activeTab];
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
    }
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [activeTab]);

  return (
    // ⚠️ NO BOTTOM PADDING. The tab strip's own border-b is the header's bottom edge, so the
    // content below starts flush against it and slides under it cleanly on scroll. A gap here
    // reads as a broken layout, not as breathing room: the scroll container clips at its own
    // top edge, so any padding outside it shows as a band of bare paper with a half-cut
    // heading under it. The first heading's breathing room lives inside the scroller instead.
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="relative inline-flex items-center gap-5 border-b border-slate/15">
        <span
          aria-hidden="true"
          className="absolute left-0 bottom-0 h-0.5 rounded-full bg-plum transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transform: `translateX(${pill.left}px)`,
            width: pill.width,
            opacity: pill.ready ? 1 : 0,
          }}
        />
        {TABS.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
            className={`relative z-10 px-0.5 pt-1 pb-2 text-sm font-medium transition-colors duration-300 ${
              activeTab === tab.id ? "text-ink" : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        {showDatePicker && <UpdatedStamp fetchedAt={fetchedAt} onRefresh={onRefresh} />}
        {showDatePicker && (
          <DatePresetFilter value={datePreset} onChange={onDatePresetChange} startDate={startDate} />
        )}
        {rightSlot}
      </div>
    </div>
  );
}
