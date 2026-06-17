"use client";

import { useState } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { useCampaignDefaults } from "@/hooks/settings";
import RegionPicker from "@/components/features/ads/RegionPicker";

/**
 * Settings → Defaults → Ad region.
 *
 * Sets business_profiles.campaign_defaults.geo so future campaign plans default
 * to this region. The option set + intent shape live in the shared RegionPicker
 * (also used by the plan-brief Region editor); this component owns the header,
 * Save/Clear buttons, and persistence (default + optional brand-kit address).
 */
export default function AdRegionDefault() {
  const { brandKit, updateBusiness } = useBrandKit();
  const { geo: defaultGeo, setSection } = useCampaignDefaults();
  const storedAddress = brandKit?.business?.address;
  const savedIntent = defaultGeo?.intent || null;

  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [justSaved, setJustSaved] = useState(false);

  const canSave = !!selection?.canSave;

  const handleSave = async () => {
    if (!selection?.intent) return;
    setSaving(true); setError(null); setJustSaved(false);
    try {
      if (selection.saveAddressToBrandKit && selection.localAddress && updateBusiness && brandKit?.business) {
        await updateBusiness({ ...brandKit.business, address: selection.localAddress });
      }
      await setSection("geo", { intent: selection.intent, behavior: "use_default" });
      setJustSaved(true);
    } catch (err) {
      setError(err.message || "Couldn't save default");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true); setError(null); setJustSaved(false);
    try {
      await setSection("geo", null);
    } catch (err) {
      setError(err.message || "Couldn't clear default");
    } finally {
      setSaving(false);
    }
  };

  const hasDefault = !!savedIntent;

  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-ink">Default ad region</h2>
          <p className="text-sm text-slate mt-1">
            Where Blot defaults new campaigns to show ads.
          </p>
        </div>
        {hasDefault && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-plum/10 text-plum text-[11px] font-medium shrink-0">
            <CheckCircleIcon className="w-3 h-3" />
            {savedIntent.label}
          </span>
        )}
      </div>

      <RegionPicker
        initialIntent={savedIntent}
        storedAddress={storedAddress}
        onChange={setSelection}
        disabled={saving}
      />

      {error && (
        <div className="mt-4 flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-500/20 bg-red-500/10">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      )}

      <div className="mt-5 flex items-center justify-end gap-2">
        {hasDefault && (
          <button
            type="button"
            onClick={handleClear}
            disabled={saving}
            className="px-3 py-1.5 text-[13px] text-ink/65 hover:text-ink transition-colors disabled:cursor-not-allowed"
          >
            Clear default
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave || saving}
          className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving…" : justSaved ? "Saved" : "Save as default"}
        </button>
      </div>
    </div>
  );
}
