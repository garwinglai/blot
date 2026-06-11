"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { PlusIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Modal, Button } from "@/components/ui";
import { mutate } from "swr";
import { PRODUCT_TYPE_OPTIONS, normalizeProductType } from "@/constants/productTypes";
import ReviewSummaryChip from "./ReviewSummaryChip";

const fmt = (cents) => (cents != null && cents > 0 ? (cents / 100).toFixed(2) : "0.00");
const AUTOSAVE_DELAY = 800;
const SKIP_CONFIRM_KEY = "blot-products-delete-skip-confirm";

// Format dollar amount with thousands separators (1234.5 → "1,234.50"). Blank → blank.
const formatMoney = (val) => {
  if (val === "" || val == null) return "";
  const num = parseFloat(val);
  if (isNaN(num)) return String(val);
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// Borderless cell — reveals as editable on hover/focus. Same look across cells.
const CELL = "w-full px-1.5 py-1 rounded border border-transparent bg-transparent hover:border-slate/15 hover:bg-paper focus:border-plum focus:bg-paper focus:ring-1 focus:ring-plum/15 outline-none transition-colors";

// Numeric cells use a flex wrapper so $/% sit adjacent to the right-aligned value.
// focus-within drives the focus ring since the input is no longer the wrapper.
const CELL_WRAPPER = "flex items-center justify-end gap-1 py-1 pr-1.5 rounded border border-transparent bg-transparent hover:border-slate/15 hover:bg-paper focus-within:border-plum focus-within:bg-paper focus-within:ring-1 focus-within:ring-plum/15 transition-colors";

const NUM_INPUT = "bg-transparent text-[12px] text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

// Grid layout — must stay in sync with the header in ProductManagementPanel.
// Numeric column widths fit the header label + sort arrow at uppercase 10px,
// and the largest realistic value ($9999.99 / 100%).
export const PRODUCT_GRID = "grid grid-cols-[28px_minmax(0,1fr)_76px_76px_72px_92px] gap-x-1.5 items-center";

export default function ProductRow({ product, images = [], onAddImages, onDelete, onSetDefaultImage, onRemoveImage, trackSave, onOpenReviews }) {
  const [name, setName] = useState(product.title || product.product_name || "");
  const [url, setUrl] = useState(product.product_url || "");
  const [price, setPrice] = useState(fmt(product.price_cents));
  // AOV is the bundle-aware basket total when this product converts. Blank
  // means "use price as conservative fallback" — Blot reads it that way.
  const [aov, setAov] = useState(product.aov_cents != null && product.aov_cents > 0 ? fmt(product.aov_cents) : "");
  const [margin, setMargin] = useState(String(product.margin_percent ?? 0));
  // Shopify-imported products may carry free-text productType (e.g. "Snowboards")
  // in this column. Anything outside our enum is treated as empty.
  const [productType, setProductType] = useState(normalizeProductType(product.product_type) || "");
  const [description, setDescription] = useState(product.description || "");
  const [showDescription, setShowDescription] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [priceFocused, setPriceFocused] = useState(false);
  const [aovFocused, setAovFocused] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showImagePopover, setShowImagePopover] = useState(false);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const timerRef = useRef(null);
  const mountedRef = useRef(false);
  const imageRef = useRef(null);
  // True only after the user edits a field by hand. Autosave gates on this so a
  // prop-driven reset (SWR revalidation below) can't fire a PATCH that clobbers
  // values written elsewhere — e.g. economics saved by chat (save_product_details).
  const userEditedRef = useRef(false);
  const markEdited = () => { userEditedRef.current = true; };

  useEffect(() => {
    if (!mountedRef.current) return;
    setName(product.title || product.product_name || "");
    setUrl(product.product_url || "");
    setPrice(fmt(product.price_cents));
    setAov(product.aov_cents != null && product.aov_cents > 0 ? fmt(product.aov_cents) : "");
    setMargin(String(product.margin_percent ?? 0));
    setProductType(normalizeProductType(product.product_type) || "");
    setDescription(product.description || "");
    // A prop-driven reset is not a user edit — clear the flag so the autosave
    // effect below skips the state changes this reset is about to trigger.
    userEditedRef.current = false;
  }, [product.price_cents, product.aov_cents, product.margin_percent, product.product_url, product.title, product.product_name, product.product_type, product.description]);

  const priceCents = Math.round(parseFloat(price || 0) * 100);
  // Blank AOV → null in DB so resolvers can detect "not set" and cascade.
  const aovCents = aov.trim() === "" ? null : Math.round(parseFloat(aov || 0) * 100);
  const marginPct = Math.round(parseFloat(margin || 0));
  const productId = product.shopify_product_id || product.id;
  const primary = images[0];
  const profitDollars = marginPct > 0 && priceCents > 0 ? ((priceCents * marginPct) / 10000).toFixed(2) : null;

  const save = useCallback(async () => {
    const run = async () => {
      await fetch("/api/shopify/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          price_cents: priceCents,
          aov_cents: aovCents,
          margin_percent: marginPct,
          title: name,
          product_url: url || null,
          product_type: productType || null,
          description: description.trim() || null,
        }),
      });
      mutate("shopify-products");
    };
    if (trackSave) await trackSave(run);
    else await run();
  }, [productId, priceCents, aovCents, marginPct, name, url, productType, description, trackSave]);

  useEffect(() => {
    if (!mountedRef.current) { mountedRef.current = true; return; }
    // Only autosave changes the user made by hand. Without this, a revalidation
    // that resets local state (effect above) would PATCH stale/blank values and
    // overwrite economics saved by chat (the AOV/type null-out bug).
    if (!userEditedRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, AUTOSAVE_DELAY);
    return () => clearTimeout(timerRef.current);
  }, [name, url, priceCents, aovCents, marginPct, productType, description]);

  useEffect(() => {
    if (!showImagePopover) return;
    const handler = (e) => {
      if (imageRef.current && !imageRef.current.contains(e.target)) setShowImagePopover(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showImagePopover]);

  const handleDragStart = (e) => {
    const pid = product.shopify_product_id || product.id;
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ type: "product", productId: product.dbId || pid, title: name || "Product", images: images || [] })
    );
    e.dataTransfer.setData("text/plain", `@${name || "Product"}`);
    e.dataTransfer.effectAllowed = "copy";
  };

  const requestDelete = () => {
    try { if (localStorage.getItem(SKIP_CONFIRM_KEY) === "true") { onDelete?.(productId); return; } } catch (_) {}
    setShowDeleteConfirm(true);
  };

  return (
    <div className="border-b border-slate/10 group relative">
      <div
        draggable
        onDragStart={handleDragStart}
        className={`${PRODUCT_GRID} px-3 py-2.5 hover:bg-slate/4 relative cursor-grab active:cursor-grabbing`}
      >
      {/* Image */}
      <div className="relative" ref={imageRef}>
        <button
          type="button"
          onClick={() => setShowImagePopover((v) => !v)}
          className="w-7 h-7 rounded overflow-hidden bg-slate/8 border border-slate/12 hover:border-plum/40 transition-colors flex items-center justify-center relative"
          aria-label="Manage images"
        >
          {primary ? (
            <img
              src={primary.url}
              alt={primary.name}
              className="w-full h-full object-cover opacity-0 transition-opacity"
              onLoad={(e) => e.target.classList.replace("opacity-0", "opacity-100")}
            />
          ) : (
            <PlusIcon className="w-3 h-3 text-slate/40" />
          )}
          {images.length > 1 && (
            <span className="absolute -bottom-0.5 -right-0.5 bg-coal/80 text-cream text-[8px] font-medium leading-none px-1 py-0.5 rounded-full">
              +{images.length - 1}
            </span>
          )}
        </button>
        {showImagePopover && (
          <div className="absolute left-0 top-full mt-1 z-50 bg-paper border border-slate/15 rounded-lg shadow-lg p-2 min-w-[240px]">
            {images.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {images.map((img, idx) => {
                  const isDefault = idx === 0;
                  return (
                    <div key={img.id} className="relative group/thumb">
                      <button
                        type="button"
                        onClick={() => { if (!isDefault) onSetDefaultImage?.(img.id); }}
                        className={`w-full aspect-square rounded overflow-hidden ${isDefault ? "ring-1 ring-plum" : "border border-slate/15 hover:border-plum/40"}`}
                        title={isDefault ? "Default image" : "Set as default"}
                      >
                        <img src={img.url} alt={img.name} className="w-full h-full object-cover" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onRemoveImage?.(img); }}
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-coal/80 text-cream opacity-0 group-hover/thumb:opacity-100 hover:bg-apricot transition-opacity flex items-center justify-center"
                        aria-label="Remove image"
                      >
                        <XMarkIcon className="w-2.5 h-2.5" />
                      </button>
                      {isDefault && (
                        <span className="absolute top-0 left-0 text-[8px] bg-plum text-cream px-1 leading-tight rounded-tl rounded-br">default</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => { onAddImages?.(); setShowImagePopover(false); }}
              className="w-full px-2 py-1.5 text-[11px] text-plum hover:bg-plum/5 rounded border border-dashed border-slate/20 hover:border-plum/40 flex items-center justify-center gap-1 transition-colors"
            >
              <PlusIcon className="w-3 h-3" /> Add images
            </button>
          </div>
        )}
      </div>

      {/* Product (name + URL) */}
      <div className="min-w-0">
        {isEditingName ? (
          <input
            type="text"
            value={name}
            onChange={(e) => { markEdited(); setName(e.target.value); }}
            onBlur={() => setIsEditingName(false)}
            onKeyDown={(e) => e.key === "Enter" && setIsEditingName(false)}
            autoFocus
            className={`${CELL} text-[13px] font-medium text-ink`}
          />
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <span
              onClick={() => setIsEditingName(true)}
              className="text-[13px] font-medium text-ink truncate cursor-text hover:text-plum transition-colors px-1.5 py-1 leading-tight min-w-0"
            >
              {name || "Untitled product"}
            </span>
            {onOpenReviews && product.id && (
              <ReviewSummaryChip
                summary={product.review_summary}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenReviews(product.id);
                }}
              />
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setShowDescription((v) => !v); }}
              className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                description.trim()
                  ? "border-plum/30 text-plum/80 hover:bg-plum/5"
                  : "border-slate/15 text-slate/45 hover:text-plum hover:border-plum/30 opacity-0 group-hover:opacity-100"
              }`}
              title={description.trim() ? "Edit description (Blot writes ad copy from this)" : "Add a description — Blot writes ad copy from this"}
            >
              {description.trim() ? "Description ✓" : "+ Description"}
            </button>
          </div>
        )}
        {isEditingUrl ? (
          <input
            type="url"
            value={url}
            onChange={(e) => { markEdited(); setUrl(e.target.value); }}
            onBlur={() => setIsEditingUrl(false)}
            onKeyDown={(e) => e.key === "Enter" && setIsEditingUrl(false)}
            autoFocus
            placeholder="https://yourstore.com/products/..."
            className={`${CELL} text-[10px] text-slate/70`}
          />
        ) : url ? (
          <p onClick={() => setIsEditingUrl(true)} className="text-[10px] text-slate/45 truncate cursor-text hover:text-plum/60 transition-colors px-1.5 leading-tight">
            {url.replace(/^https?:\/\//, "")}
          </p>
        ) : (
          <p onClick={() => setIsEditingUrl(true)} className="text-[10px] text-slate/30 truncate cursor-text hover:text-plum/60 transition-colors px-1.5 leading-tight opacity-0 group-hover:opacity-100">
            Add URL
          </p>
        )}
      </div>

      {/* Price */}
      <label className={CELL_WRAPPER} title="List price per unit">
        <span className="text-[11px] text-slate/40 select-none">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={priceFocused ? price : formatMoney(price)}
          onFocus={() => setPriceFocused(true)}
          onBlur={() => {
            setPriceFocused(false);
            setPrice(parseFloat(price || 0).toFixed(2));
          }}
          onChange={(e) => { markEdited(); setPrice(e.target.value.replace(/[^0-9.]/g, "")); }}
          className={`${NUM_INPUT} w-14 text-right`}
        />
      </label>

      {/* AOV */}
      <label className={CELL_WRAPPER} title="Average order value when this product converts. Leave blank to use Price.">
        <span className="text-[11px] text-slate/40 select-none">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={aovFocused ? aov : formatMoney(aov)}
          onFocus={() => setAovFocused(true)}
          onBlur={() => {
            setAovFocused(false);
            setAov(aov.trim() === "" ? "" : parseFloat(aov || 0).toFixed(2));
          }}
          onChange={(e) => { markEdited(); setAov(e.target.value.replace(/[^0-9.]/g, "")); }}
          className={`${NUM_INPUT} w-14 text-right`}
        />
      </label>

      {/* Margin */}
      <label className={CELL_WRAPPER} title={profitDollars ? `$${profitDollars} profit per sale` : "Profit margin"}>
        <input
          type="number"
          min="0"
          max="100"
          value={margin}
          onChange={(e) => { markEdited(); setMargin(e.target.value); }}
          className={`${NUM_INPUT} w-8 text-right`}
        />
        <span className="text-[11px] text-slate/40 select-none">%</span>
      </label>

      {/* Type */}
      <select
        value={productType}
        onChange={(e) => { markEdited(); setProductType(e.target.value); }}
        className={`${CELL} text-[11px] text-slate cursor-pointer truncate text-center`}
      >
        <option value="">—</option>
        {PRODUCT_TYPE_OPTIONS.map((t) => (
          <option key={t.value} value={t.value}>{t.label}</option>
        ))}
      </select>

      {/* Delete on row hover */}
      <button
        type="button"
        onClick={requestDelete}
        className="absolute right-0.5 top-1/2 -translate-y-1/2 p-1 rounded bg-paper border border-slate/10 text-slate/60 hover:bg-apricot hover:text-cream hover:border-apricot shadow-sm opacity-0 group-hover:opacity-100 transition-opacity"
        aria-label="Delete product"
      >
        <TrashIcon className="w-3 h-3" />
      </button>
      </div>

      {showDescription && (
        <div className="px-3 pb-3 -mt-0.5">
          <textarea
            value={description}
            onChange={(e) => { markEdited(); setDescription(e.target.value); }}
            rows={3}
            placeholder="What it is, in plain words — Blot writes ad copy from this. e.g. A 3D-printed jar that holds your pet's whiskers as a keepsake."
            className="w-full px-2.5 py-2 text-[12px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/35 outline-none focus:border-plum/40 transition-colors resize-y"
          />
        </div>
      )}

      <Modal isOpen={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} title="Delete product?" showCloseButton darkBackdrop maxWidth="max-w-sm">
        <p className="text-slate mb-4">
          Delete &quot;{name || "Untitled product"}&quot;? This cannot be undone.
        </p>
        <label className="flex items-center gap-2 mb-6 text-sm text-ink">
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(e) => setDontAskAgain(e.target.checked)}
            className="rounded border-slate/40 text-plum focus:ring-plum"
          />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => { setShowDeleteConfirm(false); setDontAskAgain(false); }}>Cancel</Button>
          <Button variant="danger" onClick={() => {
            try { if (dontAskAgain) localStorage.setItem(SKIP_CONFIRM_KEY, "true"); } catch (_) {}
            onDelete?.(productId);
            setShowDeleteConfirm(false);
          }}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
