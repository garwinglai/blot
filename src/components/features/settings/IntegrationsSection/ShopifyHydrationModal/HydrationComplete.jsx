"use client";

import { useState } from "react";

export default function HydrationComplete({ result, brandConflict, onResolve, onResolved, onGoToAssets }) {
  const [colorSource, setColorSource] = useState("existing");
  const [logoSource, setLogoSource] = useState("existing");

  const parts = buildSummaryParts(result);
  const hasColorConflict = brandConflict?.shopify?.colors && brandConflict?.existing?.colors;
  const hasLogoConflict = brandConflict?.shopify?.logoUrl && brandConflict?.existing?.hasLogo;
  const hasConflict = brandConflict && (hasColorConflict || hasLogoConflict);

  const handleDone = async () => {
    if (hasConflict) {
      await onResolve({
        useShopifyColors: colorSource === "shopify",
        useShopifyLogo: logoSource === "shopify",
      });
    }
    onResolved();
  };

  return (
    <div className="space-y-5">
      {parts.length > 0 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-2">
          <CheckIcon />
          <span className="text-sm text-emerald-700">{parts.join(" · ")}</span>
        </div>
      )}

      <div className="rounded-lg bg-silver/10 border border-silver/30 p-3">
        <p className="text-sm text-ink">
          Your Shopify store data has been synced.
        </p>
        <p className="text-xs text-slate mt-1">
          Import product images from the Assets panel.
        </p>
      </div>

      {hasConflict && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-medium text-ink mb-1">Brand data conflict</h4>
            <p className="text-xs text-slate">We found brand data that differs from your current brand kit. Pick which to keep.</p>
          </div>

          {hasColorConflict && (
            <ConflictRow
              label="Colors"
              selected={colorSource}
              onSelect={setColorSource}
              existingPreview={<ColorPreview colors={brandConflict.existing.colors} />}
              shopifyPreview={<ColorPreview colors={shopifyColorsToPreview(brandConflict.shopify.colors)} />}
            />
          )}

          {hasLogoConflict && (
            <ConflictRow
              label="Logo"
              selected={logoSource}
              onSelect={setLogoSource}
              existingPreview={<LogoPreview url={brandConflict.existing.logoUrl} label="Current" />}
              shopifyPreview={<LogoPreview url={brandConflict.shopify.logoUrl} label="Shopify" />}
            />
          )}
        </div>
      )}

      {/* No-conflict: merged screen with Go to Assets CTA */}
      {!hasConflict && onGoToAssets ? (
        <button onClick={onGoToAssets} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          Go to Assets
        </button>
      ) : (
        <button onClick={handleDone} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          {hasConflict ? "Apply & Continue" : "Done"}
        </button>
      )}
    </div>
  );
}

function buildSummaryParts(result) {
  if (!result) return [];
  const parts = [];
  if (result.products?.count) parts.push(`${result.products.count} products`);
  if (result.revenue?.revenue != null) {
    const rev = result.revenue.revenue;
    parts.push(rev >= 1000 ? `$${(rev / 1000).toFixed(1)}k revenue (30d)` : `$${Math.round(rev)} revenue (30d)`);
  }
  if (result.traffic?.sources && !result.traffic.unavailable) {
    const count = Array.isArray(result.traffic.sources) ? result.traffic.sources.length : 0;
    if (count > 0) parts.push(`${count} traffic sources`);
  }
  return parts;
}

function shopifyColorsToPreview(colors) {
  return {
    primary: colors?.primary ? [{ hex: colors.primary }] : [],
    secondary: colors?.secondary ? [{ hex: colors.secondary }] : [],
  };
}

function ConflictRow({ label, selected, onSelect, existingPreview, shopifyPreview }) {
  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-2">{label}</h4>
      <div className="grid grid-cols-2 gap-3">
        <SourceOption label="Keep existing" selected={selected === "existing"} onSelect={() => onSelect("existing")}>
          {existingPreview}
        </SourceOption>
        <SourceOption label="Use Shopify" selected={selected === "shopify"} onSelect={() => onSelect("shopify")}>
          {shopifyPreview}
        </SourceOption>
      </div>
    </div>
  );
}

function SourceOption({ label, selected, onSelect, children }) {
  return (
    <button
      onClick={onSelect}
      className={`p-3 rounded-lg border-2 transition-all text-left ${
        selected ? "border-plum bg-plum/5" : "border-silver/40 hover:border-slate/40"
      }`}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
          selected ? "border-plum" : "border-slate/40"
        }`}>
          {selected && <div className="w-1.5 h-1.5 rounded-full bg-plum" />}
        </div>
        <span className="text-xs font-medium text-ink">{label}</span>
      </div>
      {children}
    </button>
  );
}

function ColorPreview({ colors }) {
  const swatches = [colors?.primary?.[0]?.hex, colors?.secondary?.[0]?.hex].filter(Boolean);
  return (
    <div className="flex items-center gap-2">
      {swatches.map((hex) => (
        <div key={hex} className="flex items-center gap-1.5">
          <div className="w-5 h-5 rounded-full border border-silver/40" style={{ backgroundColor: hex }} />
          <span className="text-[11px] text-slate">{hex}</span>
        </div>
      ))}
    </div>
  );
}

function LogoPreview({ url, label }) {
  if (!url) return <span className="text-xs text-slate">No {label} logo</span>;
  return <img src={url} alt={label} className="h-8 max-w-[80px] object-contain rounded" />;
}

function CheckIcon() {
  return (
    <svg className="w-4 h-4 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  );
}
