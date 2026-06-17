"use client";

import { useState, useMemo } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RegionPicker from "@/components/features/ads/RegionPicker";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { useCampaignDefaults } from "@/hooks/settings";
import { buildGeoUpdate, planToRegionIntent } from "@/lib/ads/plan/planEditTransforms";

// Plan-brief Region editor. Same four-option picker as Settings → Ad region.
// Edits this plan's geo, and (optionally) saves the choice as the account
// default in the same step.
export default function RegionEditor({ isOpen, onClose, planData, onSave }) {
  const { brandKit } = useBrandKit();
  const { setSection } = useCampaignDefaults();
  const storedAddress = brandKit?.business?.address || null;

  const [selection, setSelection] = useState(null);
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const initialIntent = useMemo(
    () => planToRegionIntent(planData, storedAddress),
    [planData, storedAddress],
  );

  const handleSave = async () => {
    if (!selection?.intent) return;
    await onSave(buildGeoUpdate(planData, selection.intent));
    if (saveAsDefault) {
      await setSection("geo", { intent: selection.intent, behavior: "use_default" });
    }
  };

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Region"
      description="Where this campaign shows ads. Applies to every ad set."
      onSave={handleSave}
      canSave={!!selection?.canSave}
    >
      <RegionPicker
        initialIntent={initialIntent}
        storedAddress={storedAddress}
        onChange={setSelection}
        showSaveToBrandKit={false}
      />
      <label className="flex items-start gap-2 cursor-pointer pt-1 border-t border-slate/15 mt-1">
        <input
          type="checkbox"
          checked={saveAsDefault}
          onChange={(e) => setSaveAsDefault(e.target.checked)}
          className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
        />
        <span className="text-[12px] text-ink/65 leading-snug">
          Save as my default ad region — Blot uses this for future campaigns too. You can change it anytime in Settings → Ad Defaults → Ad region.
        </span>
      </label>
    </PlanFieldModal>
  );
}
