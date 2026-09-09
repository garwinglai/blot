"use client";

import { FilterSelect } from "@/components/ui";
import { TEMPLATE_INDUSTRIES } from "@/content/adTemplates";

/**
 * The category picker over the grid.
 *
 * ⚠️ IT WAS A WRAPPED ROW OF THIRTEEN CHIPS, AND THAT ROW BEHAVED LIKE THE
 * HEADING. Two lines of filled pills above the grid outweighed the sentence that
 * says what a template actually is, so the panel opened by explaining its filter
 * and buried its point. One control on the instruction's own line gives that copy
 * the top of the panel back, and the categories are still all one click away.
 *
 * ⚠️ IT IS THE AD LIBRARY'S FILTER, NOT A NATIVE <select>. This shipped for a day
 * as one, and a native select opens the operating system's menu — grey, system
 * font, system highlight — directly beside a panel whose every other dropdown is
 * paper, silver, and a plum check. The two grids of clickable ads already share a
 * reflow ladder and an instruction line on purpose; the filter above them is the
 * third thing that has to match.
 *
 * ⚠️ "All" IS null, NOT AN ID. It has to mean "no filter applied" rather than a
 * thirteenth category, so templatesForIndustry and the empty state can tell the
 * difference between a library with nothing in it and an industry that has not
 * been generated yet. The empty string is the option key and it converts back
 * here, at the boundary, so nothing downstream learns a second spelling of "all".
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
