"use client";

import { useState } from "react";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { Toggle } from "@/components/ui";
import { useBrandKit } from "@/hooks/brand";

/**
 * Inline "enter your business address" card — the one thing Blot asks for when it
 * decides a campaign should run on a local radius. The confirmed address rides
 * back to Blot as campaign-scoped geo (via extraBody), so this campaign can
 * target it without any durable change; the "Save to my Brand Kit" toggle
 * (default on) additionally persists it for reuse.
 *
 * onConfirm(text, extraBody) → the parent sends `text` as a follow-up user
 * message with `extraBody` ({ campaign_address, save_to_brand_kit }) attached.
 */
export default function BusinessAddressChoice({ reason, onConfirm, disabled }) {
  const { business, updateBusiness } = useBrandKit();
  const saved = business?.address || null;
  const savedDisplay = [saved?.line1, saved?.city, saved?.region].filter(Boolean).join(", ");
  // Authoritative from the brand kit (the tool can't reliably see the address).
  // Only offer "use this address" when we actually have a geocoded one to target.
  const hasSaved = !!(saved && Number.isFinite(Number(saved.lat)) && Number.isFinite(Number(saved.lng)));

  // Reactive mode: default to confirm-if-saved, but honor an explicit user
  // choice. Kept as an override (not a fixed initial state) so it still lands on
  // "confirm" if the brand kit hydrates after mount.
  const [modeOverride, setModeOverride] = useState(null);
  const mode = modeOverride || (hasSaved ? "confirm" : "enter");
  const [saveToBrandKit, setSaveToBrandKit] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = (address, persist, text) => {
    if (busy || disabled) return;
    setBusy(true);
    if (persist && address) updateBusiness({ ...business, address });
    onConfirm?.(text, { campaign_address: address, save_to_brand_kit: !!persist });
  };

  const useSaved = () =>
    submit(saved, false, `Use my saved business address${savedDisplay ? `: ${savedDisplay}` : ""}.`);

  const onPicked = (addr) => {
    const display = [addr.line1, addr.city, addr.region].filter(Boolean).join(", ");
    submit(
      addr,
      saveToBrandKit,
      saveToBrandKit
        ? `Here's my business address: ${display}.`
        : `Use this address just for this campaign: ${display}.`,
    );
  };

  return (
    <div className="mt-4 rounded-lg border border-silver/40 bg-paper px-4 py-3.5 space-y-3">
      {reason && <p className="text-[13px] leading-snug text-slate">{reason}</p>}

      {mode === "confirm" ? (
        <div className="space-y-3">
          <p className="text-[15px] font-medium leading-snug text-ink">{savedDisplay}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={useSaved}
              disabled={disabled || busy}
              className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Use this address
            </button>
            <button
              type="button"
              onClick={() => setModeOverride("enter")}
              disabled={disabled || busy}
              className="px-3 py-1.5 rounded-md text-slate text-[13px] font-medium hover:bg-slate/5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Use a different address
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <AddressAutocomplete
            value={hasSaved ? saved?.line1 || "" : ""}
            onSelect={onPicked}
            placeholder="123 Main St, Austin, TX 78701"
            disabled={disabled || busy}
          />
          <label className="flex items-center gap-2.5 text-[13px] text-slate">
            <Toggle
              checked={saveToBrandKit}
              onChange={setSaveToBrandKit}
              disabled={disabled || busy}
              label="Save this address to my Brand Kit"
            />
            Save to my Brand Kit for next time
          </label>
        </div>
      )}
    </div>
  );
}
