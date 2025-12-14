"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { formatDate } from "@/lib/utils";

/**
 * Dropdown to select a different search - shown outside the tile
 */
export function SearchSelector({
  searches,
  selectedSearchId,
  onSelectSearch,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Find current search (default to first if none selected)
  const currentSearch = searches.find((s) => s.id === selectedSearchId) || searches[0];

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (searchId) => {
    onSelectSearch(searchId);
    setIsOpen(false);
  };

  const getDisplayName = (search) => {
    return search.name || search.query.slice(0, 40) + (search.query.length > 40 ? "..." : "");
  };

  if (!currentSearch) return null;

  return (
    <div className="mb-3" ref={dropdownRef}>
      <div className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 text-sm text-slate hover:text-ink transition-colors"
        >
          <span>Select another list</span>
          <ChevronDownIcon className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>

        {/* Dropdown - only show other searches, not the current one */}
        {isOpen && (
          <div className="absolute top-full left-0 mt-1 w-max min-w-48 max-w-sm bg-paper border border-silver/50 rounded-lg shadow-lg py-1 z-10">
            {searches
              .filter((search) => search.id !== currentSearch.id)
              .map((search) => (
                <button
                  key={search.id}
                  onClick={() => handleSelect(search.id)}
                  className="w-full text-left px-3 py-1.5 transition-colors hover:bg-silver/30"
                >
                  <span className="text-sm text-ink">
                    {getDisplayName(search)}
                  </span>
                  <span className="text-xs text-slate ml-2">
                    {formatDate(search.created_at)}
                  </span>
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
