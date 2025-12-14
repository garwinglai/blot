"use client";

import { useState } from "react";
import { PencilIcon, CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { renameLeadSearch } from "@/hooks";
import { formatDate } from "@/lib/utils";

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
