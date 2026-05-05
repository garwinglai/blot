"use client";

import AovSourceBadge from "@/components/shared/AovSourceBadge";

export default function BusinessInputs({
  aovCents,
  marginPercent,
  aovSource,
  aovSampleSize,
  aovWindowDays,
  onAovChange,
  onMarginChange,
}) {
  const aovDollars = aovCents ? (aovCents / 100).toFixed(2) : "";

  function handleAovBlur(e) {
    const dollars = parseFloat(e.target.value);
    if (isNaN(dollars) || dollars <= 0) {
      onAovChange(null);
      return;
    }
    onAovChange(Math.round(dollars * 100));
  }

  function handleMarginBlur(e) {
    const pct = parseFloat(e.target.value);
    if (isNaN(pct) || pct <= 0 || pct > 100) {
      onMarginChange(null);
      return;
    }
    onMarginChange(pct);
  }

  return (
    <div className="mb-4">
      <p className="text-sm text-slate mb-6">
        AOV and margin drive every projection in your campaigns. Connect Shopify to fill AOV automatically, or enter it manually.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-slate uppercase tracking-wide">
            Average order value
            <AovSourceBadge source={aovSource} sampleSize={aovSampleSize} windowDays={aovWindowDays} />
          </span>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate text-sm">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              defaultValue={aovDollars}
              key={aovDollars}
              onBlur={handleAovBlur}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              placeholder="—"
              className="w-full rounded-lg border border-slate/10 bg-white/40 py-2 pl-7 pr-3 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
            />
          </div>
        </label>
        <label className="block">
          <span className="text-xs text-slate uppercase tracking-wide">Profit margin</span>
          <div className="relative mt-1">
            <input
              type="number"
              step="1"
              min="0"
              max="100"
              defaultValue={marginPercent ?? ""}
              key={marginPercent ?? ""}
              onBlur={handleMarginBlur}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              placeholder="—"
              className="w-full rounded-lg border border-slate/10 bg-white/40 py-2 px-3 pr-7 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate text-sm">%</span>
          </div>
        </label>
      </div>
    </div>
  );
}
