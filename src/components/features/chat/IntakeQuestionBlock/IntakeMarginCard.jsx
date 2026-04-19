"use client";

import { useState, useEffect, useCallback } from "react";
import { mutate } from "swr";
import IntakeFooter from "./IntakeFooter";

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

function normalizeUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidUrl(raw) {
  const normalized = normalizeUrl(raw);
  try { const u = new URL(normalized); return u.hostname.includes("."); } catch { return false; }
}

function saveProductFields(productId, fields) {
  fetch("/api/shopify/products", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, ...fields }),
  })
    .then(() => mutate("shopify-products"))
    .catch(() => {});
}

export default function IntakeMarginCard({
  products = [],
  previousData,
  draft,
  onSelect,
  onDraftChange,
  onChatAbout,
  disabled,
  onPrev,
}) {
  const product = products[0];
  const prev = previousData?.products?.[0];
  const prevMatchesCurrent = prev?.id && product?.id && prev.id === product.id;

  const [margin, setMargin] = useState(() =>
    (prevMatchesCurrent ? prev?.margin_percent : null) ?? draft?.margin ?? product?.marginPercent ?? product?.margin_percent ?? ""
  );
  const [price, setPrice] = useState(() => {
    if (prevMatchesCurrent && prev?.price_cents != null) return centsToDollars(prev.price_cents);
    if (draft?.price != null) return draft.price;
    return centsToDollars(product?.priceCents ?? product?.price_cents);
  });
  const [url, setUrl] = useState(() =>
    (prevMatchesCurrent ? prev?.url : null) ?? draft?.url ?? product?.productUrl ?? product?.product_url ?? ""
  );

  // Reset form when the product changes — runs during render (React recommended pattern).
  // Works even if AnimatePresence reuses the component without remounting.
  const productKey = `${product?.id || ""}-${product?.name || ""}`;
  const [trackedKey, setTrackedKey] = useState(productKey);
  if (productKey !== trackedKey) {
    setTrackedKey(productKey);
    setMargin(product?.marginPercent ?? product?.margin_percent ?? "");
    setPrice(centsToDollars(product?.priceCents ?? product?.price_cents));
    setUrl(product?.productUrl ?? product?.product_url ?? "");
  }

  // Save draft to parent so values survive unmount/remount during step navigation
  useEffect(() => {
    onDraftChange?.({ price, margin, url });
  }, [price, margin, url]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const trimmedUrl = normalizeUrl(url) || null;

    const result = [{
      id: product?.id || "product",
      // Preserve the products.id UUID (Phase 4C). `id` is the shopify_product_id
      // which is a "manual-<timestamp>" string for manually-entered products —
      // not a valid UUID. dbId is the real products table primary key, used for
      // product_learnings lookup.
      dbId: product?.dbId || null,
      name: product?.name || "Product",
      url: trimmedUrl,
      price_cents: priceCents,
      margin_percent: m,
      profit_cents: profitCents,
    }];

    const productId = product?.id;
    if (productId) {
      saveProductFields(productId, {
        price_cents: priceCents,
        margin_percent: m,
        product_url: trimmedUrl,
      });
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
  const isValid = typeof margin === "number" && margin > 0 && margin <= 100 && priceCents != null && priceCents > 0 && isValidUrl(url);

  return (
    <div className="flex flex-col gap-4">
      {/* Product identity */}
      <div className="flex items-center gap-2.5">
        {product?.imageUrl ? (
          <img src={product.imageUrl} alt={product?.name || "Product"} className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate/10" />
        ) : null}
        <span className="text-[15px] font-semibold text-ink truncate">{product?.name || "Product"}</span>
      </div>

      {/* Price + Margin card */}
      <div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[12px] text-slate/60">Price</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <span className="text-[13px] text-slate/40 pl-2.5 select-none">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={price}
                onChange={(e) => handlePriceChange(e.target.value)}
                placeholder="0.00"
                disabled={disabled}
                className="w-full text-[13px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-[12px] text-slate/60">Margin</label>
              {profitCents ? (
                <span className="text-[12px] font-medium text-plum">{formatDollars(profitCents)} profit</span>
              ) : null}
            </div>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <input
                type="text"
                inputMode="numeric"
                value={margin === "" ? "" : margin}
                onChange={(e) => handleMarginChange(e.target.value)}
                disabled={disabled}
                className="w-full text-[13px] text-ink bg-transparent pl-2.5 pr-1.5 py-1.5 outline-none"
              />
              <span className="text-[13px] text-slate/40 pr-2.5 select-none">%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Landing page URL */}
      <div className="flex flex-col gap-1">
        <label className="text-[12px] text-slate/60">Ad destination <span className="text-slate/40">(product link)</span></label>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://yourstore.com/products/..."
          disabled={disabled}
          className="w-full text-[13px] text-ink bg-paper border border-slate/20 rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-plum/30 placeholder:text-slate/30"
        />
      </div>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueDisabled={!isValid}
        disabled={disabled}
      />
    </div>
  );
}
