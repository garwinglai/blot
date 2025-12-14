"use client";

import { useState, useMemo } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { LeadsToolbar } from "./LeadsToolbar";
import { LeadsRow } from "./LeadsRow";
import { getShortLabel } from "@/data/leadEnrichments";

const PAGE_SIZE = 20;

export function LeadsTable({ leads, selectedSearchId, search, mutate }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(0);

  // Generate columns from search.enrichment_ids (contains enrichmentId for reliable lookup)
  const columns = useMemo(() => {
    // Use enrichment_ids if available (new structure with stable IDs)
    if (search?.enrichment_ids?.length) {
      return search.enrichment_ids.map((e, idx) => ({
        key: `enrichment_${idx}`,
        enrichmentId: e.id, // The stable identifier for lookup
        label: getShortLabel(e.description),
        format: e.format,
        description: e.description,
      }));
    }

    // Fallback to enrichment_config for backwards compatibility
    if (search?.enrichment_config?.length) {
      return search.enrichment_config.map((e, idx) => ({
        key: `enrichment_${idx}`,
        label: getShortLabel(e.description),
        format: e.format,
        description: e.description,
        index: idx, // Legacy index-based lookup
      }));
    }

    // Default columns when no config
    return [
      { key: "title", label: "Company", format: "text" },
      { key: "email", label: "Email", format: "email" },
      { key: "verified", label: "Verified", format: "boolean" },
    ];
  }, [search]);

  // Filter leads by search query, sort by newest
  const filteredLeads = useMemo(() => {
    let result = [...leads];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (l) =>
          l.title?.toLowerCase().includes(q) ||
          l.email?.toLowerCase().includes(q) ||
          l.url?.toLowerCase().includes(q) ||
          JSON.stringify(l.enrichments || {}).toLowerCase().includes(q)
      );
    }

    // Sort by newest
    result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    return result;
  }, [leads, searchQuery]);

  // Paginate leads
  const totalPages = Math.ceil(filteredLeads.length / PAGE_SIZE);
  const paginatedLeads = useMemo(() => {
    const start = currentPage * PAGE_SIZE;
    return filteredLeads.slice(start, start + PAGE_SIZE);
  }, [filteredLeads, currentPage]);

  // Reset to first page when search query changes
  const handleSearchChange = (query) => {
    setSearchQuery(query);
    setCurrentPage(0);
  };

  return (
    <div>
      <LeadsToolbar
        selectedSearchId={selectedSearchId}
        searchQuery={searchQuery}
        setSearchQuery={handleSearchChange}
      />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px]">
          <thead>
            <tr className="border-b border-silver/50">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="px-3 py-3 text-left text-xs font-medium text-slate uppercase tracking-wide whitespace-nowrap"
                >
                  {col.label}
                </th>
              ))}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {paginatedLeads.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  className="px-4 py-12 text-center text-slate"
                >
                  {searchQuery
                    ? "No leads match your search"
                    : "No leads found"}
                </td>
              </tr>
            ) : (
              paginatedLeads.map((lead) => (
                <LeadsRow
                  key={lead.id}
                  lead={lead}
                  columns={columns}
                  mutate={mutate}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination / Count */}
      <div className="px-4 py-3 border-t border-silver/30">
        <p className="text-sm text-slate">
          Showing {currentPage * PAGE_SIZE + 1}-{Math.min((currentPage + 1) * PAGE_SIZE, filteredLeads.length)} of {filteredLeads.length} leads
        </p>

        {/* Page controls - only show if more than one page */}
        {totalPages > 1 && (
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
              disabled={currentPage === 0}
              className="p-1 text-slate hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeftIcon className="w-5 h-5" />
            </button>
            <span className="text-sm text-slate">
              {currentPage + 1} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={currentPage >= totalPages - 1}
              className="p-1 text-slate hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRightIcon className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
