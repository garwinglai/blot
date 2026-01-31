"use client";

import { ChevronUpIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

export default function ColumnDropdown({ column, isSorted, sortDirection, options, inputValue, setInputValue, onSort, onApplyFilter, onClear, filterValue }) {
  return (
    <div className={`absolute z-30 mt-1 bg-white border border-slate/15 rounded-lg shadow-lg py-2 min-w-[180px] ${column.align === "right" ? "right-0" : "left-0"}`}>
      {column.sortable && (
        <>
          <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-slate/60">Sort</p>
          <button onClick={() => onSort("asc")} className={`w-full px-3 py-1.5 text-left text-xs hover:bg-slate/5 flex items-center gap-2 ${isSorted && sortDirection === "asc" ? "text-plum" : "text-ink"}`}>
            <ChevronUpIcon className="w-3 h-3" /> Ascending
          </button>
          <button onClick={() => onSort("desc")} className={`w-full px-3 py-1.5 text-left text-xs hover:bg-slate/5 flex items-center gap-2 ${isSorted && sortDirection === "desc" ? "text-plum" : "text-ink"}`}>
            <ChevronDownIcon className="w-3 h-3" /> Descending
          </button>
        </>
      )}

      {column.filterable && (
        <>
          {column.sortable && <div className="border-t border-slate/10 my-2" />}
          <p className="px-3 py-1 text-[10px] uppercase tracking-wider text-slate/60">Filter</p>
          <div className="px-3 py-1">
            {options ? (
              <select
                value={inputValue}
                onChange={(e) => { setInputValue(e.target.value); onApplyFilter(); }}
                className="w-full text-xs border border-slate/20 rounded px-2 py-1.5 bg-white focus:outline-none focus:border-plum"
              >
                <option value="">All</option>
                {options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            ) : (
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onApplyFilter()}
                placeholder="Search..."
                className="w-full text-xs border border-slate/20 rounded px-2 py-1.5 focus:outline-none focus:border-plum"
                autoFocus
              />
            )}
          </div>
          {!options && (
            <div className="px-3 py-1 flex gap-2">
              <button onClick={onApplyFilter} className="flex-1 text-xs bg-plum text-white rounded py-1 hover:bg-plum/90">Apply</button>
              <button onClick={onClear} className="flex-1 text-xs border border-slate/20 rounded py-1 hover:bg-slate/5">Clear</button>
            </div>
          )}
          {options && filterValue && (
            <div className="px-3 py-1">
              <button onClick={onClear} className="w-full text-xs text-plum hover:underline">Clear filter</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
