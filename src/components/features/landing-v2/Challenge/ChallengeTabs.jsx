"use client";

import { CHALLENGE } from "@/content/landing-v2";

const { modal } = CHALLENGE;

// Two equal halves with a sliding pill, same control as the pricing interval
// toggle so the term switch reads the same in both places.
export default function ChallengeTabs({ activeKey, onChange }) {
  const activeIndex = modal.tabs.findIndex((tab) => tab.key === activeKey);

  return (
    <div
      role="tablist"
      aria-label="Challenge term"
      className="relative grid grid-cols-2 rounded-full border border-ink/10 bg-sand p-1"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-coal transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(${Math.max(activeIndex, 0) * 100}%)` }}
      />
      {modal.tabs.map((tab) => {
        const active = tab.key === activeKey;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`relative z-10 rounded-full px-5 py-1.5 text-sm font-medium outline-none transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
              active ? "text-cream" : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
