"use client";

import { useState, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { MagnifyingGlassIcon, CheckIcon, ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { useAssets, useIntegrations } from "@/hooks";
import { ModalPortal } from "@/components/ui";
import UploadSourcesPopover from "./UploadSourcesPopover";

const CanvaImportModal = lazy(() => import("./CanvaImportModal/CanvaImportModal"));
const ShopifyImportModal = lazy(() => import("./ShopifyImportModal/ShopifyImportModal"));

/**
 * Image picker modal — pick brand assets, upload new ones, or import from Canva/Shopify.
 *
 * `single` is how products use it: a product holds one image, so picking is a
 * choice rather than a collection and the previous pick is replaced. `onSelect`
 * is handed an array either way, so both callers read `assets[0]` the same.
 */
export default function ProductImagePicker({ onSelect, onClose, single = false }) {
  const { rawAssets, handleFileChange, isUploading, fileInputRef } = useAssets();
  const { integrations } = useIntegrations();
  const canvaConnected = integrations.some((i) => i.platform === "canva");
  const shopifyConnected = integrations.some((i) => i.platform === "shopify");

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [showUpload, setShowUpload] = useState(false);
  const [canvaOpen, setCanvaOpen] = useState(false);
  const [shopifyOpen, setShopifyOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const uploadBtnRef = useRef(null);

  const images = useMemo(() => {
    const imgs = (rawAssets || []).filter((a) => a.file_type === "image" && a.url);
    if (!search) return imgs;
    const q = search.toLowerCase();
    return imgs.filter((a) => (a.name || a.file_name || "").toLowerCase().includes(q));
  }, [rawAssets, search]);

  const toggleSelect = (asset) => {
    setSelected((prev) => {
      if (single) return prev.has(asset.id) ? new Set() : new Set([asset.id]);
      const next = new Set(prev);
      if (next.has(asset.id)) next.delete(asset.id);
      else next.add(asset.id);
      return next;
    });
  };

  const handleDone = () => {
    const chosen = images.filter((a) => selected.has(a.id));
    onSelect(chosen);
  };

  const handleComputerUpload = () => fileInputRef.current?.click();

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading) setIsDragging(true);
  }, [isUploading]);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    const files = Array.from(e.dataTransfer.files || []);
    const accepted = files.filter((f) => /\.(jpe?g|png|gif|webp|svg)$/i.test(f.name));
    if (accepted.length > 0) handleFileChange({ target: { files: accepted } });
  }, [isUploading, handleFileChange]);

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-coal/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-lg mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-3">
          <h3 className="text-lg font-medium text-ink text-center">{single ? "Choose the product image" : "Select Images"}</h3>
          <p className="mt-1.5 text-[12px] text-slate text-center max-w-sm mx-auto">
            {single
              ? "One clean photo of the product, on no background. That is what Blot builds ads from, so a plain shot gives it the most to work with."
              : "A plain product photo works best. Use the product on a clean, simple background. You can add lifestyle shots too, but plain shots give Blot the most to work with when building ads."}
          </p>
        </div>

        <div className="mx-4 mb-4 bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
          {/* Search + Upload */}
          <div className="border-b border-silver/30 p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search assets..."
                  autoFocus
                  className="w-full pl-8 pr-3 py-1.5 bg-paper border border-silver/50 rounded-lg text-xs text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
                />
              </div>
              <div className="relative">
                <button
                  ref={uploadBtnRef}
                  type="button"
                  onClick={() => setShowUpload((v) => !v)}
                  className={`shrink-0 flex items-center justify-center p-1.5 rounded-lg transition-colors ${
                    isUploading
                      ? "bg-slate/30 text-slate cursor-not-allowed"
                      : "bg-coal text-cream hover:bg-coal/90"
                  }`}
                  disabled={isUploading}
                  aria-label="Upload"
                >
                  {isUploading ? (
                    <span className="w-3.5 h-3.5 border-2 border-cream/30 border-t-paper rounded-full animate-spin" />
                  ) : (
                    <ArrowUpTrayIcon className="w-3.5 h-3.5" />
                  )}
                </button>
                {showUpload && (
                  <UploadSourcesPopover
                    onClose={() => setShowUpload(false)}
                    onComputerUpload={handleComputerUpload}
                    onCanvaImport={() => setCanvaOpen(true)}
                    onShopifyImport={() => setShopifyOpen(true)}
                    canvaConnected={canvaConnected}
                    shopifyConnected={shopifyConnected}
                    position="absolute"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Grid with drag-and-drop */}
          <div
            className={`p-3 max-h-[260px] overflow-y-auto transition-colors ${
              isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
            }`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {images.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-sm text-slate">
                  {isDragging ? "Drop images to upload" : search ? "No matches found" : "No image assets yet"}
                </p>
                <p className="text-[11px] text-slate/40 mt-1">
                  {!isDragging && !search && "Upload or drag images here"}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {images.map((asset) => {
                  const isSelected = selected.has(asset.id);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => toggleSelect(asset)}
                      className={`group rounded-lg overflow-hidden transition-all border ${
                        isSelected
                          ? "border-plum ring-2 ring-plum/30 shadow-md"
                          : "border-silver/50 hover:border-slate hover:shadow-sm"
                      }`}
                    >
                      <div className="aspect-square bg-silver/50 flex items-center justify-center overflow-hidden relative">
                        <img
                          src={asset.thumb_url || asset.url}
                          alt={asset.name || asset.file_name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            if (asset.url && e.currentTarget.src !== asset.url) e.currentTarget.src = asset.url;
                          }}
                        />
                        {isSelected && (
                          <div className="absolute inset-0 bg-plum/20 flex items-center justify-center">
                            <div className="w-6 h-6 rounded-full bg-plum flex items-center justify-center">
                              <CheckIcon className="w-4 h-4 text-white" />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="p-1.5 border-t border-silver/50">
                        <p className="text-[10px] text-ink truncate">{asset.name || asset.file_name}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 pb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-slate">
              {single
                ? selected.size > 0 ? "1 selected" : "Pick one image"
                : selected.size > 0 ? `${selected.size} selected` : "Select images to add"}
            </span>
            {!single && images.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (selected.size === images.length) setSelected(new Set());
                  else setSelected(new Set(images.map((a) => a.id)));
                }}
                className="text-[12px] text-plum hover:text-plum/80 font-medium transition-colors"
              >
                {selected.size === images.length ? "Deselect all" : "Select all"}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-[12px] font-medium text-slate hover:text-ink rounded-lg hover:bg-slate/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDone}
              disabled={selected.size === 0}
              className="px-4 py-1.5 text-[12px] font-medium text-on-plum bg-plum hover:bg-plum/90 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {single ? "Use image" : `Add ${selected.size > 0 ? `(${selected.size})` : ""}`}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".jpg,.jpeg,.png,.gif,.webp,.svg"
        multiple
        className="sr-only"
      />

      {/* Import modals */}
      {canvaOpen && (
        <Suspense fallback={null}>
          <CanvaImportModal isOpen={canvaOpen} onClose={() => setCanvaOpen(false)} />
        </Suspense>
      )}
      {shopifyOpen && (
        <Suspense fallback={null}>
          <ShopifyImportModal isOpen={shopifyOpen} onClose={() => setShopifyOpen(false)} saveToProducts={false} />
        </Suspense>
      )}
    </div>
    </ModalPortal>
  );
}
