"use client";

/** The brand kit's tab row. The rule under it is the line the active tab's underline sits on. */
export default function BrandKitTabs({ tabs, active, onSelect }) {
  return (
    <div role="tablist" className="mt-3 flex items-center gap-5 overflow-x-auto border-b border-silver/30 [scrollbar-width:none]">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onSelect(tab.key)}
          className={`shrink-0 whitespace-nowrap text-sm transition-colors pb-2 border-b-2 -mb-px ${
            active === tab.key
              ? "text-ink font-semibold border-ink"
              : "font-medium text-slate hover:text-ink border-transparent"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
