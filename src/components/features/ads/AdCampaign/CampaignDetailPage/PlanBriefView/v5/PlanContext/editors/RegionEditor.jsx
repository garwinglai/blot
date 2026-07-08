"use client";

import { useState, useMemo } from "react";
import { mutate as globalMutate } from "swr";
import PlanFieldModal from "../PlanFieldModal";
import RegionPicker from "@/components/features/ads/RegionPicker";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { buildGeoUpdate, planToRegionIntent } from "@/lib/ads/plan/planEditTransforms";

// Plan-brief Region editor. Same four-option picker as the Brand Kit region
// block. Edits this plan's geo. The picked local address is persisted on the
// plan (buildGeoUpdate), so it repopulates on reopen; the "Save as default"
// toggle additionally writes it to the durable Brand Kit business address.
export default function RegionEditor({ isOpen, onClose, planData, onSave }) {
  const { brandKit } = useBrandKit();
  const storedAddress = brandKit?.business?.address || null;

  const [selection, setSelection] = useState(null);

  const initialIntent = useMemo(
    () => planToRegionIntent(planData, storedAddress),
    [planData, storedAddress],
  );

  const handleSave = async () => {
    if (!selection?.intent) return;
    await onSave(buildGeoUpdate(planData, selection.intent));
    // "Save as default" — persist the address to the durable Brand Kit business
    // profile. Awaited direct write (not the debounced useBrandKit path, which
    // the modal's close would cancel), then revalidate the shared brand-kit
    // cache so the Brand Kit panel reflects the new default live.
    const addr = selection.localAddress;
    if (selection.saveAddressToBrandKit && addr?.lat && addr?.lng) {
      await fetch("/api/brand-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: { address: addr } }),
      });
      globalMutate("brand-kit");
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
        saveLabel="Save as default"
      />
    </PlanFieldModal>
  );
}
