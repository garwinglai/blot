"use client";

import { TEMPLATE_INDUSTRIES } from "@/content/adTemplates";

/**
 * The industry row over the grid.
 *
 * ⚠️ IT WRAPS RATHER THAN SCROLLS. A horizontal scroller hides the back half of
 * the list behind a gesture nobody performs, and the service categories are the
 * back half — which is exactly the group half this product's owners belong to and
 * assume is missing. Wrapping costs two rows of height and shows every category
 * at once.
 *
 * ⚠️ "All" IS null, NOT AN ID. It has to mean "no filter applied" rather than a
 * thirteenth category, so the empty state can tell the difference between a
 * library with nothing in it and an industry that has not been generated yet.
 */
export default function IndustryChips({ selected, onSelect }) {
  const chip = (active) =>
    `rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
      active ? "bg-plum text-on-plum" : "bg-silver/30 text-ink hover:bg-silver/50"
    }`;

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter templates by industry">
      <button type="button" onClick={() => onSelect(null)} aria-pressed={!selected} className={chip(!selected)}>
        All
      </button>
      {TEMPLATE_INDUSTRIES.map((industry) => (
        <button
          key={industry.id}
          type="button"
          onClick={() => onSelect(industry.id)}
          aria-pressed={selected === industry.id}
          className={chip(selected === industry.id)}
        >
          {industry.label}
        </button>
      ))}
    </div>
  );
}
