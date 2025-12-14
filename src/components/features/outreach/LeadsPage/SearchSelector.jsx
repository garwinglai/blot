"use client";

import { useState, useRef, useEffect } from "react";
import { PencilIcon, CheckIcon, XMarkIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { renameLeadSearch } from "@/hooks";

// Format date as "Dec 13, 2024"
function formatDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Header info shown inside the tile - name, date, query
 */
export function SearchHeader({ search, mutate }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");

  const handleStartEdit = (e) => {
    e.stopPropagation();
    setEditName("");
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (editName.trim()) {
      await renameLeadSearch(search.id, editName.trim(), mutate);
    }
    setIsEditing(false);
  };

  const handleCancel = () => {
    setIsEditing(false);
  };

  const getDisplayName = () => {
    const name = search.name || search.query;
    return name.length > 40 ? name.slice(0, 40) + "..." : name;
  };

  if (!search) return null;

  return (
    <div className="px-4 py-3 border-b border-silver/30">
      <div className="space-y-1">
        {/* Name row */}
        <div className="flex items-center gap-2 group">
          <span className="text-xs text-slate w-16 shrink-0">Name</span>
          {isEditing ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSave();
                  if (e.key === "Escape") handleCancel();
                }}
                className="w-32 px-2 py-0.5 bg-silver/30 border border-silver/50 rounded text-sm font-medium text-ink outline-none focus:border-slate"
                placeholder="New name..."
                autoFocus
              />
              <button onClick={handleSave} className="text-plum hover:opacity-70">
                <CheckIcon className="w-4 h-4" />
              </button>
              <button onClick={handleCancel} className="text-slate hover:text-ink">
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <span className="text-sm font-medium text-ink">{getDisplayName()}</span>
              <button
                onClick={handleStartEdit}
                className="p-1 text-slate hover:text-ink opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <PencilIcon className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Pulled date row */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate w-16 shrink-0">Pulled</span>
          <span className="text-sm text-ink">{formatDate(search.created_at)}</span>
        </div>

        {/* Query row */}
        <div className="flex items-start gap-2">
          <span className="text-xs text-slate w-16 shrink-0 pt-0.5">Query</span>
          <span className="text-sm text-slate italic">{search.query}</span>
        </div>

        {/* Result count row */}
        {search.result_count != null && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate w-16 shrink-0">Result</span>
            <span className="text-sm text-slate italic">{search.result_count} matches</span>
          </div>
        )}
      </div>
    </div>
  );
}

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
          <div className="absolute top-full left-0 mt-1 min-w-48 bg-paper border border-silver/50 rounded-lg shadow-lg py-1 z-10">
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
