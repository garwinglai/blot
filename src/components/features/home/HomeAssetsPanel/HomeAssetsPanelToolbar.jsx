"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { PlusIcon, MagnifyingGlassIcon, ArrowUpTrayIcon, FunnelIcon } from "@heroicons/react/24/outline";
import { SearchInput } from "@/components/ui";

const CATEGORY_OPTIONS = [
  { key: "all", label: "All" },
  { key: "logo", label: "Logos" },
  { key: "product", label: "Products" },
  { key: "lifestyle", label: "Lifestyle" },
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
}) {
  const [showSearch, setShowSearch] = useState(false);
  const [popoutPos, setPopoutPos] = useState(null);
  const [showFilter, setShowFilter] = useState(false);
  const [filterPopoutPos, setFilterPopoutPos] = useState(null);
  const buttonRef = useRef(null);
  const portalRef = useRef(null);
  const filterRef = useRef(null);
  const filterBtnRef = useRef(null);
  const filterPortalRef = useRef(null);

  // Compute popout position when search opens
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

  // Toggle filter popout in collapsed mode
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

  // Close search popout on click outside
  useEffect(() => {
    if (!showSearch) return;
    const handler = (e) => {
      if (
        buttonRef.current?.contains(e.target) ||
        portalRef.current?.contains(e.target)
      ) return;
      setShowSearch(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSearch]);

  // Close filter dropdown on click outside
  useEffect(() => {
    if (!showFilter) return;
    const handler = (e) => {
      if (
        filterRef.current?.contains(e.target) ||
        filterBtnRef.current?.contains(e.target) ||
        filterPortalRef.current?.contains(e.target)
      ) return;
      setShowFilter(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showFilter]);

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
              <SearchInput
                value={searchQuery}
                onChange={onSearchChange}
                placeholder="Search..."
                size="sm"
                autoFocus
                className=""
              />
            </div>,
            document.body,
          )}
          <button
            ref={filterBtnRef}
            type="button"
            onClick={toggleFilter}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-colors ${
              category !== "all"
                ? "bg-ink text-paper"
                : "text-slate hover:text-ink hover:bg-slate/10"
            }`}
            aria-label="Filter by category"
          >
            <FunnelIcon className="w-3 h-3" />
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
                    category === cat.key
                      ? "bg-ink/5 text-ink font-medium"
                      : "text-slate hover:bg-slate/10 hover:text-ink"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>,
            document.body,
          )}
          <label
            htmlFor={inputId}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
              isUploading ? "bg-slate/30 text-slate cursor-not-allowed" : "bg-ink text-paper hover:bg-ink/90"
            }`}
            aria-label="Upload"
          >
            {isUploading ? (
              <span className="w-4 h-4 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
            ) : (
              <ArrowUpTrayIcon className="w-3 h-3" />
            )}
          </label>
          <input
            id={inputId}
            type="file"
            ref={fileInputRef}
            onChange={onUpload}
            accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf"
            disabled={isUploading}
            className="sr-only"
          />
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
            className={`shrink-0 flex items-center justify-center p-1.5 rounded-lg transition-colors ${
              category !== "all"
                ? "bg-ink text-paper"
                : "text-slate hover:text-ink hover:bg-slate/10"
            }`}
            aria-label="Filter by category"
          >
            <FunnelIcon className="w-3.5 h-3.5" />
          </button>
          {showFilter && (
            <div className="absolute right-0 top-full mt-1 z-50 min-w-[120px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
              {CATEGORY_OPTIONS.map((cat) => (
                <button
                  key={cat.key}
                  onClick={() => { onCategoryChange(cat.key); setShowFilter(false); }}
                  className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${
                    category === cat.key
                      ? "bg-ink/5 text-ink font-medium"
                      : "text-slate hover:bg-slate/10 hover:text-ink"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <label
          htmlFor={inputId}
          className={`shrink-0 inline-flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
            isUploading ? "bg-slate/30 text-slate cursor-not-allowed" : "bg-ink text-paper hover:bg-ink/90"
          }`}
          aria-label="Upload"
        >
          {isUploading ? (
            <span className="w-3.5 h-3.5 border-2 border-paper/30 border-t-paper rounded-full animate-spin" />
          ) : (
            <ArrowUpTrayIcon className="w-3.5 h-3.5" />
          )}
        </label>
        <input
          id={inputId}
          type="file"
          ref={fileInputRef}
          onChange={onUpload}
          accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf"
          disabled={isUploading}
          className="sr-only"
        />
      </div>
    </div>
  );
}
