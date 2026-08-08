"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DatePresetFilter from "../DatePresetFilter";

const TABS = [
  { id: "campaign", label: "Meta's Data" },
  { id: "report", label: "Blot's Analysis" },
];

export default function CampaignTabs({
  activeTab,
  onTabChange,
  datePreset,
  onDatePresetChange,
  startDate,
  rightSlot,
}) {
  // Date range only applies to the raw-data Campaign tab. The Report tab carries
  // its own analyze freshness + reanalyze control.
  const showDatePicker = activeTab === "campaign";

  // Sliding pill: a single plum indicator that slides between tabs on click.
  // Tabs have different widths ("Meta's Data" vs "Blot's Analysis"), so we measure
  // the active button's live offset/width and animate the indicator's transform
  // + width to match — fluid left-to-right motion instead of a hard swap.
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
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="relative inline-flex items-center gap-1 rounded-xl bg-slate/10 p-1">
        <span
          aria-hidden="true"
          className="absolute left-0 top-1 bottom-1 rounded-lg bg-plum shadow-sm transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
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
            className={`relative z-10 px-4 py-1.5 text-sm font-medium rounded-lg transition-colors duration-300 ${
              activeTab === tab.id
                ? "text-white"
                : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        {showDatePicker && (
          <DatePresetFilter value={datePreset} onChange={onDatePresetChange} startDate={startDate} />
        )}
        {rightSlot}
      </div>
    </div>
  );
}
