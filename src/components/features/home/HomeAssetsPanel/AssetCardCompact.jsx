"use client";

import { useState, useRef, useEffect } from "react";
import { PhotoIcon, DocumentIcon, ChevronDownIcon, TrashIcon } from "@heroicons/react/24/outline";

const CARD_CATEGORIES = [
  { value: "logo", label: "Logo" },
  { value: "product", label: "Product" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "general", label: "General" },
];

export default function AssetCardCompact({ asset, onDelete, onCategoryChange }) {
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!showCategoryMenu) return;
    const fn = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowCategoryMenu(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, [showCategoryMenu]);

  const handleDelete = (e) => {
    e.stopPropagation();
    if (confirm(`Delete "${asset.name}"?`)) onDelete(asset.id);
  };

  const handleCategoryChange = async (newCategory) => {
    setShowCategoryMenu(false);
    try {
      await onCategoryChange(asset.id, newCategory);
    } catch {
      alert("Failed to update category");
    }
  };

  const isImage = asset.type === "image";
  const currentCategory = asset.isLogo ? "logo" : (asset.assetCategory || "general");

  const handleDragStart = (e) => {
    if (!isImage || !asset.url) return;
    e.dataTransfer.setData("application/json", JSON.stringify({ id: asset.id, url: asset.url, name: asset.name }));
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", `@${asset.name}`);
  };

  return (
    <div
      className={`flex flex-col rounded-lg group overflow-visible ${showCategoryMenu ? "relative z-[100]" : ""}`}
    >
      <div
        className={`relative aspect-square bg-silver/30 rounded-lg overflow-visible ${isImage && asset.url ? "cursor-grab active:cursor-grabbing" : ""}`}
        draggable={isImage && !!asset.url}
        onDragStart={handleDragStart}
      >
        <div className="absolute inset-0 rounded-lg overflow-hidden">
          {isImage && asset.url ? (
            <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
          ) : isImage ? (
            <PhotoIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          ) : (
            <DocumentIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          )}
        </div>

        <div className="absolute top-1 right-1 flex items-center gap-0.5 z-10">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setShowCategoryMenu(!showCategoryMenu); }}
              className="flex items-center gap-0.5 px-1.5 py-0.5 text-[8px] font-medium uppercase bg-white/90 hover:bg-white text-slate rounded shadow-sm"
            >
              {currentCategory}
              <ChevronDownIcon className="w-2.5 h-2.5" />
            </button>
            {showCategoryMenu && (
              <div className="absolute top-full right-0 mt-0.5 bg-paper border border-slate/20 rounded shadow-lg overflow-hidden z-50 min-w-[80px]">
                {CARD_CATEGORIES.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={(e) => { e.stopPropagation(); handleCategoryChange(opt.value); }}
                    className={`w-full text-left px-2 py-1 text-[10px] hover:bg-slate/10 ${
                      currentCategory === opt.value ? "bg-slate/20 font-medium" : ""
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleDelete}
          className="absolute bottom-1 right-1 p-1 rounded bg-white/90 hover:bg-apricot/20 text-slate hover:text-apricot transition-colors opacity-0 group-hover:opacity-100"
          aria-label="Delete"
        >
          <TrashIcon className="w-3 h-3" />
        </button>
      </div>
      <p className="mt-1 text-[10px] text-ink truncate text-center px-0.5">{asset.name}</p>
    </div>
  );
}
