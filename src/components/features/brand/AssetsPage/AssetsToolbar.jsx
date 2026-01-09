"use client";

import { SearchInput, SelectDropdown } from "@/components/ui";

const SORT_OPTIONS = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "name-asc", label: "Name A-Z" },
  { key: "name-desc", label: "Name Z-A" },
  { key: "size-desc", label: "Largest first" },
  { key: "size-asc", label: "Smallest first" },
];

export function AssetsToolbar({ searchQuery, onSearchChange, sortBy, onSortChange }) {
  return (
    <div className="border-b border-silver/50 p-4">
      <div className="flex items-center gap-3">
        <SearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search..."
        />
        <SelectDropdown
          value={sortBy}
          onChange={onSortChange}
          options={SORT_OPTIONS}
        />
      </div>
    </div>
  );
}
