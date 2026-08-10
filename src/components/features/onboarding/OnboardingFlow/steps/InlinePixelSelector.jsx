"use client";

import { useState, useEffect } from "react";
import PixelStatusBadge from "@/components/features/settings/IntegrationsSection/PixelStatusBadge";
import MissingPixelHint from "@/components/features/settings/IntegrationsSection/MissingPixelHint";

function getPixelStatus(lastFiredTime) {
  if (!lastFiredTime) return "cold_start";
  const hours = (Date.now() - new Date(lastFiredTime).getTime()) / (1000 * 60 * 60);
  if (hours <= 48) return "active";
  if (hours <= 168) return "stale";
  return "cold_start";
}

const EXPLANATION = "Your Meta Pixel tracks purchases on your website. Connecting it lets Blot optimize your ads for actual sales, not just clicks.";

export default function InlinePixelSelector({
  pixels,
  error: externalError,
  onSelect,
  onSkip,
  onRefresh,
  refreshing,
  adAccountName,
}) {
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(externalError);

  // Auto-select if only one pixel
  useEffect(() => {
    if (pixels.length === 1) setSelectedId(pixels[0].id);
  }, [pixels]);

  // No pixels found
  if (pixels.length === 0) {
    return (
      <div className="text-left">
        <h2 className="text-sm font-medium text-ink mb-1">Connect your Pixel</h2>
        <p className="text-xs text-slate mb-3">{EXPLANATION}</p>
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-sm text-amber-700 mb-4">
          No Meta Pixel is assigned to this ad account. Blot will optimize for link clicks until one is.
        </div>
        <div className="mb-4">
          <MissingPixelHint adAccountName={adAccountName} onRefresh={onRefresh} refreshing={refreshing} />
        </div>
        <button onClick={onSkip} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          Continue without Pixel
        </button>
      </div>
    );
  }

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/select-pixel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: selectedId }),
      });
      if (!res.ok) throw new Error("Failed to save selection");
      await onSelect();
    } catch (err) { setError(err.message); }
    setSaving(false);
  };

  return (
    <div className="text-left">
      <h2 className="text-sm font-medium text-ink mb-1">Connect your Pixel</h2>
      <p className="text-xs text-slate mb-3">{EXPLANATION}</p>
      <div className={`space-y-2 mb-4 overflow-y-auto ${pixels.length > 3 ? "max-h-44" : ""}`}>
        {pixels.map((pixel) => {
          const isSelected = selectedId === pixel.id;
          const status = getPixelStatus(pixel.last_fired_time);
          return (
            <button
              key={pixel.id} onClick={() => setSelectedId(pixel.id)}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all text-left ${
                isSelected ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
              }`}
            >
              <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isSelected ? "border-plum" : "border-slate/40"
              }`}>
                {isSelected && <div className="w-2 h-2 rounded-full bg-plum" />}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-ink truncate block">{pixel.name}</span>
                <span className="text-xs text-slate">{pixel.id}</span>
              </div>
              <PixelStatusBadge status={status} />
            </button>
          );
        })}
      </div>
      <div className="mb-4">
        <MissingPixelHint adAccountName={adAccountName} onRefresh={onRefresh} refreshing={refreshing} />
      </div>
      {error && <p className="text-xs text-apricot mb-3">{error}</p>}
      <button onClick={handleSave} disabled={!selectedId || saving}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
        {saving ? "Connecting..." : "Connect Pixel"}
      </button>
      <button onClick={onSkip} disabled={saving}
        className="w-full mt-2 px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30">
        Skip for now
      </button>
    </div>
  );
}
