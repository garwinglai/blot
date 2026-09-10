"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlassIcon, ArrowUpTrayIcon, FunnelIcon, ArrowDownTrayIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { SearchInput, IconButton, MenuItem } from "@/components/ui";
import Tooltip from "@/components/ui/Tooltip";
import UploadSourcesPopover from "./UploadSourcesPopover";

// The upload button's busy state. IconButton sizes whatever it is handed, so
// this is a component like the icon it replaces rather than a branch in JSX.
const UploadSpinner = ({ className }) => (
  <span className={`block rounded-full border-2 border-slate/30 border-t-ink animate-spin ${className}`} />
);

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
    <IconButton
      ref={uploadBtnRef}
      icon={isUploading ? UploadSpinner : ArrowUpTrayIcon}
      label="Upload"
      variant="outline"
      size="md"
      onClick={() => { toggleUpload(); onUploadClicked?.(); }}
      disabled={isUploading}
      className={highlightUpload && !isUploading ? "border-plum text-plum animate-pulse" : ""}
    />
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
      {/* ⚠️ DOWNLOAD IS NOT DESTRUCTIVE AND USED TO LOOK LIKE IT WAS. Both of
          these wore `border-apricot/40 text-apricot-deep`, and apricot is the
          token this product reserves for error and destructive — so the button
          that saves a copy and the button that deletes the originals were the
          same button, side by side, on a multi-select. Download is neutral now
          and only Trash is apricot. */}
      <Tooltip label="Download">
        <IconButton
          icon={ArrowDownTrayIcon}
          label={`Download ${selectedCount} selected`}
          title={null}
          variant="outline"
          size="md"
          onClick={onBulkDownload}
        />
      </Tooltip>
      <Tooltip label="Trash">
        <IconButton
          icon={TrashIcon}
          label={`Delete ${selectedCount} selected`}
          title={null}
          variant="danger"
          size="md"
          onClick={onBulkDelete}
        />
      </Tooltip>
      <Tooltip label="Clear">
        <IconButton
          icon={XMarkIcon}
          label="Clear selection"
          title={null}
          size="md"
          onClick={onClearSelection}
        />
      </Tooltip>
    </div>
  );

  if (isCollapsed) {
    return (
      <div className="px-1.5 py-2 border-b border-slate/10 shrink-0">
        <div className="flex items-center justify-center gap-3">
          {/* Square and the same 36px as the Filter and Upload buttons beside
              it. It was `p-1.5` around a 12px icon, so it sat a head shorter
              than its two neighbours in a row of three. */}
          <IconButton
            ref={buttonRef}
            icon={MagnifyingGlassIcon}
            label="Search"
            size="md"
            onClick={toggleSearch}
          />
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
          <IconButton
            ref={filterBtnRef}
            icon={FunnelIcon}
            label="Filter by category"
            variant="outline"
            size="md"
            onClick={toggleFilter}
            className={category !== "all" ? "border-plum text-plum" : ""}
          />
          {showFilter && filterPopoutPos && createPortal(
            <div
              ref={filterPortalRef}
              className="fixed z-[100] min-w-[120px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1"
              style={{ top: filterPopoutPos.top, left: filterPopoutPos.left }}
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <MenuItem
                  key={cat.key}
                  selected={category === cat.key}
                  onClick={() => { onCategoryChange(cat.key); setShowFilter(false); }}
                >
                  {cat.label}
                </MenuItem>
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
          // md, because the Filter and Upload buttons to its right are md. This
          // was sm against two 36px buttons — a field a head shorter than its
          // own row. See CONTROL_HEIGHTS.
          size="md"
          className="flex-1 min-w-0"
        />
        <div className="relative" ref={filterRef}>
          <IconButton
            icon={FunnelIcon}
            label="Filter by category"
            variant="outline"
            size="md"
            onClick={() => setShowFilter((v) => !v)}
            className={category !== "all" ? "border-plum text-plum" : ""}
          />
          {showFilter && (
            <div className="absolute right-0 top-full mt-1 z-50 min-w-[120px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
              {CATEGORY_OPTIONS.map((cat) => (
                <MenuItem
                  key={cat.key}
                  selected={category === cat.key}
                  onClick={() => { onCategoryChange(cat.key); setShowFilter(false); }}
                >
                  {cat.label}
                </MenuItem>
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
