"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/Button";

const DEFAULT_MARGIN = 40;

function dollarsToCents(dollars) {
  if (dollars === "" || dollars == null) return null;
  const num = parseFloat(dollars);
  return isNaN(num) ? null : Math.round(num * 100);
}

function centsToDollars(cents) {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

function formatDollars(cents) {
  if (cents == null) return null;
  return `$${(cents / 100).toFixed(2)}`;
}

function computeProfitCents(priceCents, marginPercent) {
  if (priceCents == null || !marginPercent) return null;
  return Math.round(priceCents * (marginPercent / 100));
}

/** Persist price_cents to DB via existing PATCH endpoint. Fire-and-forget. */
function savePrice(assetId, priceCents) {
  fetch(`/api/assets/${assetId}/price`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ priceCents }),
  }).catch(() => {});
}

/** Persist margin_percent to DB via existing PATCH endpoint. Fire-and-forget. */
function saveMargin(assetId, marginPercent) {
  fetch(`/api/assets/${assetId}/margin`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ marginPercent }),
  }).catch(() => {});
}

/**
 * Single-product margin input card.
 * Shows one price + margin row for the product. Applies to all selected images.
 */
export default function IntakeMarginCard({
  products = [],
  selectedImages = [],
  allSelectedImageIds = [],
  previousData,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  prefillMargin,
  prefillPrice,
}) {
  const product = products[0];
  const prevProduct = previousData?.products?.[0];

  const [margin, setMargin] = useState(() =>
    prevProduct?.margin_percent ?? product?.margin_percent ?? prefillMargin ?? ""
  );
  const [price, setPrice] = useState(() =>
    centsToDollars(prevProduct?.price_cents ?? product?.price_cents ?? prefillPrice)
  );

  const isPricePrefilled = !prevProduct?.price_cents && !product?.price_cents && !!prefillPrice && price === centsToDollars(prefillPrice);
  const isMarginPrefilled = !prevProduct?.margin_percent && !product?.margin_percent && !!prefillMargin && margin === prefillMargin;

  const handleMarginChange = (raw) => {
    const val = raw.replace(/[^0-9]/g, "");
    const num = val === "" ? "" : Math.min(parseInt(val, 10), 100);
    setMargin(num);
  };

  const handlePriceChange = (raw) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const val = parts.length > 2
      ? parts[0] + "." + parts.slice(1).join("")
      : parts[1]?.length > 2
        ? parts[0] + "." + parts[1].slice(0, 2)
        : cleaned;
    setPrice(val);
  };

  const handleContinue = () => {
    const m = typeof margin === "number" ? margin : DEFAULT_MARGIN;
    const priceCents = dollarsToCents(price);
    const profitCents = computeProfitCents(priceCents, m);

    const result = [{
      id: product?.id || "product",
      name: product?.name || "Product",
      url: product?.url,
      price_cents: priceCents,
      margin_percent: m,
      profit_cents: profitCents,
    }];

    // Persist to all selected images
    for (const assetId of allSelectedImageIds) {
      if (priceCents != null) savePrice(assetId, priceCents);
      if (m != null) saveMargin(assetId, m);
    }

    const profitLabel = formatDollars(profitCents);
    onSelect({
      label: `${formatDollars(priceCents) || "No price"} — ${m}% margin${profitLabel ? ` (${profitLabel} profit)` : ""}`,
      products: result,
      averageMargin: m,
    });
  };

  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const mNum = typeof margin === "number" ? margin : 0;
  const priceCents = dollarsToCents(price);
  const profitCents = computeProfitCents(priceCents, mNum);
  const isValid = typeof margin === "number" && margin > 0 && margin <= 100 && priceCents != null && priceCents > 0;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate/60">
        Set the price and profit margin so we can calculate your break-even.
      </p>

      <div className="flex flex-col gap-2.5 px-3 py-2.5 rounded-lg border border-slate/10 bg-slate/3">
        {/* Name + inputs row */}
        <div className="flex items-center gap-3">
          <span className="text-[13px] text-ink truncate flex-1 min-w-0">
            {product?.name || "Product"}
          </span>

          {/* Price input */}
          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-[12px] text-slate/50">$</span>
            <input
              type="text"
              inputMode="decimal"
              value={price}
              onChange={(e) => handlePriceChange(e.target.value)}
              placeholder="0.00"
              disabled={disabled}
              className="w-20 text-right text-[13px] text-ink bg-paper border border-slate/20 rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-plum/30 tabular-nums"
            />
          </div>

          {/* Margin input */}
          <div className="flex items-center gap-1 shrink-0">
            <input
              type="text"
              inputMode="numeric"
              value={margin === "" ? "" : margin}
              onChange={(e) => handleMarginChange(e.target.value)}
              disabled={disabled}
              className="w-12 text-center text-[13px] text-ink bg-paper border border-slate/20 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-plum/30"
            />
            <span className="text-[12px] text-slate/50">%</span>
          </div>

          <span className="text-slate/20">|</span>

          {/* Profit */}
          <span className="text-[13px] text-emerald-600 w-16 shrink-0 tabular-nums">
            {formatDollars(profitCents) || "—"}
          </span>
        </div>

        {/* Thumbnails row */}
        {selectedImages.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedImages.map((img) => (
              <img
                key={img.id}
                src={img.url}
                alt={product?.name || "Product"}
                className="w-8 h-8 rounded object-cover"
              />
            ))}
          </div>
        )}
      </div>

      {(isPricePrefilled || isMarginPrefilled) && (
        <span className="text-[11px] text-slate/50 -mt-2 ml-3">from your earlier message</span>
      )}

      <div className="flex items-center gap-2 pt-1">
        <Button variant="primary" size="sm" onClick={handleContinue} disabled={disabled || !isValid}>
          Continue
        </Button>
        {onChatAbout && (
          <button
            type="button"
            onClick={onChatAbout}
            disabled={disabled}
            className="text-[12px] text-plum/70 hover:text-plum transition-colors px-2 py-1"
          >
            Chat more about this
          </button>
        )}
      </div>
    </div>
  );
}
