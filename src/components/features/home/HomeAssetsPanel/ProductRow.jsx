"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { PlusIcon, TrashIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Modal, Button } from "@/components/ui";
import { mutate } from "swr";
import { PRODUCT_TYPE_OPTIONS, normalizeProductType } from "@/constants/productTypes";

const fmt = (cents) => (cents != null && cents > 0 ? (cents / 100).toFixed(2) : "0.00");
const AUTOSAVE_DELAY = 800;
const SKIP_CONFIRM_KEY = "blot-products-delete-skip-confirm";

export default function ProductRow({ product, images = [], onAddImages, onDelete, onSetDefaultImage, onRemoveImage }) {
  const [name, setName] = useState(product.title || product.product_name || "");
  const [url, setUrl] = useState(product.product_url || "");
  const [price, setPrice] = useState(fmt(product.price_cents));
  // AOV is the bundle-aware basket total when this product converts. Blank
  // means "use price as conservative fallback" — Blot reads it that way.
  const [aov, setAov] = useState(product.aov_cents != null && product.aov_cents > 0 ? fmt(product.aov_cents) : "");
  const [margin, setMargin] = useState(String(product.margin_percent ?? 0));
  // Normalize stored value — Shopify-imported products may carry the platform's
  // free-text productType (e.g. "Snowboards") in this column. Treat anything
  // outside our enum as empty so the dropdown shows the placeholder until the
  // user picks a valid value.
  const [productType, setProductType] = useState(normalizeProductType(product.product_type) || "");
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const timerRef = useRef(null);
  const mountedRef = useRef(false);

  // Sync local state from external prop changes (e.g. intake flow saving new values)
  useEffect(() => {
    if (!mountedRef.current) return;
    setName(product.title || product.product_name || "");
    setUrl(product.product_url || "");
    setPrice(fmt(product.price_cents));
    setAov(product.aov_cents != null && product.aov_cents > 0 ? fmt(product.aov_cents) : "");
    setMargin(String(product.margin_percent ?? 0));
    setProductType(normalizeProductType(product.product_type) || "");
  }, [product.price_cents, product.aov_cents, product.margin_percent, product.product_url, product.title, product.product_name, product.product_type]);

  const priceCents = Math.round(parseFloat(price || 0) * 100);
  // Blank AOV → null in DB so resolvers can detect "not set" and cascade.
  const aovCents = aov.trim() === "" ? null : Math.round(parseFloat(aov || 0) * 100);
  const marginPct = Math.round(parseFloat(margin || 0));

  const productId = product.shopify_product_id || product.id;

  const save = useCallback(async () => {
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
      }),
    });
    mutate("shopify-products");
  }, [productId, priceCents, aovCents, marginPct, name, url, productType]);

  // Debounced autosave on user-edited fields only
  useEffect(() => {
    if (!mountedRef.current) { mountedRef.current = true; return; }
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(save, AUTOSAVE_DELAY);
    return () => clearTimeout(timerRef.current);
  }, [name, url, priceCents, aovCents, marginPct, productType]);

  const handleDragStart = (e) => {
    const pid = product.shopify_product_id || product.id;
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ type: "product", productId: product.dbId || pid, title: name || "Product", images: images || [] })
    );
    e.dataTransfer.setData("text/plain", `@${name || "Product"}`);
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      className="rounded-lg border border-slate/12 p-2.5 space-y-2 relative group cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {isEditingName ? (
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setIsEditingName(false)}
              onKeyDown={(e) => e.key === "Enter" && setIsEditingName(false)}
              autoFocus
              className="w-full text-[13px] font-medium text-ink px-1.5 py-0.5 border border-slate/15 rounded focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none"
            />
          ) : (
            <span
              onClick={() => setIsEditingName(true)}
              className="text-[13px] font-medium text-ink truncate block cursor-text hover:text-plum transition-colors"
            >
              {name || "Untitled product"}
            </span>
          )}
          {isEditingUrl ? (
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={() => setIsEditingUrl(false)}
              onKeyDown={(e) => e.key === "Enter" && setIsEditingUrl(false)}
              autoFocus
              placeholder="https://yourstore.com/products/..."
              className="w-full text-[11px] text-ink px-1.5 py-0.5 mt-0.5 border border-slate/15 rounded focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none"
            />
          ) : (
            <p
              onClick={() => setIsEditingUrl(true)}
              className="text-[11px] text-slate/40 truncate cursor-text hover:text-plum/60 transition-colors mt-0.5 leading-tight"
            >
              {url || "Add product URL"}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div>
            <span className="text-[9px] text-slate/40 block mb-0.5">Price</span>
            <div className="relative">
              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[11px] text-slate/40 pointer-events-none">$</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                onBlur={() => setPrice(parseFloat(price || 0).toFixed(2))}
                title="List price for one unit of this product."
                className="w-20 text-[12px] pl-4 pr-1.5 py-0.5 border border-slate/15 rounded focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none text-right"
              />
            </div>
          </div>
          <div>
            <span className="text-[9px] text-slate/40 block mb-0.5">AOV</span>
            <div className="relative">
              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[11px] text-slate/40 pointer-events-none">$</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={aov}
                onChange={(e) => setAov(e.target.value)}
                onBlur={() => setAov(aov.trim() === "" ? "" : parseFloat(aov || 0).toFixed(2))}
                placeholder={price || "0.00"}
                title="Average order value when this product converts. Captures bundle / cross-sell behavior. Leave blank to use Price."
                className="w-20 text-[12px] pl-4 pr-1.5 py-0.5 border border-slate/15 rounded focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none text-right"
              />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2 mb-0.5">
              <span className="text-[9px] text-slate/40">Margin</span>
              {marginPct > 0 && priceCents > 0 && (
                <span className="text-[9px] text-emerald-600">
                  ${((priceCents * marginPct) / 10000).toFixed(2)}
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                value={margin}
                onChange={(e) => setMargin(e.target.value)}
                className="w-20 text-[12px] pl-1.5 pr-5 py-0.5 border border-slate/15 rounded focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none text-right"
              />
              <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] text-slate/40 pointer-events-none">%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-1.5 flex-wrap">
          {images.map((img, idx) => {
            const isDefault = idx === 0;
            return (
              <div key={img.id} className="flex flex-col items-center" style={{ minHeight: "52px" }}>
                <div className="relative group/thumb">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDefault) onSetDefaultImage?.(img.id);
                    }}
                    className={`w-10 h-10 rounded overflow-hidden transition-all bg-slate/8 ${
                      isDefault
                        ? "ring-1 ring-plum/50"
                        : "border border-slate/15 hover:border-plum/40 cursor-pointer"
                    }`}
                  >
                    <img
                      src={img.url}
                      alt={img.name}
                      className="w-full h-full object-cover opacity-0 transition-opacity duration-200"
                      onLoad={(e) => e.target.classList.replace("opacity-0", "opacity-100")}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onRemoveImage?.(img); }}
                    className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-ink/70 text-paper flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity hover:bg-apricot"
                  >
                    <XMarkIcon className="w-2.5 h-2.5" />
                  </button>
                </div>
                {isDefault ? (
                  <span className="text-[8px] text-plum/70 font-medium mt-0.5 leading-none">default</span>
                ) : (
                  <span className="text-[8px] mt-0.5 leading-none">&nbsp;</span>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={onAddImages}
            className="w-10 h-10 rounded border border-dashed border-slate/20 flex items-center justify-center hover:border-plum/40 hover:bg-plum/5 transition-colors group"
          >
            <PlusIcon className="w-4 h-4 text-slate/30 group-hover:text-plum transition-colors" />
          </button>
        </div>

        <select
          value={productType}
          onChange={(e) => setProductType(e.target.value)}
          className="text-[11px] text-slate px-1.5 py-1 rounded border border-slate/15 bg-paper focus:border-plum focus:ring-1 focus:ring-plum/20 outline-none shrink-0"
        >
          <option value="">Type</option>
          {PRODUCT_TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={() => {
          try { if (localStorage.getItem(SKIP_CONFIRM_KEY) === "true") { onDelete?.(product.shopify_product_id || product.id); return; } } catch (_) {}
          setShowDeleteConfirm(true);
        }}
        className="absolute bottom-2 right-2 p-1.5 rounded bg-paper text-slate hover:bg-apricot hover:text-paper transition-colors opacity-0 group-hover:opacity-100 shadow-sm border border-slate/10"
        aria-label="Delete product"
      >
        <TrashIcon className="w-3.5 h-3.5" />
      </button>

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
            onDelete?.(product.shopify_product_id || product.id);
            setShowDeleteConfirm(false);
          }}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
