"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { RADIUS_OPTIONS } from "./regionConstants";

// Presentational sub-panels for RegionPicker. Extracted verbatim from
// AdRegionDefault so Settings and the plan-brief editor render identically.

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

export function LocalPanel({ address, onAddressSelect, onAddressClear, radius, onRadiusChange, saveAddress, onToggleSave, hasStoredAddress, showSaveToBrandKit, disabled }) {
  const displayedLine1 = address?.line1 || "";
  const locationLabel = address ? [address.city, address.region, address.postal_code].filter(Boolean).join(", ") : "";
  return (
    <div className="space-y-3">
      <div>
        <label className="text-[11px] text-ink/50 mb-1 block">Address</label>
        <AddressAutocomplete
          value={displayedLine1}
          onSelect={onAddressSelect}
          onTextChange={(v) => { if (!v) onAddressClear(); }}
          placeholder="123 Main St, Austin, TX"
          disabled={disabled}
        />
        {locationLabel && address?.lat && (
          <p className="text-[11px] text-ink/45 leading-snug mt-1">{locationLabel}</p>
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
      {showSaveToBrandKit && address?.lat && !hasStoredAddress && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={saveAddress}
            onChange={(e) => onToggleSave(e.target.checked)}
            disabled={disabled}
            className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
          />
          <span className="text-[12px] text-ink/65 leading-snug">
            Save this address to your brand kit so Blot can reuse it for future campaigns.
          </span>
        </label>
      )}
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
