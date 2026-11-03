"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { PhotoIcon, XMarkIcon, ArrowTopRightOnSquareIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { mutate } from "swr";
import { Button, IconButton } from "@/components/ui";
import { PRODUCT_TYPE_OPTIONS, normalizeProductType } from "@/constants/productTypes";
import { valueFieldFor } from "@/constants/productValueField";
import ProductNumberField from "./ProductNumberField";
import { CELL, CELL_WRAPPER, FIELD_LABEL, LINK_FIELD } from "./productRowStyles";

const fmt = (cents) => (cents != null && cents > 0 ? (cents / 100).toFixed(2) : "0.00");
const AUTOSAVE_DELAY = 800;

// Format dollar amount with thousands separators (1234.5 → "1,234.50"). Blank → blank.
const formatMoney = (val) => {
  if (val === "" || val == null) return "";
  const num = parseFloat(val);
  if (isNaN(num)) return String(val);
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// Wide-layout column template — the header (ProductManagementPanel) and each row
// share it so their columns stay aligned. Numeric widths fit the uppercase label
// + sort arrow and the largest realistic value ($9999.99 / 100%).
export const PRODUCT_COLS = "grid-cols-[56px_minmax(0,1fr)_92px_92px_76px_120px]";

// Row layout is `.product-row-grid` (globals.css): a compact card on narrow
// panels (image + name, then a 2x2 of the economics fields) and the aligned
// 6-column table row on wide ones. It's CSS-driven via the @container/prow on the
// panel scroll wrapper because a custom grid-template with a comma can't go
// through a Tailwind CQ variant. Children are placed by their data-cell attribute
// (img/name/price/aov/margin/type).

// A click lands on the row's own background or on the product name; anything
// that is its own control keeps its own behaviour.
const CONTROLS = "input, select, textarea, button, a, label";

export default function ProductRow({ product, images = [], onChangeImage, selected = false, onToggleSelect, onRemoveImage, onOpenDetails, trackSave }) {
  const [name, setName] = useState(product.title || product.product_name || "");
  const [url, setUrl] = useState(product.product_url || "");
  const [price, setPrice] = useState(fmt(product.price_cents));
  // AOV is the bundle-aware basket total when this product converts. Blank
  // means "use price as conservative fallback" — Blot reads it that way.
  const [aov, setAov] = useState(product.aov_cents != null && product.aov_cents > 0 ? fmt(product.aov_cents) : "");
  // What one customer is worth, for a subscription or a service (productValueField, 2026-11-03).
  const [customerValue, setCustomerValue] = useState(product.customer_value_cents > 0 ? fmt(product.customer_value_cents) : "");
  const [margin, setMargin] = useState(String(product.margin_percent ?? 0));
  // Shopify-imported products may carry free-text productType (e.g. "Snowboards")
  // in this column. Anything outside our enum is treated as empty.
  const [productType, setProductType] = useState(normalizeProductType(product.product_type) || "");
  const [description, setDescription] = useState(product.description || "");
  const [showDescription, setShowDescription] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [showImagePopover, setShowImagePopover] = useState(false);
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
    setCustomerValue(product.customer_value_cents > 0 ? fmt(product.customer_value_cents) : "");
    setMargin(String(product.margin_percent ?? 0));
    setProductType(normalizeProductType(product.product_type) || "");
    setDescription(product.description || "");
    // A prop-driven reset is not a user edit — clear the flag so the autosave
    // effect below skips the state changes this reset is about to trigger.
    userEditedRef.current = false;
  }, [product.price_cents, product.aov_cents, product.customer_value_cents, product.margin_percent, product.product_url, product.title, product.product_name, product.product_type, product.description]);

  const priceCents = Math.round(parseFloat(price || 0) * 100);
  // Blank AOV → null in DB so resolvers can detect "not set" and cascade.
  const aovCents = aov.trim() === "" ? null : Math.round(parseFloat(aov || 0) * 100);
  const customerValueCents = customerValue.trim() === "" ? null : Math.round(parseFloat(customerValue || 0) * 100) || null;
  // The value cell follows the type: lifetime value, value per customer, or AOV.
  const valueField = valueFieldFor(productType);
  const isCustomerValue = valueField.key === "customer_value_cents";
  const marginPct = Math.round(parseFloat(margin || 0));
  const productId = product.shopify_product_id || product.id;
  // ⚠️ One image. Blot builds ads from the first asset by sort_order, so the row
  // shows that one and "Change image" replaces it.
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
          customer_value_cents: customerValueCents,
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
  }, [productId, priceCents, aovCents, customerValueCents, marginPct, name, url, productType, description, trackSave]);

  useEffect(() => {
    if (!mountedRef.current) { mountedRef.current = true; return; }
    // Only autosave changes the user made by hand. Without this, a revalidation
    // that resets local state (effect above) would PATCH stale/blank values and
    // overwrite economics saved by chat.
    if (!userEditedRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, AUTOSAVE_DELAY);
    return () => clearTimeout(timerRef.current);
  }, [name, url, priceCents, aovCents, customerValueCents, marginPct, productType, description]);

  useEffect(() => {
    if (!showImagePopover) return;
    const handler = (e) => {
      if (imageRef.current && !imageRef.current.contains(e.target)) setShowImagePopover(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showImagePopover]);

  const handleDragStart = (e) => {
    // ⚠️ The row UUID (`dbId`) only. It comes back as `img.productId` and is matched
    // against the catalog in useChatInput. `shopify_product_id` and `id` on this
    // shape are not the row UUID and resolve to no product.
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ type: "product", productId: product.dbId, title: name || "Product", images: images || [] })
    );
    e.dataTransfer.setData("text/plain", `@${name || "Product"}`);
    e.dataTransfer.effectAllowed = "copy";
  };

  // The row opens the full product. Cells that edit in place — the URL, the four
  // economics fields — are controls and keep their own click.
  const handleRowClick = (e) => {
    if (e.target.closest(CONTROLS)) return;
    onOpenDetails?.();
  };

  return (
    <div className="border-b border-slate/10 group relative">
      {/* Draggable, but with the ordinary cursor. The row is mostly fields, and
          the browser shows its own drag cursor once a drag starts. */}
      <div
        draggable
        onDragStart={handleDragStart}
        onClick={handleRowClick}
        className={`product-row-grid px-3 py-3 relative ${selected ? "bg-plum/5" : "hover:bg-slate/4"}`}
      >
      {/* Image + selection */}
      <div data-cell="img" className="relative" ref={imageRef}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          onClick={(e) => e.stopPropagation()}
          className={`absolute -top-1.5 -left-1.5 z-20 w-4 h-4 rounded border-slate/40 accent-plum cursor-pointer transition-opacity ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
          aria-label="Select product"
        />
        <button
          type="button"
          onClick={() => setShowImagePopover((v) => !v)}
          className="w-14 h-14 rounded-lg overflow-hidden bg-slate/8 border border-slate/12 hover:border-plum/40 transition-colors flex items-center justify-center"
          aria-label={primary ? "Change image" : "Add image"}
        >
          {primary ? (
            <img
              src={primary.thumb_url || primary.url}
              alt={primary.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain opacity-0 transition-opacity"
              onLoad={(e) => e.target.classList.replace("opacity-0", "opacity-100")}
              onError={(e) => {
                if (primary.url && e.currentTarget.src !== primary.url) e.currentTarget.src = primary.url;
              }}
            />
          ) : (
            <PhotoIcon className="w-5 h-5 text-slate/40" />
          )}
        </button>
        {showImagePopover && (
          <div className="absolute left-0 top-full mt-1 z-50 bg-paper border border-slate/15 rounded-lg shadow-lg p-2 w-[188px]">
            {primary && (
              <div className="relative mb-2">
                <div className="w-full aspect-square rounded overflow-hidden border border-slate/15 bg-slate/5">
                  <img
                    src={primary.thumb_url || primary.url}
                    alt={primary.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      if (primary.url && e.currentTarget.src !== primary.url) e.currentTarget.src = primary.url;
                    }}
                  />
                </div>
                <IconButton
                  icon={XMarkIcon}
                  label="Remove image"
                  variant="surface"
                  size="xs"
                  round
                  onClick={(e) => { e.stopPropagation(); onRemoveImage?.(primary); setShowImagePopover(false); }}
                  className="absolute -top-1.5 -right-1.5 hover:text-apricot-deep"
                />
              </div>
            )}
            <Button
              variant="outline-plum"
              size="xs"
              icon={PhotoIcon}
              fullWidth
              onClick={() => { onChangeImage?.(); setShowImagePopover(false); }}
              className="border-dashed"
            >
              {primary ? "Change image" : "Add image"}
            </Button>
            <p className="mt-1.5 text-[11px] text-slate leading-snug">
              One clean photo of the product, no background. Blot builds ads from it.
            </p>
          </div>
        )}
      </div>

      {/* Product: the name, then one line of the things hanging off it. The
          description and the link are metadata, not economics — they share a
          quiet row rather than competing with the title or the number fields.
          Plum on either means "not set yet"; slate means it holds a value. */}
      <div data-cell="name" className="min-w-0">
        <div
          className="text-[15px] font-medium text-ink truncate px-1.5 py-1 leading-tight group-hover:text-plum transition-colors"
          title={name || "Untitled product"}
        >
          {name || "Untitled product"}
        </div>
        <div className="flex items-center gap-2 min-w-0">
          {/* A disclosure, so it wears a disclosure's chevron. The label carries
              the state; there is nothing here a tooltip has to explain. */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setShowDescription((v) => !v); }}
            className={`${CELL} shrink-0 flex items-center gap-1 text-[12px] leading-tight ${
              description.trim() ? "text-slate hover:text-plum" : "text-plum"
            }`}
            title="Blot writes ad copy from this"
            aria-expanded={showDescription}
          >
            <ChevronRightIcon
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${showDescription ? "rotate-90" : ""}`}
            />
            {description.trim() ? "Description" : "Add description"}
          </button>
          {/* ⚠️ The link field holds ONE footprint in every state — empty,
              filled, resting, being edited — so clicking into it cannot move the
              row around it. A span hugs its text and an input stretches, so both
              are `flex-1` inside this fixed-width region instead. */}
          <div className="flex items-center gap-0.5 w-64 max-w-full min-w-0">
            {/* Ahead of the address, not after it: the URL truncates, so a
                control parked on its right edge sits at a distance that changes
                per row. It stays mounted while the field is being edited —
                unmounting it would shift the text out from under the cursor. */}
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 p-1 -mr-1 rounded text-slate hover:text-plum hover:bg-plum/5 transition-colors"
                title="Open the page in a new tab"
                aria-label="Open the product page in a new tab"
              >
                <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
              </a>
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
                className={`${CELL} ${LINK_FIELD} text-[12px] text-slate`}
              />
            ) : (
              // An empty link stays visible: Blot's "Add product website link" button opens this
              // panel, and a field that appears only on hover leaves nothing to click.
              <span
                onClick={(e) => { e.stopPropagation(); setIsEditingUrl(true); }}
                className={`${CELL} ${LINK_FIELD} truncate text-[12px] leading-tight cursor-text ${
                  url ? "text-slate hover:text-plum" : "text-plum"
                }`}
              >
                {url ? url.replace(/^https?:\/\//, "") : "Add website link"}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Price */}
      <ProductNumberField
        cell="price"
        label="Price"
        title="List price per unit"
        prefix="$"
        value={price}
        format={formatMoney}
        onChange={(v) => { markEdited(); setPrice(v); }}
        onCommit={() => setPrice(parseFloat(price || 0).toFixed(2))}
      />

      {/* Value: AOV, or what a customer is worth for a subscription or a service */}
      <ProductNumberField
        cell="aov"
        label={valueField.label}
        title={valueField.hint}
        prefix="$"
        value={isCustomerValue ? customerValue : aov}
        format={formatMoney}
        onChange={(v) => { markEdited(); (isCustomerValue ? setCustomerValue : setAov)(v); }}
        onCommit={() => (isCustomerValue
          ? setCustomerValue(customerValue.trim() === "" ? "" : parseFloat(customerValue || 0).toFixed(2))
          : setAov(aov.trim() === "" ? "" : parseFloat(aov || 0).toFixed(2)))}
      />

      {/* Margin */}
      <ProductNumberField
        cell="margin"
        label="Margin"
        title={profitDollars ? `$${profitDollars} profit per sale` : "Profit margin"}
        suffix="%"
        width="w-10"
        decimal={false}
        max={100}
        value={margin}
        onChange={(v) => { markEdited(); setMargin(v); }}
      />

      {/* Type — same cell wrapper as the numeric fields (label + hover-editable
          control) so the four economics fields read as one consistent set. The
          select is borderless; the wrapper carries the border/focus affordance. */}
      <label data-cell="type" className={CELL_WRAPPER}>
        <span className={FIELD_LABEL}>Type</span>
        <select
          value={productType}
          onChange={(e) => { markEdited(); setProductType(e.target.value); }}
          className="product-type-select bg-transparent outline-none text-[12px] text-slate cursor-pointer truncate"
        >
          <option value="">—</option>
          {PRODUCT_TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>

      </div>

      {showDescription && (
        <div className="px-3 pb-3 -mt-0.5">
          <textarea
            value={description}
            onChange={(e) => { markEdited(); setDescription(e.target.value); }}
            rows={3}
            placeholder="What it is, in plain words — Blot writes ad copy from this. e.g. A 3D-printed jar that holds your pet's whiskers as a keepsake."
            className="w-full px-3 py-2.5 text-[13px] bg-transparent border border-slate/20 rounded-lg text-ink placeholder:text-slate outline-none focus:border-plum focus:bg-paper focus:ring-1 focus:ring-plum/15 transition-colors resize-y"
          />
        </div>
      )}

    </div>
  );
}
