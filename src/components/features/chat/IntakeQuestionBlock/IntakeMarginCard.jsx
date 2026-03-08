"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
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
 * Per-product margin input card for intake step 5.
 * Shows each selected product with editable price, margin %, and computed profit.
 */
export default function IntakeMarginCard({
  products = [],
  previousData,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
}) {
  // Build lookup from previously saved margin data (survives product changes)
  const prevMap = useMemo(() => {
    const m = {};
    if (previousData?.products) {
      previousData.products.forEach((p) => { m[p.id] = p; });
    }
    return m;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [margins, setMargins] = useState(() => {
    const init = {};
    products.forEach((p) => {
      init[p.id] = prevMap[p.id]?.margin_percent ?? p.margin_percent ?? "";
    });
    return init;
  });
  const [prices, setPrices] = useState(() => {
    const init = {};
    products.forEach((p) => {
      init[p.id] = centsToDollars(prevMap[p.id]?.price_cents ?? p.price_cents);
    });
    return init;
  });

  const handleMarginChange = (id, raw) => {
    const val = raw.replace(/[^0-9]/g, "");
    const num = val === "" ? "" : Math.min(parseInt(val, 10), 100);
    setMargins((prev) => ({ ...prev, [id]: num }));
  };

  const handlePriceChange = (id, raw) => {
    // Allow digits, one decimal point, up to 2 decimal places
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const val = parts.length > 2
      ? parts[0] + "." + parts.slice(1).join("")
      : parts[1]?.length > 2
        ? parts[0] + "." + parts[1].slice(0, 2)
        : cleaned;
    setPrices((prev) => ({ ...prev, [id]: val }));
  };

  const handleContinue = () => {
    const result = products.map((p) => {
      const m = typeof margins[p.id] === "number" ? margins[p.id] : DEFAULT_MARGIN;
      const priceCents = dollarsToCents(prices[p.id]);
      return {
        id: p.id, name: p.name, url: p.url,
        price_cents: priceCents,
        margin_percent: m,
        profit_cents: computeProfitCents(priceCents, m),
      };
    });

    // Persist any edited prices/margins to DB
    for (const p of result) {
      const original = products.find((o) => o.id === p.id);
      if (p.price_cents !== (original?.price_cents ?? null)) {
        savePrice(p.id, p.price_cents);
      }
      if (p.margin_percent !== (original?.margin_percent ?? null)) {
        saveMargin(p.id, p.margin_percent);
      }
    }

    const avg = result.length
      ? Math.round(result.reduce((s, r) => s + r.margin_percent, 0) / result.length)
      : DEFAULT_MARGIN;
    onSelect({
      label: `${result.length} product${result.length !== 1 ? "s" : ""} — avg ${avg}% margin`,
      products: result,
      averageMargin: avg,
    });
  };

  // Keyboard nav: left/right for question nav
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

  const allValid = products.every((p) => {
    const m = margins[p.id];
    const priceCents = dollarsToCents(prices[p.id]);
    return typeof m === "number" && m > 0 && m <= 100 && priceCents != null && priceCents > 0;
  });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate/60">
        Set the price and profit margin for each product so we can calculate your break-even.
      </p>

      <div className="flex flex-col gap-1.5">
        {/* Table header */}
        <div className="flex items-center gap-3 px-3 text-[11px] text-slate/50 uppercase tracking-wide">
          <span className="w-20 shrink-0 text-right">Price</span>
          <span className="w-8 shrink-0" />
          <span className="flex-1 min-w-0">Product</span>
          <span className="w-[3.75rem] shrink-0 text-center">Margin</span>
          <span className="w-4 shrink-0" />
          <span className="w-16 shrink-0">Profit</span>
        </div>

        {products.map((p) => {
          const m = margins[p.id];
          const mNum = typeof m === "number" ? m : 0;
          const priceCents = dollarsToCents(prices[p.id]);
          const profitCents = computeProfitCents(priceCents, mNum);
          return (
            <ProductMarginRow
              key={p.id}
              product={p}
              price={prices[p.id]}
              margin={m}
              profitCents={profitCents}
              onPriceChange={(val) => handlePriceChange(p.id, val)}
              onMarginChange={(val) => handleMarginChange(p.id, val)}
              disabled={disabled}
            />
          );
        })}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Button
          variant="primary"
          size="sm"
          onClick={handleContinue}
          disabled={disabled || !allValid}
        >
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

function ProductMarginRow({ product, price, margin, profitCents, onPriceChange, onMarginChange, disabled }) {
  const profit = formatDollars(profitCents);

  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg border border-slate/10 bg-slate/3">
      {/* Price input */}
      <div className="flex items-center gap-0.5 w-20 shrink-0 justify-end">
        <span className="text-[12px] text-slate/50">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={price}
          onChange={(e) => onPriceChange(e.target.value)}
          placeholder="0.00"
          disabled={disabled}
          className="w-16 text-right text-[13px] text-ink bg-paper border border-slate/20 rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-plum/30 tabular-nums"
        />
      </div>

      {/* Thumbnail */}
      <img
        src={product.url}
        alt={product.name}
        className="w-8 h-8 rounded object-cover shrink-0"
      />

      {/* Name */}
      <span className="text-[13px] text-ink truncate flex-1 min-w-0">
        {product.name}
      </span>

      {/* Margin input */}
      <div className="flex items-center gap-1 shrink-0">
        <input
          type="text"
          inputMode="numeric"
          value={margin === "" ? "" : margin}
          onChange={(e) => onMarginChange(e.target.value)}
          disabled={disabled}
          className="w-12 text-center text-[13px] text-ink bg-paper border border-slate/20 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-plum/30"
        />
        <span className="text-[12px] text-slate/50">%</span>
      </div>

      {/* Divider */}
      <span className="text-slate/20">|</span>

      {/* Profit */}
      <span className="text-[13px] text-emerald-600 w-16 shrink-0 tabular-nums">
        {profit || "—"}
      </span>
    </div>
  );
}
