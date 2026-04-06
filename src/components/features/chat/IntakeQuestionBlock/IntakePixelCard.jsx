"use client";

import { useState, useEffect } from "react";
import { computePixelStatus } from "@/services/meta/pixel";
import PixelStatusBadge from "@/components/features/settings/IntegrationsSection/PixelStatusBadge";
import IntakeFooter from "./IntakeFooter";

export default function IntakePixelCard({ previousPixel, onSelect, onPrev, disabled }) {
  const [pixels, setPixels] = useState(null);
  const [selectedId, setSelectedId] = useState(previousPixel?.pixelId || null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/integrations/meta/refresh-pixels", { method: "POST" })
      .then((r) => r.ok ? r.json() : { pixels: [] })
      .then((d) => {
        const list = d.pixels || [];
        setPixels(list);
        if (list.length === 1) setSelectedId(list[0].id);
      })
      .catch(() => setPixels([]))
      .finally(() => setLoading(false));
  }, []);

  const handleContinue = async () => {
    if (!selectedId) {
      onSelect({ pixelId: null, pixelName: null, pixelStatus: "missing", eventStats: null });
      return;
    }
    setSaving(true);
    try {
      // Save selection if changed
      if (selectedId !== previousPixel?.pixelId) {
        await fetch("/api/integrations/meta/select-pixel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pixelId: selectedId }),
        });
      }
      // Fetch pixel stats
      const statsRes = await fetch("/api/integrations/meta/pixel-stats", { method: "POST" });
      const statsData = statsRes.ok ? await statsRes.json() : {};
      const pixel = pixels.find((p) => p.id === selectedId);
      onSelect({
        pixelId: selectedId,
        pixelName: pixel?.name || selectedId,
        pixelStatus: computePixelStatus(pixel?.last_fired_time),
        eventStats: statsData.stats || null,
      });
    } catch {
      // Continue even if stats fail
      const pixel = pixels.find((p) => p.id === selectedId);
      onSelect({
        pixelId: selectedId,
        pixelName: pixel?.name || selectedId,
        pixelStatus: computePixelStatus(pixel?.last_fired_time),
        eventStats: null,
      });
    }
    setSaving(false);
  };

  if (loading) return <div className="py-4 text-center text-[13px] text-slate/50">Loading pixels...</div>;

  if (!pixels?.length) {
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-ink/60">
          No Meta Pixel found for your account. You can still continue — we'll use industry benchmarks for budget estimates.
        </p>
        <IntakeFooter onBack={onPrev} onContinue={handleContinue} disabled={disabled} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className={`space-y-1.5 overflow-y-auto ${pixels.length > 3 ? "max-h-44" : ""}`}>
        {pixels.map((pixel) => {
          const isSelected = selectedId === pixel.id;
          const status = computePixelStatus(pixel.last_fired_time);
          return (
            <button key={pixel.id} type="button" onClick={() => setSelectedId(pixel.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                isSelected ? "border-ink bg-ink/5" : "border-slate/15 hover:border-slate/30"
              }`}>
              <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isSelected ? "border-plum" : "border-slate/40"
              }`}>
                {isSelected && <div className="w-2 h-2 rounded-full bg-plum" />}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[13px] font-medium text-ink truncate block">{pixel.name}</span>
                <span className="text-[11px] text-slate/50">{pixel.id}</span>
              </div>
              <PixelStatusBadge status={status} />
            </button>
          );
        })}
      </div>
      <IntakeFooter onBack={onPrev} onContinue={handleContinue}
        continueLabel={saving ? "Loading..." : "Continue"}
        continueDisabled={!selectedId || saving} disabled={disabled} />
    </div>
  );
}
