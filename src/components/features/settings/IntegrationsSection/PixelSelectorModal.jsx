"use client";

import { useState, useEffect } from "react";
import PixelStatusBadge from "./PixelStatusBadge";

const PIXEL_EXPLANATION = "Your Meta Pixel tracks purchases and conversions on your website. Connecting it lets Blot optimize your ads for actual sales, not just clicks.";

export default function PixelSelectorModal({ integration, onSelect, onGoToCampaigns, onClose }) {
  const [pixels, setPixels] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  const metadata = integration?.userIntegration?.metadata;
  const alreadySelected = metadata?.pixel_id;

  useEffect(() => {
    if (!integration) return;
    // If pixel was auto-selected (single pixel), pre-select it
    if (alreadySelected) { setSelectedId(alreadySelected); }
    const existing = metadata?.available_pixels;
    if (existing?.length) setPixels(existing.map((p) => ({ ...p, status: null })));
    refreshPixels();
  }, [integration]);

  const refreshPixels = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/meta/refresh-pixels", { method: "POST" });
      const data = await res.json();
      if (data.pixels?.length) {
        setPixels(data.pixels);
        // Pre-select if only one pixel or if one was already chosen
        if (data.pixels.length === 1) setSelectedId(data.pixels[0].id);
        else if (alreadySelected) setSelectedId(alreadySelected);
      }
    } catch { setError("Failed to load pixels"); }
    setLoading(false);
  };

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
      if (!res.ok) { setError((await res.json()).error || "Failed to save"); return; }
      setSaved(true);
    } catch { setError("Something went wrong. Please try again."); }
    finally { setSaving(false); }
  };

  if (!integration) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6 max-h-[90vh] overflow-y-auto">
        <ModalHeader onClose={onClose} />
        <p className="text-sm text-slate mb-5">{PIXEL_EXPLANATION}</p>
        {saved ? (
          <SuccessState onDone={onSelect} onGoToCampaigns={onGoToCampaigns} />
        ) : loading && pixels.length === 0 ? (
          <p className="text-sm text-slate py-4 text-center">Loading pixels...</p>
        ) : pixels.length === 0 ? (
          <NoPixelsState onClose={onClose} />
        ) : (
          <PixelList
            pixels={pixels} selectedId={selectedId}
            onSelect={setSelectedId} onSave={handleSave} onSkip={onClose}
            saving={saving} error={error}
          />
        )}
      </div>
    </div>
  );
}

function ModalHeader({ onClose }) {
  return (
    <div className="flex items-start justify-between mb-2">
      <h2 className="text-lg font-semibold text-ink">Connect your Pixel</h2>
      <button onClick={onClose} className="p-1 text-slate hover:text-ink transition-colors">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function SuccessState({ onDone, onGoToCampaigns }) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-2">
        <svg className="w-4 h-4 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        <span className="text-sm text-emerald-700">Pixel connected — Blot can now optimize for conversions</span>
      </div>
      {onGoToCampaigns && (
        <button onClick={onGoToCampaigns} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
          Go to Campaigns
        </button>
      )}
      <button onClick={onDone} className="w-full text-center text-sm text-slate hover:text-ink transition-colors">
        Done
      </button>
    </div>
  );
}

function NoPixelsState({ onClose }) {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-sm text-amber-700">
        No Meta Pixel found on this ad account. Blot will optimize for link clicks until you set one up.
      </div>
      <a href="https://www.facebook.com/business/help/952192354843755" target="_blank" rel="noopener noreferrer"
        className="block text-sm text-plum hover:underline">Learn how to create a Meta Pixel</a>
      <button onClick={onClose} className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors">
        Continue without Pixel
      </button>
    </div>
  );
}

function PixelList({ pixels, selectedId, onSelect, onSave, onSkip, saving, error }) {
  return (
    <>
      <div className="space-y-2 mb-5">
        {pixels.map((pixel) => (
          <button
            key={pixel.id} onClick={() => onSelect(pixel.id)}
            className={`w-full flex items-center gap-3 p-4 rounded-lg border-2 transition-all text-left ${
              selectedId === pixel.id ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
            }`}
          >
            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
              selectedId === pixel.id ? "border-plum" : "border-slate/40"
            }`}>
              {selectedId === pixel.id && <div className="w-2.5 h-2.5 rounded-full bg-plum" />}
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium text-ink block truncate">{pixel.name}</span>
              <span className="text-xs text-slate">{pixel.id}</span>
            </div>
            {pixel.status && <PixelStatusBadge status={pixel.status} />}
          </button>
        ))}
      </div>
      {error && <div className="mb-4 px-4 py-3 rounded-md text-sm bg-red-50 text-red-600 border border-red-200">{error}</div>}
      <div className="flex gap-3">
        <button onClick={onSave} disabled={!selectedId || saving}
          className="flex-1 px-4 py-2 bg-plum text-white rounded-lg hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
          {saving ? "Connecting..." : "Connect Pixel"}
        </button>
        <button onClick={onSkip} className="px-4 py-2 text-slate hover:text-ink transition-colors">Skip</button>
      </div>
    </>
  );
}
