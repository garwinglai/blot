"use client";

import { useState, useRef, useEffect } from "react";
import {
  PhotoIcon,
  DocumentIcon,
  XMarkIcon,
  ChevronDownIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks";
import { SearchInput } from "@/components/ui";

const GLASS_PANEL_CLASS =
  "h-[calc(100%-2rem)] min-h-0 bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-lg flex flex-col overflow-hidden";

const CATEGORY_OPTIONS = [
  { key: "all", label: "All" },
  { key: "logo", label: "Logos" },
  { key: "product", label: "Products" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "general", label: "General" },
];

const CARD_CATEGORIES = [
  { value: "logo", label: "Logo" },
  { value: "product", label: "Product" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "general", label: "General" },
];

function AssetCardCompact({
  asset,
  onDelete,
  onCategoryChange,
}) {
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

  return (
    <div className="flex flex-col rounded-lg overflow-hidden group">
      <div className="relative aspect-square bg-silver/30 rounded-lg overflow-hidden">
        {isImage && asset.url ? (
          <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
        ) : isImage ? (
          <PhotoIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
        ) : (
          <DocumentIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
        )}

        <div className="absolute top-1 right-1 flex items-center gap-0.5">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setShowCategoryMenu(!showCategoryMenu); }}
              className="flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-medium uppercase bg-white/90 hover:bg-white text-slate rounded shadow-sm"
            >
              {currentCategory}
              <ChevronDownIcon className="w-2.5 h-2.5" />
            </button>
            {showCategoryMenu && (
              <div className="absolute top-full right-0 mt-0.5 bg-paper border border-slate/20 rounded shadow-lg overflow-hidden z-20 min-w-[80px]">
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

const ACCEPTED_TYPES = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".pdf"];

function isAcceptedFile(file) {
  const ext = "." + (file.name?.split(".").pop() ?? "").toLowerCase();
  return ACCEPTED_TYPES.includes(ext);
}

export default function HomeAssetsPanel({
  showCloseButton = false,
  onClose,
  fillWidth = false,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const {
    searchQuery,
    setSearchQuery,
    category,
    setCategory,
    assets,
    isLoading,
    isUploading,
    handleFileChange,
    handleDelete,
    handleCategoryChange,
    fileInputRef,
  } = useAssets();
  const logoAsset = assets.find((a) => a.isLogo || a.assetCategory === "logo");
  const logoUrl = logoAsset?.url;

  const inputId = "home-assets-upload";

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading && e.dataTransfer.types?.includes("Files")) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;

    const file = e.dataTransfer.files?.[0];
    if (file && isAcceptedFile(file)) {
      handleFileChange({ target: { files: [file] } });
    }
  };

  return (
    <aside
      className={`shrink-0 ${fillWidth ? "w-full" : "w-[22.4rem]"} ${GLASS_PANEL_CLASS}`}
    >
      <div className="px-3 py-2 border-b border-slate/20 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              className="w-6 h-6 object-contain shrink-0"
            />
          ) : null}
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate truncate">
            Assets
          </h3>
        </div>
        {showCloseButton && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate hover:text-ink hover:bg-slate/10"
            aria-label="Close"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="px-2 py-2 border-b border-slate/10 shrink-0 space-y-2">
        <div className="flex items-center gap-2">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search..."
            size="sm"
            className="flex-1 min-w-0"
          />
          <label
            htmlFor={inputId}
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              isUploading ? "bg-slate/30 text-slate cursor-not-allowed" : "bg-ink text-paper hover:bg-ink/90"
            }`}
          >
            {isUploading ? (
              <span className="w-3 h-3 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
            ) : (
              <PlusIcon className="w-3.5 h-3.5" />
            )}
            {isUploading ? "..." : "Upload"}
          </label>
          <input
            id={inputId}
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf"
            disabled={isUploading}
            className="sr-only"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setCategory(cat.key)}
              className={`px-2 py-0.5 text-[10px] rounded transition-colors ${
                category === cat.key
                  ? "bg-ink text-paper"
                  : "bg-slate/30 text-slate hover:bg-slate/50"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`flex-1 overflow-y-auto min-h-0 py-3 px-2 transition-colors ${
          isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isLoading ? (
          <div className="py-6 text-center">
            <div className="inline-block w-6 h-6 border-2 border-slate/30 border-t-slate rounded-full animate-spin" />
          </div>
        ) : assets.length === 0 ? (
          <div
            className={`py-6 text-center rounded-lg border-2 border-dashed transition-colors ${
              isDragging
                ? "border-plum/50 bg-plum/5 text-plum"
                : "border-slate/20 border-dashed text-slate/70"
            }`}
          >
            <p className="text-xs">
              {isDragging ? "Drop to upload" : "No assets yet"}
            </p>
            <p className="text-[10px] mt-1">
              {isDragging ? "Images & PDFs up to 10MB" : "Use Upload or drag files here"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {assets.map((asset) => (
              <AssetCardCompact
                key={asset.id}
                asset={asset}
                onDelete={handleDelete}
                onCategoryChange={handleCategoryChange}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
