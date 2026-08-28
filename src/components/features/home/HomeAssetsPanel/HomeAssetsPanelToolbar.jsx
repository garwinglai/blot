"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlassIcon, ArrowUpTrayIcon, FunnelIcon, ArrowDownTrayIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { SearchInput } from "@/components/ui";
import Tooltip from "@/components/ui/Tooltip";
import UploadSourcesPopover from "./UploadSourcesPopover";

const CATEGORY_OPTIONS = [
  { key: "all", label: "All" },
  { key: "image", label: "Images" },
  { key: "video", label: "Videos" },
  { key: "logo", label: "Logos" },
  { key: "product", label: "Products" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "people", label: "People" },
  { key: "general", label: "General" },
];

export default function HomeAssetsPanelToolbar({
  searchQuery,
  onSearchChange,
  category,
  onCategoryChange,
  onUpload,
  fileInputRef,
  inputId,
  isUploading,
  isCollapsed,
  onCanvaImport,
  onShopifyImport,
  canvaConnected,
  shopifyConnected,
  highlightUpload,
  onUploadClicked,
  selectedCount = 0,
  onBulkDownload,
  onBulkDelete,
  onClearSelection,
}) {
  const [showSearch, setShowSearch] = useState(false);
  const [popoutPos, setPopoutPos] = useState(null);
  const [showFilter, setShowFilter] = useState(false);
  const [filterPopoutPos, setFilterPopoutPos] = useState(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadPopoutPos, setUploadPopoutPos] = useState(null);
  const buttonRef = useRef(null);
  const portalRef = useRef(null);
  const filterRef = useRef(null);
  const filterBtnRef = useRef(null);
  const filterPortalRef = useRef(null);
  const uploadBtnRef = useRef(null);

  const toggleSearch = useCallback(() => {
    setShowSearch((v) => {
      if (!v && buttonRef.current) {
        const aside = buttonRef.current.closest("aside");
        const asideRect = aside.getBoundingClientRect();
        const btnRect = buttonRef.current.getBoundingClientRect();
        setPopoutPos({ top: btnRect.top + btnRect.height / 2, left: asideRect.right + 8 });
      }
      return !v;
    });
  }, []);

  const toggleFilter = useCallback(() => {
    setShowFilter((v) => {
      if (!v && filterBtnRef.current) {
        const aside = filterBtnRef.current.closest("aside");
        const asideRect = aside.getBoundingClientRect();
        const btnRect = filterBtnRef.current.getBoundingClientRect();
        setFilterPopoutPos({ top: btnRect.top, left: asideRect.right + 8 });
      }
      return !v;
    });
  }, []);

  const toggleUpload = useCallback(() => {
    setShowUpload((v) => {
      if (!v && uploadBtnRef.current && isCollapsed) {
        const aside = uploadBtnRef.current.closest("aside");
        const asideRect = aside.getBoundingClientRect();
        const btnRect = uploadBtnRef.current.getBoundingClientRect();
        setUploadPopoutPos({ top: btnRect.top, left: asideRect.right + 8 });
      }
      return !v;
    });
  }, [isCollapsed]);

  // Close search popout on click outside
  useEffect(() => {
    if (!showSearch) return;
    const handler = (e) => {
      if (buttonRef.current?.contains(e.target) || portalRef.current?.contains(e.target)) return;
      setShowSearch(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSearch]);

  // Close filter dropdown on click outside
  useEffect(() => {
    if (!showFilter) return;
    const handler = (e) => {
      if (filterRef.current?.contains(e.target) || filterBtnRef.current?.contains(e.target) || filterPortalRef.current?.contains(e.target)) return;
      setShowFilter(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showFilter]);

  const handleComputerUpload = () => fileInputRef.current?.click();

  const uploadButton = (
    <button
      ref={uploadBtnRef}
      type="button"
      onClick={() => { toggleUpload(); onUploadClicked?.(); }}
      className={`shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
        isUploading ? "border-slate/15 text-slate/35 cursor-not-allowed"
          : highlightUpload ? "border-plum text-plum animate-pulse"
          : "border-slate/15 text-slate hover:text-ink"
      }`}
      disabled={isUploading}
      aria-label="Upload"
    >
      {isUploading ? (
        <span className="w-4 h-4 border-2 border-slate/30 border-t-ink rounded-full animate-spin" />
      ) : (
        <ArrowUpTrayIcon className="w-4 h-4" />
      )}
    </button>
  );

  const hiddenInput = (
    <input
      id={inputId}
      type="file"
      ref={fileInputRef}
      onChange={onUpload}
      accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf,.mp4,.mov,.webm"
      multiple
      disabled={isUploading}
      className="sr-only"
    />
  );

  // Bulk actions — appear right of Upload once one or more assets are selected.
  const bulkActions = selectedCount > 0 && (
    <div className="shrink-0 flex items-center gap-1 pl-1.5 ml-0.5 border-l border-slate/15">
      <Tooltip label="Download">
        <button
          type="button"
          onClick={onBulkDownload}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-apricot/40 text-apricot-deep hover:bg-apricot hover:text-coal transition-colors"
          aria-label={`Download ${selectedCount} selected`}
        >
          <ArrowDownTrayIcon className="w-4 h-4" />
        </button>
      </Tooltip>
      <Tooltip label="Trash">
        <button
          type="button"
          onClick={onBulkDelete}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-apricot/40 text-apricot-deep hover:bg-apricot hover:text-coal transition-colors"
          aria-label={`Delete ${selectedCount} selected`}
        >
          <TrashIcon className="w-4 h-4" />
        </button>
      </Tooltip>
      <Tooltip label="Clear">
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex items-center justify-center w-7 h-9 rounded-lg text-slate hover:text-ink transition-colors"
          aria-label="Clear selection"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      </Tooltip>
    </div>
  );

  if (isCollapsed) {
    return (
      <div className="px-1.5 py-2 border-b border-slate/10 shrink-0">
        <div className="flex items-center justify-center gap-3">
          <button
            ref={buttonRef}
            type="button"
            onClick={toggleSearch}
            className="flex items-center justify-center p-1.5 rounded-lg text-slate hover:text-ink hover:bg-slate/10"
            aria-label="Search"
          >
            <MagnifyingGlassIcon className="w-3 h-3" />
          </button>
          {showSearch && popoutPos && createPortal(
            <div
              ref={portalRef}
              className="fixed z-[100] w-48 bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm p-1.5"
              style={{ top: popoutPos.top, left: popoutPos.left, transform: "translateY(-50%)" }}
            >
              <SearchInput value={searchQuery} onChange={onSearchChange} placeholder="Search..." size="sm" autoFocus />
            </div>,
            document.body,
          )}
          <button
            ref={filterBtnRef}
            type="button"
            onClick={toggleFilter}
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
              category !== "all" ? "border-ink text-ink" : "border-slate/15 text-slate hover:text-ink"
            }`}
            aria-label="Filter by category"
          >
            <FunnelIcon className="w-4 h-4" />
          </button>
          {showFilter && filterPopoutPos && createPortal(
            <div
              ref={filterPortalRef}
              className="fixed z-[100] min-w-[120px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1"
              style={{ top: filterPopoutPos.top, left: filterPopoutPos.left }}
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <button
                  key={cat.key}
                  onClick={() => { onCategoryChange(cat.key); setShowFilter(false); }}
                  className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${
                    category === cat.key ? "bg-coal/5 text-ink font-medium" : "text-slate hover:bg-slate/10 hover:text-ink"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>,
            document.body,
          )}
          {uploadButton}
          {showUpload && (
            <UploadSourcesPopover
              onClose={() => setShowUpload(false)}
              onComputerUpload={handleComputerUpload}
              onCanvaImport={onCanvaImport}
              onShopifyImport={onShopifyImport}
              canvaConnected={canvaConnected}
              shopifyConnected={shopifyConnected}
              position={uploadPopoutPos}
            />
          )}
          {bulkActions}
          {hiddenInput}
        </div>
      </div>
    );
  }

  return (
    <div className="px-2 py-2 border-b border-slate/10 shrink-0">
      <div className="flex items-center gap-1.5">
        <SearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search..."
          size="sm"
          className="flex-1 min-w-0"
        />
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => setShowFilter((v) => !v)}
            className={`shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
              category !== "all" ? "border-ink text-ink" : "border-slate/15 text-slate hover:text-ink"
            }`}
            aria-label="Filter by category"
          >
            <FunnelIcon className="w-4 h-4" />
          </button>
          {showFilter && (
            <div className="absolute right-0 top-full mt-1 z-50 min-w-[120px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
              {CATEGORY_OPTIONS.map((cat) => (
                <button
                  key={cat.key}
                  onClick={() => { onCategoryChange(cat.key); setShowFilter(false); }}
                  className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${
                    category === cat.key ? "bg-coal/5 text-ink font-medium" : "text-slate hover:bg-slate/10 hover:text-ink"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="relative">
          {uploadButton}
          {showUpload && (
            <UploadSourcesPopover
              onClose={() => setShowUpload(false)}
              onComputerUpload={handleComputerUpload}
              onCanvaImport={onCanvaImport}
              onShopifyImport={onShopifyImport}
              canvaConnected={canvaConnected}
              shopifyConnected={shopifyConnected}
              position="absolute"
            />
          )}
        </div>
        {bulkActions}
        {hiddenInput}
      </div>
    </div>
  );
}
