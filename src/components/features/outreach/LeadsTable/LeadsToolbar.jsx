"use client";

import {
  MagnifyingGlassIcon,
  ArrowDownTrayIcon,
} from "@heroicons/react/24/outline";
import { exportLeads } from "@/hooks";

export function LeadsToolbar({
  selectedSearchId,
  searchQuery,
  setSearchQuery,
}) {
  const handleExport = () => {
    exportLeads(selectedSearchId);
  };

  return (
    <div className="border-b border-silver/50 p-4">
      <div className="flex items-center justify-between gap-4">
        {/* Search input */}
        <div className="relative flex-1 max-w-xs">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search leads..."
            className="w-full pl-9 pr-3 py-1.5 bg-silver/30 border border-silver/50 rounded-lg text-sm text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
          />
        </div>

        {/* Export button */}
        <button
          onClick={handleExport}
          className="flex items-center gap-1.5 text-sm text-ink hover:text-slate transition-colors"
        >
          <ArrowDownTrayIcon className="w-4 h-4" />
          Export CSV
        </button>
      </div>
    </div>
  );
}
