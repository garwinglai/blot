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
    <div className="group relative bg-paper border border-silver rounded-xl overflow-hidden transition-all hover:border-slate hover:shadow-sm">
      {/* Image preview */}
      <div
        className="aspect-square bg-silver/50 flex items-center justify-center cursor-pointer overflow-hidden relative"
        onClick={() => onOpen(asset)}
      >
        {isImage && asset.url ? (
          <img src={asset.url} alt={asset.name} className="w-full h-full object-contain" />
        ) : (
          <DocumentIcon className="w-12 h-12 text-slate" />
        )}

        {/* Category badge */}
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
        {/* Product name */}
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onBlur={handleSave}
            onKeyDown={handleKeyDown}
            className="w-full text-sm font-medium text-ink bg-silver/50 px-2 py-0.5 rounded outline-none focus:ring-1 focus:ring-plum"
          />
        ) : (
          <p
            className="text-sm font-medium text-ink truncate cursor-pointer hover:text-plum transition-colors"
            onClick={(e) => { e.stopPropagation(); setEditName(asset.name); setIsEditing(true); }}
            title="Click to rename"
          >
            {asset.name}
          </p>
        )}

        {/* Size */}
        <p className="text-xs text-slate mt-1">{asset.size}</p>

        {/* Price */}
        {showPricing && (
          <div className="flex items-center gap-1 mt-1.5">
            <span className="text-xs text-slate w-10">Price</span>
            <div className="flex items-center gap-0.5">
              <span className="text-xs text-slate">$</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onBlur={savePrice}
                onKeyDown={handleFieldKeyDown}
                placeholder="0.00"
                className="w-16 text-xs bg-transparent border-b border-silver/40 focus:border-plum outline-none py-0.5 text-ink placeholder:text-slate/40"
              />
            </div>
          </div>
        )}

        {/* Margin */}
        {showPricing && (
          <div className="flex items-center gap-1 mt-1.5">
            <span className="text-xs text-slate w-10">Margin</span>
            <div className="flex items-center gap-0.5">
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
                className="w-12 text-xs bg-transparent border-b border-silver/40 focus:border-plum outline-none py-0.5 text-ink placeholder:text-slate/40"
              />
              <span className="text-xs text-slate">%</span>
            </div>
          </div>
        )}

        {/* Delete icon — bottom right */}
        <div className="flex justify-end mt-2">
          <button
            onClick={handleDelete}
            className="text-slate hover:text-apricot transition-colors p-0.5 opacity-0 group-hover:opacity-100"
            title="Delete asset"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        assetName={asset.name}
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteModal(false)}
      />
    </div>
  );
}
