"use client";

import { ADSETS_COLUMNS } from "./adsetsTableColumns";

const SORTABLE_COLUMNS = ADSETS_COLUMNS.filter((c) => c.sortable).map((c) => ({
  id: c.id,
  label: c.label,
}));

export default function AdSetsSortFilterBar({
  sortConfig,
  onSort,
  filters,
  onFilter,
  onClearFilter,
  onClearAllFilters,
  statusOptions,
}) {
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate">Sort by</span>
        <select
          value={sortConfig.column}
          onChange={(e) => onSort(e.target.value, sortConfig.direction)}
          className="text-sm bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        >
          {SORTABLE_COLUMNS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          value={sortConfig.direction}
          onChange={(e) => onSort(sortConfig.column, e.target.value)}
          className="text-sm bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        >
          <option value="desc">Desc</option>
          <option value="asc">Asc</option>
        </select>
      </div>
      <select
        value={filters.status || ""}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) onClearFilter("status");
          else onFilter("status", v);
        }}
        className="text-sm bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
      >
        <option value="">All statuses</option>
        {statusOptions?.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <input
        type="text"
        placeholder="Search ad set name..."
        value={filters.name || ""}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) onClearFilter("name");
          else onFilter("name", v);
        }}
        className="text-sm bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 text-ink placeholder:text-slate/50 min-w-[140px] focus:outline-none focus:ring-2 focus:ring-plum/30"
      />
      {hasFilters && (
        <button
          type="button"
          onClick={onClearAllFilters}
          className="text-xs text-plum hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
