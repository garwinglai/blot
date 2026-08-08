"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Sliding pill, same motion as the campaign detail tabs so the two surfaces
// read as one system. Tab widths differ ("Drafts" vs "Pushed to Meta"), so the
// indicator measures the active button and animates transform + width to match.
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
            className={`relative z-10 px-3.5 py-1.5 text-sm font-medium rounded-lg whitespace-nowrap transition-colors duration-300 ${
              active ? "text-white" : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className={active ? "ml-1.5 text-white/70" : "ml-1.5 text-slate/60"}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
