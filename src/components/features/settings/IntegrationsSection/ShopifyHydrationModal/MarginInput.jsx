"use client";

import { useState } from "react";
import { mutate } from "swr";

export default function MarginInput({ result, onContinue }) {
  const detectedAovCents =
    result?.revenue?.aov != null ? Math.round(result.revenue.aov * 100) : null;
  const detectedAovDollars =
    detectedAovCents != null ? (detectedAovCents / 100).toFixed(2) : "";

  const [aovInput, setAovInput] = useState(detectedAovDollars);
  const [margin, setMargin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const aovNum = Number(aovInput);
  const aovValid = aovInput !== "" && !Number.isNaN(aovNum) && aovNum > 0;

  const marginNum = Number(margin);
  const marginValid =
    margin !== "" && !Number.isNaN(marginNum) && marginNum > 0 && marginNum <= 100;

  const canContinue = aovValid && marginValid && !submitting;
  const userEditedAov =
    detectedAovDollars === "" || aovInput !== detectedAovDollars;

  const aovHelper = detectedAovCents != null
    ? "We pulled this from your Shopify orders. Edit if it's off."
    : "We couldn't pull this from your store. Enter it manually.";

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
      onContinue({ marginPercent: marginNum, aovCents });
    } catch (err) {
      console.error("Failed to save margin:", err);
      setError("Couldn't save. Try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-ink mb-1">
          Average order value
        </label>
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
          What's your profit margin?
        </label>
        <p className="text-xs text-slate mb-2">
          Blot uses this to strategize your ads — picking targets and budgets that actually make money.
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
  );
}
