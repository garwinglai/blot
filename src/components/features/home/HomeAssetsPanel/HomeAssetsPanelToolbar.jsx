"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { SearchInput } from "@/components/ui";

const CATEGORY_OPTIONS = [
  { key: "all", label: "All" },
  { key: "logo", label: "Logos" },
  { key: "product", label: "Products" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "general", label: "General" },
];

export default function HomeAssetsPanelToolbar({
  searchQuery,
  onSearchChange,
  category,
  onCategoryChange,
  onUpload,
  fileInputRef,
  inputId,
  isUploading,
}) {
  return (
    <div className="px-2 py-2 border-b border-slate/10 shrink-0 space-y-2">
      <div className="flex items-center gap-2">
        <SearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search..."
          size="sm"
          className="flex-1 min-w-0"
        />
        <label
          htmlFor={inputId}
          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
            isUploading ? "bg-slate/30 text-slate cursor-not-allowed" : "bg-ink text-paper hover:bg-ink/90"
          }`}
        >
          {isUploading ? (
            <span className="w-3 h-3 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
          ) : (
            <PlusIcon className="w-3.5 h-3.5" />
          )}
          {isUploading ? "..." : "Upload"}
        </label>
        <input
          id={inputId}
          type="file"
          ref={fileInputRef}
          onChange={onUpload}
          accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf"
          disabled={isUploading}
          className="sr-only"
        />
      </div>
      <div className="flex flex-wrap gap-1">
        {CATEGORY_OPTIONS.map((cat) => (
          <button
            key={cat.key}
            onClick={() => onCategoryChange(cat.key)}
            className={`px-2 py-0.5 text-[10px] rounded transition-colors ${
              category === cat.key
                ? "bg-ink text-paper"
                : "bg-slate/30 text-slate hover:bg-slate/50"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>
    </div>
  );
}
