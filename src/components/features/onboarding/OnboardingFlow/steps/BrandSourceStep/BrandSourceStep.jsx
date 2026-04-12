"use client";

import { useState, useEffect, useRef } from "react";
import CategoryPicker from "./CategoryPicker";

const SOURCE_ORDER = ["website", "shopify", "canva"];

/**
 * Unified brand source resolution step. Shows per-category pickers
 * for colors, fonts, and logo — each with available sources.
 */
export default function BrandSourceStep({ brandSources, loading, sourceStatus, onResolve, onBack, websiteUrl, direction, initialChoices, onChoicesChange }) {
  // Build per-category source maps
  const colorSources = buildSourceMap(brandSources, "colors");
  const fontSources = buildSourceMap(brandSources, "fonts");
  const logoSources = buildSourceMap(brandSources, "logo");

  const hasAnyData = Object.keys(colorSources).length > 0 || Object.keys(fontSources).length > 0 || Object.keys(logoSources).length > 0;
  const hasConflict = Object.keys(colorSources).length > 1 || Object.keys(fontSources).length > 1 || Object.keys(logoSources).length > 1;

  // Restore previous choices if navigating back, otherwise null
  const [colorChoice, setColorChoice] = useState(initialChoices?.color ?? null);
  const [fontChoice, setFontChoice] = useState(initialChoices?.font ?? null);
  const [logoChoice, setLogoChoice] = useState(initialChoices?.logo ?? null);
  const [submitting, setSubmitting] = useState(false);
  const didAutoSkip = useRef(false);

  const handleResolve = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      onChoicesChange?.({ color: colorChoice, font: fontChoice, logo: logoChoice });
      const resolved = {
        colors: colorChoice ? brandSources[colorChoice]?.colors : null,
        fonts: fontChoice ? brandSources[fontChoice]?.fonts : null,
        logoSource: logoChoice || null,
      };
      await onResolve(resolved);
    } catch {
      setSubmitting(false);
    }
  };

  // Auto-skip: while still loading, when no data, or when no conflicts
  useEffect(() => {
    if (didAutoSkip.current) return;

    // Still loading — skip immediately so the next step can show its skeleton
    if (loading) {
      didAutoSkip.current = true;
      if (direction === "backward") onBack();
      else onResolve({ colors: null, fonts: null, logoSource: null });
      return;
    }

    if (!hasAnyData) {
      didAutoSkip.current = true;
      if (direction === "backward") onBack();
      else onResolve({ colors: null, fonts: null, logoSource: null });
      return;
    }

    if (!hasConflict) {
      didAutoSkip.current = true;
      const autoResolved = {
        colors: Object.keys(colorSources)[0] ? brandSources[Object.keys(colorSources)[0]]?.colors : null,
        fonts: Object.keys(fontSources)[0] ? brandSources[Object.keys(fontSources)[0]]?.fonts : null,
        logoSource: Object.keys(logoSources)[0] || null,
      };
      if (direction === "backward") onBack();
      else onResolve(autoResolved);
    }
  }, [loading, hasAnyData, hasConflict, direction, onBack]);

  if (loading) return null;

  if (!hasAnyData) return null; // auto-skip handled above

  return (
    <div>
      <button onClick={onBack} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors">
        &larr; Back
      </button>
      <div className="text-center mb-6">
        <h1 className="text-2xl font-semibold text-ink mb-2">Choose your brand</h1>
        <p className="text-slate text-sm">We found brand data from multiple sources. Pick which to use for each.</p>
        <p className="text-slate/50 text-xs mt-1">You can always edit these later in the app.</p>
      </div>

      <div className="space-y-6">
        <CategoryPicker category="colors" label="Colors" sources={colorSources} selected={colorChoice} onSelect={setColorChoice} websiteUrl={websiteUrl} />
        <CategoryPicker category="fonts" label="Fonts" sources={fontSources} selected={fontChoice} onSelect={setFontChoice} websiteUrl={websiteUrl} />
        <CategoryPicker category="logo" label="Logo" sources={logoSources} selected={logoChoice} onSelect={setLogoChoice} websiteUrl={websiteUrl} />
      </div>

      <button
        onClick={handleResolve}
        disabled={submitting}
        className="w-full mt-6 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {submitting ? "Saving..." : "Continue"}
      </button>
    </div>
  );
}

function buildSourceMap(brandSources, field) {
  const map = {};
  SOURCE_ORDER.forEach((key) => {
    const src = brandSources[key];
    if (src?.[field]) map[key] = src[field];
  });
  return map;
}

