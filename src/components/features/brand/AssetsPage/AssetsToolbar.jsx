"use client";

import { SearchInput, SelectDropdown } from "@/components/ui";

const CATEGORY_OPTIONS = [
  { key: "all", label: "All" },
  { key: "logo", label: "Logos" },
  { key: "product", label: "Products" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "general", label: "General" },
];

export function AssetsToolbar({ searchQuery, onSearchChange, sortBy, onSortChange, category, onCategoryChange }) {
  return (
    <div className="border-b border-silver/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[120px]">
          <SearchInput
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Search..."
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {CATEGORY_OPTIONS.map(cat => (
            <button
              key={cat.key}
              onClick={() => onCategoryChange(cat.key)}
              className={`px-2 py-1 text-xs rounded transition-colors ${
                category === cat.key
                  ? "bg-ink text-white"
                  : "bg-silver/50 text-slate hover:bg-silver"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
