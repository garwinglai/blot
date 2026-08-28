"use client";

import { useState } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { SectionHeader } from "@/components/ui";
import { useCampaignDefaults } from "@/hooks/settings";
import RegionPicker from "@/components/features/ads/RegionPicker";

/**
 * "Where your ads run" — the unified ad-region block inside Brand Kit → Business.
 * Replaces the old standalone Settings → Ad Defaults → Region tab. The local
 * radius option captures the business address, so this subsumes the plain
 * address field it renders in place of.
 *
 * Region intent persists to business_profiles.campaign_defaults.geo (via
 * useCampaignDefaults, the same JSONB the strategist intake "Save as default"
 * writes to); a local address also writes back to the brand kit (via onUpdate)
 * so both stay in sync. The Save button only lights up when the current
 * selection differs from the saved default, so a mount echo never writes.
 */
export default function AdRegionField({ business, onUpdate }) {
  const { geo: defaultGeo, setSection } = useCampaignDefaults();
  const savedIntent = defaultGeo?.intent || null;
  const storedAddress = business?.address || null;

  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [justSaved, setJustSaved] = useState(false);

  const savedKey = savedIntent ? JSON.stringify(savedIntent) : null;
  const selectedKey = selection?.intent ? JSON.stringify(selection.intent) : null;
  const isDirty = !!selectedKey && selectedKey !== savedKey;
  const canSave = !!selection?.canSave && isDirty;

  const handleSave = async () => {
    if (!selection?.intent) return;
    setSaving(true);
    setError(null);
    setJustSaved(false);
    try {
      if (selection.saveAddressToBrandKit && selection.localAddress && onUpdate && business) {
        onUpdate({ ...business, address: selection.localAddress });
      }
      await setSection("geo", { intent: selection.intent, behavior: "use_default" });
      setJustSaved(true);
    } catch (err) {
      setError(err.message || "Couldn't save region");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-8 pt-6 border-t border-silver/30">
      <div className="flex items-start justify-between gap-3">
        <SectionHeader label="Where your ads run" subtitle="Blot defaults new campaigns to this region" />
        {savedIntent?.label && !isDirty && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-plum/10 text-plum text-[11px] font-medium shrink-0">
            <CheckCircleIcon className="w-3 h-3" />
            {savedIntent.label}
          </span>
        )}
      </div>

      <div className="mt-2">
        <RegionPicker
          initialIntent={savedIntent}
          storedAddress={storedAddress}
          onChange={setSelection}
          disabled={saving}
        />
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 px-3 py-2.5 rounded-md border border-apricot/50/20 bg-apricot/10">
          <ExclamationTriangleIcon className="w-4 h-4 text-apricot-deep mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      )}

      {(isDirty || justSaved) && (
        <div className="mt-4 flex items-center justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave || saving}
            className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving…" : justSaved && !isDirty ? "Saved" : "Save region"}
          </button>
        </div>
      )}
    </div>
  );
}
