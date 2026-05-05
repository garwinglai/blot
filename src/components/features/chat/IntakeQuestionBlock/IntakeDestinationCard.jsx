"use client";

import { useState, useEffect, useCallback } from "react";
import { mutate as swrMutate } from "swr";
import IntakeFooter from "./IntakeFooter";

/**
 * Ad destination URL step. Replaces the old price/margin/URL step — pricing
 * has moved to the brand-level economics step (IntakeBrandEconomicsCard) so
 * AOV reflects actual order revenue (bundle/cross-sell aware) rather than
 * unit price guesses.
 *
 * Contract: writes back to answers.product_details with the same shape the
 * downstream plan generator already expects, just without price_cents /
 * margin_percent / profit_cents fields.
 */
function normalizeUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidUrl(raw) {
  const normalized = normalizeUrl(raw);
  try {
    const u = new URL(normalized);
    return u.hostname.includes(".");
  } catch {
    return false;
  }
}

function saveProductUrl(productId, url) {
  fetch("/api/shopify/products", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, product_url: url }),
  })
    .then(() => swrMutate("shopify-products"))
    .catch(() => {});
}

export default function IntakeDestinationCard({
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

  const [url, setUrl] = useState(() =>
    (prevMatchesCurrent ? prev?.url : null) ??
    draft?.url ??
    product?.productUrl ??
    product?.product_url ??
    ""
  );

  // Reset when the selected product changes mid-flow.
  const productKey = `${product?.id || ""}-${product?.name || ""}`;
  const [trackedKey, setTrackedKey] = useState(productKey);
  if (productKey !== trackedKey) {
    setTrackedKey(productKey);
    setUrl(product?.productUrl ?? product?.product_url ?? "");
  }

  useEffect(() => {
    onDraftChange?.({ url });
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleContinue = useCallback(() => {
    const trimmed = normalizeUrl(url) || null;
    const result = [{
      id: product?.id || "product",
      dbId: product?.dbId || null,
      name: product?.name || "Product",
      url: trimmed,
    }];
    if (product?.id && trimmed) saveProductUrl(product.id, trimmed);
    onSelect({
      label: trimmed || "No destination set",
      products: result,
    });
  }, [url, product, onSelect]);

  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onPrev?.();
      }
    },
    [disabled, onPrev],
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const isValid = isValidUrl(url);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        {product?.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product?.name || "Product"}
            className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate/10"
          />
        ) : null}
        <span className="text-[15px] font-semibold text-ink truncate">{product?.name || "Product"}</span>
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-[12px] text-slate/60">
          Ad destination <span className="text-slate/40">(product link)</span>
        </label>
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
