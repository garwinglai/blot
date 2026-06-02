"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { PhotoIcon, DocumentIcon, ChevronDownIcon, TrashIcon, PlayIcon, ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Modal, Button } from "@/components/ui";

const CARD_CATEGORIES = [
  { value: "logo", label: "Logo" },
  { value: "product", label: "Product" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "general", label: "General" },
];

const STORAGE_KEY = "blot-assets-delete-skip-confirm";

export default function AssetCardCompact({ asset, onRename, onDelete, onCategoryChange }) {
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!showCategoryMenu) return;
    const fn = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowCategoryMenu(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, [showCategoryMenu]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleNameClick = useCallback((e) => {
    e.stopPropagation();
    setIsEditing(true);
    setEditValue(asset.name || "");
  }, [asset.name]);

  const handleNameSave = useCallback(async () => {
    const trimmed = editValue?.trim() || "";
    if (!trimmed || trimmed === asset.name) {
      setIsEditing(false);
      setEditValue("");
      return;
    }
    try {
      await onRename?.(asset.id, trimmed);
      setIsEditing(false);
      setEditValue("");
    } catch {
      alert("Failed to rename");
    }
  }, [asset.id, asset.name, editValue, onRename]);

  const handleNameCancel = useCallback(() => {
    setIsEditing(false);
    setEditValue(asset.name || "");
  }, [asset.name]);

  const handleNameKeyDown = useCallback(
    (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleNameSave();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleNameCancel();
      }
    },
    [handleNameSave, handleNameCancel]
  );

  const handleDeleteClick = useCallback(
    (e) => {
      e.stopPropagation();
      try {
        if (localStorage.getItem(STORAGE_KEY) === "true") {
          onDelete?.(asset.id);
          return;
        }
      } catch (_) {}
      setShowDeleteConfirm(true);
      setDontAskAgain(false);
    },
    [asset.id, onDelete]
  );

  const handleConfirmDelete = useCallback(() => {
    try {
      if (dontAskAgain) localStorage.setItem(STORAGE_KEY, "true");
    } catch (_) {}
    onDelete?.(asset.id);
    setShowDeleteConfirm(false);
  }, [asset.id, dontAskAgain, onDelete]);

  const handleCancelDelete = useCallback(() => {
    setShowDeleteConfirm(false);
    setDontAskAgain(false);
  }, []);

  const handleDownload = useCallback(
    async (e) => {
      e.stopPropagation();
      if (!asset.url) return;
      try {
        // Fetch as a blob so cross-origin signed URLs download instead of
        // navigating, and the saved file keeps the asset's name.
        const res = await fetch(asset.url);
        const blob = await res.blob();
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = asset.name || "download";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(href);
      } catch {
        // Fall back to opening the asset in a new tab if the blob fetch fails.
        window.open(asset.url, "_blank");
      }
    },
    [asset.url, asset.name]
  );

  const handleCategoryChange = async (newCategory) => {
    setShowCategoryMenu(false);
    try {
      await onCategoryChange(asset.id, newCategory);
    } catch {
      alert("Failed to update category");
    }
  };

  const isImage = asset.type === "image";
  const isVideo = asset.type === "video";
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
        className={`relative aspect-square bg-silver/30 rounded-lg overflow-visible ${
          (isImage || isVideo) && asset.url ? "cursor-pointer" : ""
        } ${isImage && asset.url ? "active:cursor-grabbing" : ""}`}
        draggable={isImage && !!asset.url}
        onDragStart={handleDragStart}
        onClick={() => { if ((isImage || isVideo) && asset.url) setShowPreview(true); }}
      >
        <div className="absolute inset-0 rounded-lg overflow-hidden">
          {isImage && asset.url ? (
            <img
              src={asset.url}
              alt={asset.name}
              className="w-full h-full object-cover opacity-0 transition-opacity duration-200"
              onLoad={(e) => e.target.classList.replace("opacity-0", "opacity-100")}
            />
          ) : isImage ? (
            <PhotoIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
          ) : isVideo && asset.url ? (
            <>
              <video
                src={`${asset.url}#t=0.1`}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 m-auto flex items-center justify-center w-7 h-7 rounded-full bg-coal/60">
                <PlayIcon className="w-4 h-4 text-cream" />
              </span>
            </>
          ) : isVideo ? (
            <PlayIcon className="w-10 h-10 text-slate absolute inset-0 m-auto" />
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

        {asset.url && (
          <button
            type="button"
            onClick={handleDownload}
            className="absolute bottom-1 left-1 p-1.5 rounded bg-white/90 text-slate hover:bg-coal hover:text-cream transition-colors opacity-0 group-hover:opacity-100 shadow-sm"
            aria-label="Download"
          >
            <ArrowDownTrayIcon className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleDeleteClick}
          className="absolute bottom-1 right-1 p-1.5 rounded bg-white/90 text-slate hover:bg-apricot hover:text-cream transition-colors opacity-0 group-hover:opacity-100 shadow-sm"
          aria-label="Delete"
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="mt-1.5 min-h-[10px] px-0.5 space-y-0">
        {/* Name row */}
        <div className="min-h-[16px]">
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={handleNameKeyDown}
              onBlur={handleNameSave}
              className="w-full min-w-0 text-[10px] text-ink bg-silver/30 border border-slate/30 rounded px-1 py-0.5 text-left focus:outline-none focus:ring-1 focus:ring-plum focus:border-plum"
            />
          ) : (
            <div
              onClick={handleNameClick}
              className="group/name relative w-full min-w-0 overflow-hidden"
            >
              <p className="text-[10px] text-ink truncate text-left transition-opacity group-hover/name:opacity-0">
                {asset.name}
              </p>
              <p className="absolute inset-0 flex items-center min-w-0 text-[10px] opacity-0 transition-opacity group-hover/name:opacity-100">
                <span className="nav-glow-text !font-normal truncate block text-left w-full">
                  {asset.name}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title={asset.name}
        showCloseButton
        darkBackdrop
        maxWidth="max-w-3xl"
      >
        {isVideo ? (
          <video
            src={asset.url}
            controls
            autoPlay
            playsInline
            className="w-full max-h-[70vh] rounded-lg bg-coal"
          />
        ) : (
          <img
            src={asset.url}
            alt={asset.name}
            className="w-full max-h-[70vh] object-contain rounded-lg"
          />
        )}
      </Modal>

      <Modal
        isOpen={showDeleteConfirm}
        onClose={handleCancelDelete}
        title="Delete asset?"
        showCloseButton
        darkBackdrop
        maxWidth="max-w-sm"
      >
        <p className="text-slate mb-4">
          Delete &quot;{asset.name}&quot;? This cannot be undone.
        </p>
        <label className="flex items-center gap-2 mb-6  text-sm text-ink">
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(e) => setDontAskAgain(e.target.checked)}
            className="rounded border-slate/40 text-plum focus:ring-plum"
          />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={handleCancelDelete}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
