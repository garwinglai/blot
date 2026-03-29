"use client";

import { useState, useRef, useEffect } from "react";
import { mutate } from "swr";
import { TrashIcon, DocumentIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { DeleteConfirmModal, getSkipDeleteConfirm } from "./DeleteConfirmModal";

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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [price, setPrice] = useState(
    asset.price_cents != null ? (asset.price_cents / 100).toFixed(2) : ""
  );
  const [margin, setMargin] = useState(
    asset.margin_percent != null ? String(asset.margin_percent) : ""
  );
  const inputRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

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
    if (getSkipDeleteConfirm()) {
      onDelete(asset.id);
    } else {
      setShowDeleteModal(true);
    }
  };

  const confirmDelete = () => {
    setShowDeleteModal(false);
    onDelete(asset.id);
  };

  const savePrice = async () => {
    const cents = price ? Math.round(parseFloat(price) * 100) : null;
    if (cents === asset.price_cents) return;
    try {
      const res = await fetch(`/api/assets/${asset.id}/price`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceCents: cents }),
      });
      if (res.ok) mutate("assets");
    } catch (err) {
      console.error("[AssetCard] Price save failed:", err);
    }
  };

  const saveMargin = async () => {
    const pct = margin ? parseFloat(margin) : null;
    if (pct === asset.margin_percent) return;
    try {
      const res = await fetch(`/api/assets/${asset.id}/margin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marginPercent: pct }),
      });
      if (res.ok) mutate("assets");
    } catch (err) {
      console.error("[AssetCard] Margin save failed:", err);
    }
  };

  const handleFieldKeyDown = (e) => {
    if (e.key === "Enter") e.target.blur();
  };

  const handleCategoryChange = async (newCategory) => {
    setShowCategoryMenu(false);
    try {
      await onCategoryChange(asset.id, newCategory);
    } catch (error) {
      console.error("Failed to update category:", error);
    }
  };

  const isImage = asset.type === "image";
  const currentCategory = asset.isLogo ? "logo" : (asset.assetCategory || "general");
  const showPricing = currentCategory !== "logo";

  return (
    <div className="group relative flex flex-row bg-silver/20 rounded-xl overflow-visible transition-all hover:shadow-sm">
      {/* Image — left */}
      <div
        className="relative w-24 h-24 shrink-0 bg-silver/50 flex items-center justify-center overflow-hidden rounded-l-xl hover:opacity-90 transition-opacity"
        onClick={() => onOpen(asset)}
      >
        {isImage && asset.url ? (
          <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
        ) : (
          <DocumentIcon className="w-8 h-8 text-slate" />
        )}

        {/* Category badge */}
        <div className="absolute top-1.5 right-1.5" ref={menuRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setShowCategoryMenu(!showCategoryMenu); }}
            className="flex items-center gap-0.5 px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-wider bg-white/90 hover:bg-white text-slate rounded shadow-sm transition-colors"
          >
            {currentCategory}
            <ChevronDownIcon className="w-2.5 h-2.5" />
          </button>

          {showCategoryMenu && (
            <div className="absolute top-full right-0 mt-0.5 bg-white border border-silver rounded shadow-lg overflow-hidden z-50 min-w-[80px]">
              {CATEGORY_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={(e) => { e.stopPropagation(); handleCategoryChange(opt.value); }}
                  className={`w-full text-left px-2 py-1 text-[10px] hover:bg-silver/50 transition-colors ${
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

      {/* Content — right */}
      <div className="flex-1 min-w-0 p-3 flex flex-col justify-between">
        <div>
          {/* Name */}
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onBlur={handleSave}
              onKeyDown={handleKeyDown}
              className="w-full text-sm font-medium text-ink bg-silver/50 px-1.5 py-0.5 rounded outline-none focus:ring-1 focus:ring-plum"
            />
          ) : (
            <p
              className="text-sm font-medium text-ink truncate hover:text-plum transition-colors"
              onClick={(e) => { e.stopPropagation(); setEditName(asset.name); setIsEditing(true); }}
              title="Click to rename"
            >
              {asset.name}
            </p>
          )}

        </div>

        {/* Price + Margin */}
        {showPricing && (
          <div className="flex flex-col gap-1 mt-1.5">
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate">Price $</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onBlur={savePrice}
                onKeyDown={handleFieldKeyDown}
                placeholder="0.00"
                className="w-14 text-[11px] bg-transparent border-b border-silver/40 focus:border-plum outline-none py-0.5 text-ink placeholder:text-slate/40"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate">Margin</span>
              <input
                type="number"
                step="1"
                min="0"
                max="100"
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
                onBlur={saveMargin}
                onKeyDown={handleFieldKeyDown}
                placeholder="0"
                className="w-10 text-[11px] bg-transparent border-b border-silver/40 focus:border-plum outline-none py-0.5 text-ink placeholder:text-slate/40"
              />
              <span className="text-[11px] text-slate">%</span>
            </div>
          </div>
        )}
      </div>

      {/* Delete — top right */}
      <button
        onClick={handleDelete}
        className="absolute top-2 right-2 text-slate hover:text-apricot transition-colors p-1 opacity-0 group-hover:opacity-100"
        title="Delete asset"
      >
        <TrashIcon className="w-3.5 h-3.5" />
      </button>

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        assetName={asset.name}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteModal(false)}
      />
    </div>
  );
}
