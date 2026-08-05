"use client";

import { CATEGORIES } from "../guides/registry";
import { emphasizeKeys } from "./Key";

// The guide index. Grouped by category so 22 short guides stay findable, and
// scrolls on its own so a long list never pushes the guide body around.
export default function DocsNav({ activeSlug, onSelect }) {
  return (
    <nav className="w-44 shrink-0 border-r border-slate/15 overflow-y-auto py-3 [scrollbar-width:thin]">
      {CATEGORIES.map((category) => (
        <div key={category.id} className="mb-4 last:mb-0">
          {/* Category labels carry the grouping, so they read darker and heavier
              than the guide rows under them. At slate/55 they receded into the
              background and the four sections blurred into one list. */}
          <div className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink">
            {category.label}
          </div>
          {category.guides.map((guide) => {
            const isActive = guide.slug === activeSlug;
            return (
              <button
                key={guide.slug}
                type="button"
                onClick={() => onSelect(guide.slug)}
                aria-current={isActive ? "page" : undefined}
                // Active is plum, the app's brand accent, rather than heavier
                // weight. Weight competes with the bold category labels above
                // it; color says "you are here" without adding a third tier of
                // emphasis to the rail.
                className={`block w-full text-left px-3 py-[7px] text-[13px] leading-snug transition-colors ${
                  isActive
                    ? "bg-plum/10 text-plum"
                    : "text-ink/70 hover:text-ink hover:bg-slate/5"
                }`}
              >
                {emphasizeKeys(guide.nav)}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
