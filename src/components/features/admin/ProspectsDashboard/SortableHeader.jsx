"use client";

import { ChevronUpIcon, ChevronDownIcon } from "@heroicons/react/24/solid";
import { COLUMNS } from "./sortProspects";
import FilterRow from "./FilterRow";

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" };

/**
 * The header row. Every sortable title is a button, and the active one shows
 * which way it is pointing — a sort you cannot see the direction of is a sort
 * you have to click twice to understand.
 */
export default function SortableHeader({ sortKey, sortDir, onSort, filters, onFilter }) {
  return (
    <thead className="text-xs text-slate">
      <tr>
        {COLUMNS.map((c) => {
          const active = sortKey === c.key;
          const Arrow = sortDir === "asc" ? ChevronUpIcon : ChevronDownIcon;
          return (
            <th
              key={c.key}
              scope="col"
              aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              className={`${ALIGN[c.align]} ${c.width || ""} px-3 py-2 font-normal`}
            >
              {c.sortable ? (
                <button
                  type="button"
                  onClick={() => onSort(c.key)}
                  className={`inline-flex items-center gap-1 hover:text-ink transition-colors ${
                    active ? "text-ink font-medium" : ""
                  }`}
                >
                  {c.label}
                  {active && <Arrow className="w-3 h-3 shrink-0" />}
                </button>
              ) : (
                c.label
              )}
            </th>
          );
        })}
      </tr>
      <FilterRow filters={filters} onChange={onFilter} />
    </thead>
  );
}
