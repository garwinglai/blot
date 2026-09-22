"use client";

import { useState, useMemo } from "react";
import { mutate as globalMutate } from "swr";
import PlanFieldModal from "../PlanFieldModal";
import RegionPicker from "@/components/features/ads/RegionPicker";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { buildGeoUpdate, planToRegionIntent, adSetToRegionIntent } from "@/lib/ads/plan/planEditTransforms";
import { buildAdSetGeoUpdate } from "@/lib/ads/plan/adSetEditTransforms";

// Region editor. Same four-option picker as the Brand Kit region block. Two
// scopes: plan-level (default — applies to every ad set) OR per-ad-set when
// `adSet` + `adSetIndex` are passed (edits just that ad set's geo, since Meta
// puts location on the ad set). The picked local address is persisted on the
// targeting so it repopulates on reopen; "Save as default" writes it to the
// durable Brand Kit business address.
/**
 * ⚠️ `onIntent` IS THE LIVE PATH AND IT TAKES THE PICKER'S OWN ANSWER, NOT A PLAN PATCH. The
 * Setup tab writes a location straight to Meta, which needs the raw selection (a radius, a
 * list of states) so it can resolve region keys before it sends anything. Building a plan
 * partial first and reverse-engineering it back would lose exactly the distinction that
 * matters. Given `onIntent`, `onSave` is not called and the plan is not touched.
 */
export default function RegionEditor({ isOpen, onClose, planData, onSave, onIntent = null, adSet = null, adSetIndex = null }) {
  const { brandKit } = useBrandKit();
  const storedAddress = brandKit?.business?.address || null;
  const perAdSet = adSet != null && adSetIndex != null;

  const [selection, setSelection] = useState(null);

  const initialIntent = useMemo(
    () => (perAdSet ? adSetToRegionIntent(adSet, storedAddress) : planToRegionIntent(planData, storedAddress)),
    [perAdSet, adSet, planData, storedAddress],
  );

  const handleSave = async () => {
    if (!selection?.intent) return;
    if (onIntent) {
      await onIntent(selection.intent);
    } else {
      const partial = perAdSet
        ? buildAdSetGeoUpdate(planData, adSetIndex, selection.intent)
        : buildGeoUpdate(planData, selection.intent);
      await onSave(partial);
    }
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
      description={perAdSet ? "Where this ad set shows ads." : "Where this campaign shows ads. Applies to every ad set."}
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
