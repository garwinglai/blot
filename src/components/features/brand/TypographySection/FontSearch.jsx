"use client";

import { CATEGORIES } from "./fontData";

export default function FontSearch({ search, onSearchChange, category, onCategoryChange }) {
  return (
    <>
      {/* Search */}
      <div className="mb-4">
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search fonts..."
          className="w-full bg-silver/20 rounded-lg px-4 py-2 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/50"
        />
      </div>

      {/* Category Pills */}
      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => onCategoryChange(cat.id)}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              category === cat.id
                ? "bg-coal text-cream"
                : "bg-silver/30 text-slate hover:bg-silver/50"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>
    </>
  );
}
