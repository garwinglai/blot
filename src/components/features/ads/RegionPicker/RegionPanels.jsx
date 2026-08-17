"use client";

import { useEffect, useRef, useState } from "react";
import { XMarkIcon, MapPinIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { Toggle } from "@/components/ui";
import { RADIUS_OPTIONS } from "./regionConstants";

// Presentational sub-panels for RegionPicker. Shared so the Brand Kit region
// block and the plan-brief editor render identically.

export function GeoOption({ label, short, selected, onSelect, disabled, children }) {
  return (
    <div>
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-left transition-colors
          ${selected ? "bg-ink/5" : "hover:bg-slate/5"}
          ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <span className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
          ${selected ? "border-ink" : "border-slate/30"}`}
        >
          {selected && <span className="w-2 h-2 rounded-full bg-ink" />}
        </span>
        <span className="text-[13px] font-medium text-ink w-36 shrink-0">{label}</span>
        <span className="text-[12px] text-ink/55 flex-1 truncate">{short}</span>
      </button>
      {selected && children && <div className="pl-7 pr-2 py-2">{children}</div>}
    </div>
  );
}

// The address block owns its own display-vs-edit state (rather than leaning on
// AddressAutocomplete's internal editing/snapshot, which is fragile under a
// controlled value that arrives async or round-trips back). A committed address
// = coordinates present; then we show a read-only row with an Edit button, and
// AddressAutocomplete appears only while actively editing.
export function LocalPanel({ address, onAddressSelect, radius, onRadiusChange, saveAddress, onToggleSave, showSaveToBrandKit, saveLabel = "Save to my brand kit", disabled }) {
  const locationLabel = address ? [address.city, address.region, address.postal_code].filter(Boolean).join(", ") : "";
  const hasAddress = !!(address?.lat && address?.lng);
  // The row shows the street line, falling back to the city/state label when an
  // older saved address has no street line — so it never blanks to an input.
  const displayLabel = address?.line1 || locationLabel || "";

  const [editing, setEditing] = useState(!hasAddress);
  // When an address first arrives (async brand-kit/plan load, or the first
  // pick), drop into read-only. A user-initiated Edit keeps hasAddress true, so
  // this never fights it — it only reacts to the none → present transition.
  const prevHasAddress = useRef(hasAddress);
  useEffect(() => {
    if (hasAddress && !prevHasAddress.current) setEditing(false);
    prevHasAddress.current = hasAddress;
  }, [hasAddress]);

  const handleSelect = (picked) => {
    onAddressSelect(picked);
    setEditing(false);
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="text-[11px] text-ink/50 mb-1 block">Address</label>
        {!editing && hasAddress ? (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate/20 bg-paper">
            <MapPinIcon className="w-4 h-4 text-slate/50 shrink-0" />
            <span className="text-[13px] text-ink flex-1 truncate">{displayLabel}</span>
            <button
              type="button"
              onClick={() => setEditing(true)}
              disabled={disabled}
              className="flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0"
            >
              <PencilSquareIcon className="w-3.5 h-3.5" />
              Edit
            </button>
          </div>
        ) : (
          <>
            <AddressAutocomplete
              value=""
              onSelect={handleSelect}
              autoCommit
              surface="region_picker"
              unavailableHint="Address lookup is unavailable right now, so a typed address can't centre a radius. Use the cities option instead — it needs no address."
              placeholder="123 Main St, Austin, TX"
              disabled={disabled}
            />
            {hasAddress && (
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={disabled}
                  className="text-[12px] text-slate/60 hover:text-ink/70 transition-colors px-3 py-1.5"
                >
                  Cancel
                </button>
              </div>
            )}
          </>
        )}
        {showSaveToBrandKit && hasAddress && (
          <label className="flex items-center gap-2.5 mt-3 cursor-pointer">
            <Toggle checked={saveAddress} onChange={onToggleSave} disabled={disabled} label={saveLabel} />
            <span className="text-[13px] text-ink/70 leading-snug">{saveLabel}</span>
          </label>
        )}
      </div>
      <div>
        <label className="text-[11px] text-ink/50 mb-1 block">Radius</label>
        <div className="flex gap-1.5">
          {RADIUS_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onRadiusChange(r)}
              disabled={disabled}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-full border transition-colors
                ${radius === r ? "border-ink bg-coal text-cream" : "border-slate/20 text-ink/70 hover:border-slate/40"}`}
            >
              {r} mi
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StatesPanel({ selectedStates, filteredStates, search, onSearch, onToggle, disabled }) {
  return (
    <div className="space-y-2">
      {selectedStates.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedStates.map((s) => (
            <button key={s} type="button" onClick={() => onToggle(s)} disabled={disabled}
              className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-plum/10 text-plum rounded-full hover:bg-plum/20 transition-colors"
            >
              {s}
              <XMarkIcon className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}
      <input
        type="text"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="Search states..."
        disabled={disabled}
        className="w-full px-3 py-1.5 text-[13px] rounded-md border border-slate/20 bg-paper text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
      />
      <div className="grid grid-cols-6 gap-1 max-h-[140px] overflow-y-auto">
        {filteredStates.map((code) => (
          <button key={code} type="button" onClick={() => onToggle(code)} disabled={disabled}
            className={`px-2 py-1 text-[11px] rounded transition-colors text-left ${
              selectedStates.includes(code) ? "bg-plum/15 text-plum font-medium" : "text-ink/70 hover:bg-slate/10"
            }`}
          >
            {code}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CountriesPanel({ selectedCountries, countryList, onToggle, disabled }) {
  return (
    <div className="space-y-2">
      {selectedCountries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCountries.map((c) => {
            const name = countryList.find((x) => x.code === c)?.name || c;
            return (
              <button key={c} type="button" onClick={() => onToggle(c)} disabled={disabled}
                className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-plum/10 text-plum rounded-full hover:bg-plum/20 transition-colors"
              >
                {name}
                <XMarkIcon className="w-3 h-3" />
              </button>
            );
          })}
        </div>
      )}
      <div className="grid grid-cols-2 gap-1 max-h-[160px] overflow-y-auto">
        {countryList.map((country) => (
          <button key={country.code} type="button" onClick={() => onToggle(country.code)} disabled={disabled}
            className={`px-2 py-1.5 text-[12px] rounded transition-colors text-left ${
              selectedCountries.includes(country.code) ? "bg-plum/15 text-plum font-medium" : "text-ink/70 hover:bg-slate/10"
            }`}
          >
            {country.name}
          </button>
        ))}
      </div>
    </div>
  );
}
