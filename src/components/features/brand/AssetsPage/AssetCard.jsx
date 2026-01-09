"use client";

import { useState, useRef, useEffect } from "react";
import { PencilIcon, DocumentIcon } from "@heroicons/react/24/outline";

export function AssetCard({ asset, onRename, onDelete, onOpen }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(asset.name);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef(null);

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleNameClick = (e) => {
    e.stopPropagation();
    setEditName(asset.name);
    setIsEditing(true);
  };

  const handleSave = async () => {
    // Prevent double-save from blur + keydown
    if (isSaving) return;

    if (editName.trim() && editName !== asset.name) {
      setIsSaving(true);
      try {
        const sanitizedName = await onRename(asset.id, editName);
        setEditName(sanitizedName);
      } catch {
        setEditName(asset.name); // Revert on error
      } finally {
        setIsSaving(false);
      }
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    } else if (e.key === "Escape") {
      setEditName(asset.name);
      setIsEditing(false);
    }
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    if (confirm(`Delete "${asset.name}"?`)) {
      onDelete(asset.id);
    }
  };

  const isImage = asset.type === "image";

  return (
    <div className="group relative bg-paper border border-silver rounded-xl overflow-hidden transition-all hover:border-slate hover:shadow-sm">
      {/* Preview */}
      <div
        className="aspect-square bg-silver/50 flex items-center justify-center cursor-pointer overflow-hidden relative"
        onClick={() => onOpen(asset)}
      >
        {isImage && asset.url ? (
          <img
            src={asset.url}
            alt={asset.name}
            className="w-full h-full object-contain"
          />
        ) : (
          <DocumentIcon className="w-12 h-12 text-slate" />
        )}
        {/* Logo badge */}
        {asset.isLogo && (
          <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider bg-plum text-white rounded-full">
            Logo
          </span>
        )}
      </div>

      {/* Info */}
      <div className="p-3 border-t border-silver">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onBlur={handleSave}
            onKeyDown={handleKeyDown}
            className="w-full text-sm font-medium text-ink bg-silver/50 px-2 py-1 rounded outline-none focus:ring-1 focus:ring-plum"
          />
        ) : (
          <div
            className="flex items-center gap-1.5 cursor-pointer group/name"
            onClick={handleNameClick}
            title="Click to rename"
          >
            <p className="text-sm font-medium text-ink truncate">
              {asset.name}
            </p>
            <PencilIcon className="w-3.5 h-3.5 text-slate opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
        )}
        <p className="text-xs text-slate mt-1">{asset.size}</p>

        {/* Delete link (on hover) */}
        <button
          onClick={handleDelete}
          className="text-xs text-slate hover:text-apricot mt-1"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
