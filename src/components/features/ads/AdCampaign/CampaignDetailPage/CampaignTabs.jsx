"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DatePresetFilter from "../DatePresetFilter";

const TABS = [
  { id: "campaign", label: "Meta's Data" },
  { id: "report", label: "Blot's Analysis" },
  // How the campaign is CONFIGURED, read live from Meta. Last because it is the one you
  // open deliberately — the numbers and the read are what an owner comes here for.
  { id: "setup", label: "Setup" },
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

  // Sliding underline: a single plum bar that slides between tabs on click.
  // Tabs have different widths ("Meta's Data" vs "Blot's Analysis"), so we measure
  // the active button's live offset/width and animate the indicator's transform
  // + width to match — fluid left-to-right motion instead of a hard swap.
  //
  // ⚠️ IT USED TO BE A SOLID PLUM PILL AND THAT MADE IT THE LOUDEST THING ON THE
  // PAGE. A filled accent block spends the one accent colour on navigation, on a
  // screen whose job is to show numbers — and the view-mode toggle two rows below
  // already said "which of these is selected" with a quiet bg-plum/15. Two
  // treatments for one idea, and the shoutier one was on the less important
  // control. The measurement machinery is unchanged; only the indicator moved
  // from behind the label to under it.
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
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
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
        {showDatePicker && (
          <DatePresetFilter value={datePreset} onChange={onDatePresetChange} startDate={startDate} />
        )}
        {rightSlot}
      </div>
    </div>
  );
}
