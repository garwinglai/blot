"use client";

import { useState } from "react";
import { MapPinIcon } from "@heroicons/react/24/outline";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { Toggle } from "@/components/ui";
import { useBrandKit } from "@/hooks/brand";
import { buildAddressConfirmText } from "./addressPromptText";

/**
 * Inline "enter your business address" card — the one thing Blot asks for when it
 * decides a campaign should run on a local radius. Meta needs real coordinates to
 * target a radius, so "Use this address" enables only for a REAL geocoded address
 * (street/city + lat/lng), never orphaned coordinates or a half-typed string.
 *
 * The card OWNS the selected-address display: once a place is picked (autoCommit,
 * no internal Save step) it's shown as a read-only row here — robust against the
 * autocomplete's own editing/display state. "Change" reopens the input. The
 * "Save as default" toggle tells Blot whether to persist it to the Brand Kit;
 * either way the address rides back as campaign-scoped geo (extraBody).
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
  const [saveDefault, setSaveDefault] = useState(true);
  const [busy, setBusy] = useState(false);

  const canUse = isRealAddress(selected);
  const display = selected ? [selected.line1, selected.city, selected.region].filter(Boolean).join(", ") : "";

  const useAddress = () => {
    if (!canUse || busy || disabled) return;
    setBusy(true);
    if (saveDefault) updateBusiness({ ...business, address: selected });
    const text = buildAddressConfirmText(display, saveDefault);
    onConfirm?.(text, { campaign_address: selected, save_to_brand_kit: saveDefault });
  };

  return (
    <div className="mt-4 rounded-lg border border-silver/40 bg-paper px-4 py-3.5 space-y-3">
      {reason && <p className="text-[13px] leading-snug text-slate">{reason}</p>}

      {canUse ? (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate/20 bg-paper">
          <MapPinIcon className="w-4 h-4 text-slate/50 shrink-0" />
          <span className="text-[13px] text-ink flex-1 truncate">{display}</span>
          <button
            type="button"
            onClick={() => setSelected(null)}
            disabled={disabled || busy}
            className="text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0 disabled:opacity-50"
          >
            Change
          </button>
        </div>
      ) : (
        <AddressAutocomplete
          value=""
          onSelect={setSelected}
          autoCommit
          surface="chat_card"
          // No cities control on this card, so the honest advice is to tell Blot
          // in chat — it can target a city without any address at all.
          unavailableHint="Address lookup is unavailable right now. Tell Blot which city you serve instead and it can target that directly."
          placeholder="Start typing, then pick your address"
          disabled={disabled || busy}
        />
      )}

      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2.5 text-[13px] text-slate">
          <Toggle
            checked={saveDefault}
            onChange={setSaveDefault}
            disabled={disabled || busy}
            label="Save as default"
          />
          Save as default
        </label>
        <button
          type="button"
          onClick={useAddress}
          disabled={!canUse || busy || disabled}
          className="shrink-0 px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Use this address
        </button>
      </div>
    </div>
  );
}
