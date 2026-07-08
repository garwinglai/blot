"use client";

import { useState } from "react";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { Toggle } from "@/components/ui";
import { useBrandKit } from "@/hooks/brand";

/**
 * Inline "enter your business address" card — the one thing Blot asks for when it
 * decides a campaign should run on a local radius. Meta needs real coordinates to
 * target a radius, so the card only lets you proceed with a REAL geocoded address
 * (street/city + lat/lng), never orphaned coordinates or a half-typed string.
 *
 * The Brand Kit address prefills the input when it's a real one; otherwise the
 * input starts empty. "Use this address" enables only once the input holds a
 * geocoded place. The chosen address rides back to Blot as campaign-scoped geo
 * (extraBody); the "Save to my Brand Kit" toggle additionally persists a NEW one.
 *
 * onConfirm(text, extraBody) → the parent sends `text` as a follow-up user
 * message with `extraBody` ({ campaign_address, save_to_brand_kit }) attached.
 */
function isRealAddress(a) {
  return !!(a && a.line1 && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)));
}

export default function BusinessAddressChoice({ reason, onConfirm, disabled }) {
  const { business, updateBusiness } = useBrandKit();
  // Prefill only from a REAL saved address — orphaned coords (no street/city)
  // must not count, or we'd offer a location the user thought they removed.
  const savedReal = isRealAddress(business?.address) ? business.address : null;

  const [selected, setSelected] = useState(savedReal);
  const [pickedNew, setPickedNew] = useState(false);
  const [saveToBrandKit, setSaveToBrandKit] = useState(true);
  const [busy, setBusy] = useState(false);

  const canUse = isRealAddress(selected);

  const onPicked = (addr) => {
    setSelected(addr);
    setPickedNew(true);
  };

  const useAddress = () => {
    if (!canUse || busy || disabled) return;
    setBusy(true);
    const display = [selected.line1, selected.city, selected.region].filter(Boolean).join(", ");
    const persist = pickedNew && saveToBrandKit;
    if (persist) updateBusiness({ ...business, address: selected });
    const text = !pickedNew
      ? `Use my business address: ${display}.`
      : persist
        ? `Here's my business address: ${display}.`
        : `Use this address just for this campaign: ${display}.`;
    onConfirm?.(text, { campaign_address: selected, save_to_brand_kit: persist });
  };

  return (
    <div className="mt-4 rounded-lg border border-silver/40 bg-paper px-4 py-3.5 space-y-3">
      {reason && <p className="text-[13px] leading-snug text-slate">{reason}</p>}

      <AddressAutocomplete
        value={selected?.line1 || ""}
        onSelect={onPicked}
        placeholder="123 Main St, Austin, TX 78701"
        disabled={disabled || busy}
      />

      {/* Only offer to save a genuinely new address — a prefilled saved one is
          already in the Brand Kit, so re-saving it would be noise. */}
      {pickedNew && (
        <label className="flex items-center gap-2.5 text-[13px] text-slate">
          <Toggle
            checked={saveToBrandKit}
            onChange={setSaveToBrandKit}
            disabled={disabled || busy}
            label="Save this address to my Brand Kit"
          />
          Save to my Brand Kit for next time
        </label>
      )}

      <button
        type="button"
        onClick={useAddress}
        disabled={!canUse || busy || disabled}
        className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        Use this address
      </button>
    </div>
  );
}
