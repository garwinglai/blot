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
    <div className="border-b border-silver/50 p-4">
      {/* Single row: Search/Sort on left, Category pills on right */}
      <div className="flex items-center justify-between gap-4">
        {/* Left: Search and sort */}
        <div className="flex items-center gap-3 flex-1">
          <SearchInput
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Search..."
          />
        </div>

        {/* Right: Category filter pills */}
        <div className="flex items-center gap-2">
          {CATEGORY_OPTIONS.map(cat => (
            <button
              key={cat.key}
              onClick={() => onCategoryChange(cat.key)}
              className={`px-3 py-1.5 text-sm rounded transition-colors ${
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
