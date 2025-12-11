"use client";

import { useState, useRef, useEffect } from "react";
import { TrashIcon, DocumentIcon } from "@heroicons/react/24/outline";

export function AssetCard({ asset, onRename, onDelete, onOpen }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(asset.name);
  const [isHovered, setIsHovered] = useState(false);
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
    if (editName.trim() && editName !== asset.name) {
      try {
        const sanitizedName = await onRename(asset.id, editName);
        setEditName(sanitizedName);
      } catch {
        setEditName(asset.name); // Revert on error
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
  const isPDF = asset.mimeType === "application/pdf";

  return (
    <div
      className="group relative bg-paper border border-silver rounded-xl overflow-hidden transition-all hover:border-slate hover:shadow-sm"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Preview */}
      <div
        className="aspect-square bg-silver/50 flex items-center justify-center cursor-pointer overflow-hidden"
        onClick={() => onOpen(asset)}
      >
        {isImage && asset.url ? (
          <img
            src={asset.url}
            alt={asset.name}
            className="w-full h-full object-contain"
          />
        ) : isPDF ? (
          <DocumentIcon className="w-12 h-12 text-slate" />
        ) : (
          <DocumentIcon className="w-12 h-12 text-slate" />
        )}
      </div>

      {/* Delete button (on hover) */}
      {isHovered && !isEditing && (
        <button
          onClick={handleDelete}
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-ink/80 text-paper flex items-center justify-center transition-opacity hover:bg-ink"
        >
          <TrashIcon className="w-4 h-4" />
        </button>
      )}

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
          <p
            className="text-sm font-medium text-ink truncate cursor-pointer hover:text-plum transition-colors"
            onClick={handleNameClick}
            title="Click to rename"
          >
            {asset.name}
          </p>
        )}
        <p className="text-xs text-slate mt-1">{asset.size}</p>
      </div>
    </div>
  );
}
