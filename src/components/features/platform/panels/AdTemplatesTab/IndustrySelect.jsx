"use client";

import { FilterSelect } from "@/components/ui";
import { TEMPLATE_INDUSTRIES } from "@/content/adTemplates";

/**
 * The category picker over the grid.
 *
 * Uses the same FilterSelect as the Ad Library toolbar, not a native <select>,
 * so it matches the panel's other dropdowns.
 *
 * "All" is null, not an id, so templatesForIndustry treats it as no filter. The
 * empty-string option key converts back to null here, so nothing downstream
 * sees a second spelling of "all".
 */
export default function IndustrySelect({ selected, onSelect }) {
  const options = [
    { key: "", label: "All categories" },
    ...TEMPLATE_INDUSTRIES.map(({ id, label }) => ({ key: id, label })),
  ];

  return (
    <FilterSelect
      label="Filter templates by industry"
      value={selected || ""}
      options={options}
      onChange={(id) => onSelect(id || null)}
      size="sm"
    />
  );
}
