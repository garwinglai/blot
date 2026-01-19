"use client";

import { useState, useRef, useEffect } from "react";
import { PencilIcon, DocumentIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

const CATEGORY_OPTIONS = [
  { value: "logo", label: "Logo" },
  { value: "product", label: "Product" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "general", label: "General" },
];

export function AssetCard({ asset, onRename, onDelete, onOpen, onCategoryChange }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(asset.name);
  const [isSaving, setIsSaving] = useState(false);
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Close category menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowCategoryMenu(false);
      }
    }
    if (showCategoryMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showCategoryMenu]);

  const handleSave = async () => {
    if (isSaving) return;
    if (editName.trim() && editName !== asset.name) {
      setIsSaving(true);
      try {
        const sanitizedName = await onRename(asset.id, editName);
        setEditName(sanitizedName);
      } catch {
        setEditName(asset.name);
      } finally {
        setIsSaving(false);
      }
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); handleSave(); }
    else if (e.key === "Escape") { setEditName(asset.name); setIsEditing(false); }
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    if (confirm(`Delete "${asset.name}"?`)) onDelete(asset.id);
  };

  const handleCategoryChange = async (newCategory) => {
    setShowCategoryMenu(false);
    try {
      await onCategoryChange(asset.id, newCategory);
    } catch (error) {
      console.error("Failed to update category:", error);
      alert("Failed to update category");
    }
  };

  const isImage = asset.type === "image";
  const currentCategory = asset.isLogo ? "logo" : (asset.assetCategory || "general");

  return (
    <div className="group relative bg-paper border border-silver rounded-xl overflow-hidden transition-all hover:border-slate hover:shadow-sm">
      {/* Preview */}
      <div className="aspect-square bg-silver/50 flex items-center justify-center cursor-pointer overflow-hidden relative" onClick={() => onOpen(asset)}>
        {isImage && asset.url ? (
          <img src={asset.url} alt={asset.name} className="w-full h-full object-contain" />
        ) : (
          <DocumentIcon className="w-12 h-12 text-slate" />
        )}

        {/* Category dropdown in top-right */}
        <div className="absolute top-2 right-2" ref={menuRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setShowCategoryMenu(!showCategoryMenu); }}
            className="flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider bg-white/90 hover:bg-white text-slate rounded shadow-sm transition-colors"
          >
            {currentCategory}
            <ChevronDownIcon className="w-3 h-3" />
          </button>

          {showCategoryMenu && (
            <div className="absolute top-full right-0 mt-1 bg-white border border-silver rounded shadow-lg overflow-hidden z-10 min-w-[100px]">
              {CATEGORY_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={(e) => { e.stopPropagation(); handleCategoryChange(opt.value); }}
                  className={`w-full text-left px-3 py-1.5 text-xs hover:bg-silver/50 transition-colors ${
                    currentCategory === opt.value ? "bg-silver/30 font-medium" : ""
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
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
          <div className="flex items-center gap-1.5 cursor-pointer group/name" onClick={(e) => { e.stopPropagation(); setEditName(asset.name); setIsEditing(true); }} title="Click to rename">
            <p className="text-sm font-medium text-ink truncate">{asset.name}</p>
            <PencilIcon className="w-3.5 h-3.5 text-slate opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </div>
        )}
        <p className="text-xs text-slate mt-1">{asset.size}</p>
        <button onClick={handleDelete} className="text-xs text-slate hover:text-apricot mt-2">Delete</button>
      </div>
    </div>
  );
}
