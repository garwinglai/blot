"use client";

import { useState, useEffect, useRef } from "react";
import { mutate } from "swr";
import { useBrandKit } from "@/hooks";

export default function ShopifyMarginStep({ shopifyHydrate, onContinue, onBack }) {
  const { business, loading: brandKitLoading } = useBrandKit();

  const result = shopifyHydrate?.result;
  const detectedAovCents =
    result?.revenue?.aov != null ? Math.round(result.revenue.aov * 100) : null;

  const savedOverrideCents = business?.aov_cents_override ?? null;
  const savedMargin = business?.profit_margin_percent ?? null;

  const [aovInput, setAovInput] = useState("");
  const [margin, setMargin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // The AOV value we prefilled with, used to detect whether the user actually
  // edited it. Without this we'd write aov_cents_override on every Continue
  // even when the value is unchanged, which would silently flip aov_source
  // from "shopify" → "manual".
  const [originalAovDollars, setOriginalAovDollars] = useState("");
  const initializedRef = useRef(false);

  // Wait for both brand kit AND Shopify hydration before initializing — if we
  // init while hydration is still running, detectedAovCents is null and the
  // "From Shopify" pill never shows because the ref-gated effect won't re-run.
  const hydrating =
    !!shopifyHydrate &&
    shopifyHydrate.status &&
    shopifyHydrate.status !== "done" &&
    shopifyHydrate.status !== "error";

  useEffect(() => {
    if (initializedRef.current || brandKitLoading || hydrating) return;
    const aovCents = savedOverrideCents ?? detectedAovCents;
    const aovDollars = aovCents != null ? (aovCents / 100).toFixed(2) : "";
    setAovInput(aovDollars);
    setOriginalAovDollars(aovDollars);
    setMargin(savedMargin != null ? String(savedMargin) : "");
    initializedRef.current = true;
  }, [brandKitLoading, hydrating, savedOverrideCents, savedMargin, detectedAovCents]);

  const aovNum = Number(aovInput);
  const aovValid = aovInput !== "" && !Number.isNaN(aovNum) && aovNum > 0;

  const marginNum = Number(margin);
  const marginValid =
    margin !== "" && !Number.isNaN(marginNum) && marginNum > 0 && marginNum <= 100;

  const canContinue = aovValid && marginValid && !submitting;
  const userEditedAov = aovInput !== originalAovDollars;

  // Show "From Shopify" badge whenever the displayed value traces back to
  // Shopify. Trust aov_source first (set by /api/brand-kit when an override
  // gets written from Shopify hydration), then fall back to the live hydration
  // result. Hides the moment the user types — the value is no longer Shopify's.
  const aovSource = business?.aov_source;
  const sourcedFromShopify = typeof aovSource === "string" && aovSource.startsWith("shopify");
  const isFromShopify =
    !userEditedAov && (sourcedFromShopify || (detectedAovCents != null && savedOverrideCents == null));

  const aovHelper = isFromShopify
    ? "Edit if it's off."
    : savedOverrideCents != null
      ? "Edit if needed."
      : detectedAovCents != null
        ? "Edit if it's off."
        : "We couldn't pull this from your store. Enter your typical order total — what each customer spends per checkout.";

  const handleContinue = async () => {
    if (!canContinue) return;
    setSubmitting(true);
    setError(null);

    const aovCents = Math.round(aovNum * 100);
    const businessUpdate = { profit_margin_percent: marginNum };
    if (userEditedAov) businessUpdate.aov_cents_override = aovCents;

    try {
      const res = await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: businessUpdate }),
      });
      if (!res.ok) throw new Error("Failed to save");
      mutate("brand-kit");
      await onContinue();
    } catch (err) {
      console.error("Failed to save margin:", err);
      setError("Couldn't save. Try again.");
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="text-center mb-6">
        <h1 className="text-2xl font-semibold text-ink mb-2">One last thing</h1>
        <p className="text-slate text-sm">
          {hydrating
            ? "Pulling your numbers from Shopify..."
            : "Blot uses these to strategize your ads — picking targets and budgets that actually make money."}
        </p>
      </div>

      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-ink">
              Average order value
            </label>
            {isFromShopify && (
              <span className="text-[11px] text-plum/80 bg-plum/10 px-2 py-0.5 rounded-full font-medium">
                From Shopify
              </span>
            )}
          </div>
          <p className="text-xs text-slate mb-2">{aovHelper}</p>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate pointer-events-none">
              $
            </span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={aovInput}
              onChange={(e) => setAovInput(e.target.value)}
              placeholder="50.00"
              className="w-full pl-7 pr-3 py-2 rounded-lg border border-silver bg-transparent text-sm text-ink outline-none focus:border-slate"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink mb-1">
            Profit margin
          </label>
          <p className="text-xs text-slate mb-2">
            What percent of each sale is profit, after costs.
          </p>
          <div className="relative">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              step="0.1"
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
              placeholder="40"
              className="w-full pl-3 pr-8 py-2 rounded-lg border border-silver bg-transparent text-sm text-ink outline-none focus:border-slate"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate pointer-events-none">
              %
            </span>
          </div>
        </div>

        {error && <p className="text-xs text-apricot">{error}</p>}

        <button
          onClick={handleContinue}
          disabled={!canContinue}
          className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {submitting ? "Saving..." : "Continue"}
        </button>
      </div>
    </div>
  );
}
