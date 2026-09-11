"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Sliding underline, same motion and treatment as the campaign detail tabs so
// the two surfaces read as one system. Tab widths differ ("Pushed to Meta" vs
// "Drafts"), so the indicator measures the active button and animates transform
// + width to match.
//
// ⚠️ IT USED TO BE A SOLID PLUM PILL. A filled accent block spends the one
// accent colour on navigation, and the campaign detail tabs had already moved
// off it for the same reason. Two treatments for one idea is one too many. The
// measurement machinery is unchanged; only the indicator moved from behind the
// label to under it.
export default function PlanTabs({ activeTab, onTabChange, tabs }) {
  const btnRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const el = btnRefs.current[activeTab];
    if (!el) return;
    setPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
  }, [activeTab, tabs]);

  useEffect(() => {
    function remeasure() {
      const el = btnRefs.current[activeTab];
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
    }
    window.addEventListener("resize", remeasure);
    return () => window.removeEventListener("resize", remeasure);
  }, [activeTab]);

  return (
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
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-current={active ? "page" : undefined}
            className={`relative z-10 px-0.5 pt-1 pb-2 text-sm font-medium whitespace-nowrap transition-colors duration-300 ${
              active ? "text-ink" : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className={active ? "ml-1.5 text-slate" : "ml-1.5 text-slate"}>
                {tab.count}
              </span>
            )}
            {/* ⚠️ THE WALKTHROUGH'S POINTER, WHEN A CALLER SUPPLIES ONE. The ring
                is absolutely positioned and inherits its shape from this button,
                which is already `relative`, so nothing here needs sizing. Only
                CreativesTabs passes it. See TutorialTabGlow. */}
            {tab.overlay}
          </button>
        );
      })}
    </div>
  );
}
