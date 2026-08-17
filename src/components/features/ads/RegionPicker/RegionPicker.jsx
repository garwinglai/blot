"use client";

import { useState, useMemo, useEffect } from "react";
import {
  US_STATES, STATE_NAMES, COUNTRY_LIST,
  intentToMode, buildIntent,
} from "./regionConstants";
import { GeoOption, LocalPanel, StatesPanel, CountriesPanel } from "./RegionPanels";
import CitiesPanel from "./CitiesPanel";

/**
 * The four-option region targeting picker (Near my business / Nationwide /
 * Specific states / Multiple countries). Shared by the Brand Kit region block
 * and the plan-brief Region editor so both stay identical.
 *
 * Owns the selection state and reports the resulting geo intent up via onChange
 * — `{ intent, canSave, localAddress, saveAddressToBrandKit }`. Persistence
 * (saving a default, writing the address to the brand kit) is the parent's job.
 *
 * Pass a STABLE onChange (e.g. a useState setter) — it's called from an effect.
 *
 * @param {Object} props
 * @param {Object|null} props.initialIntent  prior geo intent to prefill from
 * @param {Object|null} props.storedAddress  brand-kit address ({lat,lng,...}) for the local default
 * @param {Function} props.onChange          (selection) => void
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.showSaveToBrandKit]  show the "save address to brand kit" checkbox
 */
export default function RegionPicker({
  initialIntent = null,
  storedAddress = null,
  onChange,
  disabled = false,
  showSaveToBrandKit = true,
  saveLabel,
}) {
  const hasStoredAddress = !!(storedAddress?.lat && storedAddress?.lng);
  const savedIntent = initialIntent;
  const initialMode = intentToMode(savedIntent) || (hasStoredAddress ? "local" : "nationwide");

  const [mode, setMode] = useState(initialMode);
  const [localAddress, setLocalAddress] = useState(() =>
    savedIntent?.type === "local" && savedIntent.address ? savedIntent.address
    : hasStoredAddress ? storedAddress : null
  );
  const [radius, setRadius] = useState(savedIntent?.type === "local" ? savedIntent.radius || 25 : 25);
  // Default the "save as default" toggle on only when there's no default address
  // yet — so a fresh pick becomes the default, but an existing one isn't
  // overwritten unless the user explicitly opts in.
  const [saveAddress, setSaveAddress] = useState(!hasStoredAddress);
  const [selectedCities, setSelectedCities] = useState(savedIntent?.type === "cities" ? savedIntent.cities || [] : []);
  const [selectedStates, setSelectedStates] = useState(savedIntent?.type === "states" ? savedIntent.states || [] : []);
  const [stateSearch, setStateSearch] = useState("");
  const [selectedCountries, setSelectedCountries] = useState(savedIntent?.type === "countries" ? savedIntent.countries || ["US"] : ["US"]);

  useEffect(() => {
    if (!localAddress && hasStoredAddress) setLocalAddress(storedAddress);
  }, [hasStoredAddress, storedAddress, localAddress]);

  const filteredStates = stateSearch
    ? US_STATES.filter((s) =>
        STATE_NAMES[s].toLowerCase().includes(stateSearch.toLowerCase()) ||
        s.toLowerCase().includes(stateSearch.toLowerCase())
      )
    : US_STATES;

  const canSave = useMemo(() => {
    if (mode === "local") return !!(localAddress?.lat && localAddress?.lng);
    if (mode === "cities") return selectedCities.length > 0;
    if (mode === "states") return selectedStates.length > 0;
    if (mode === "countries") return selectedCountries.length > 0;
    return true;
  }, [mode, localAddress, selectedCities, selectedStates, selectedCountries]);

  const intent = useMemo(
    () => buildIntent({ mode, localAddress, radius, selectedStates, selectedCountries, selectedCities }),
    [mode, localAddress, radius, selectedStates, selectedCountries, selectedCities],
  );

  useEffect(() => {
    onChange?.({
      intent: canSave ? intent : null,
      canSave,
      localAddress,
      // The toggle drives this directly now — no hidden `hasStoredAddress` gate,
      // so the user can re-save/update their default address, not just set it once.
      saveAddressToBrandKit: saveAddress,
    });
  }, [intent, canSave, localAddress, saveAddress, onChange]);

  return (
    <div className="space-y-0.5">
      <GeoOption id="local" label="Near my business" short="Local radius targeting"
        selected={mode === "local"} onSelect={() => setMode("local")} disabled={disabled}
      >
        <LocalPanel
          address={localAddress}
          onAddressSelect={setLocalAddress}
          radius={radius} onRadiusChange={setRadius}
          saveAddress={saveAddress} onToggleSave={setSaveAddress}
          showSaveToBrandKit={showSaveToBrandKit} saveLabel={saveLabel} disabled={disabled}
        />
      </GeoOption>
      {/* Sits directly under "Near my business" because it is the same intent —
          reach people around where we operate — minus the street address that a
          service business often has no reason to have. */}
      <GeoOption id="cities" label="Cities I serve" short="Whole cities or a metro, no address needed"
        selected={mode === "cities"} onSelect={() => setMode("cities")} disabled={disabled}
      >
        <CitiesPanel
          selectedCities={selectedCities}
          onAdd={(c) => setSelectedCities((prev) => [...prev, c])}
          onRemove={(c) => setSelectedCities((prev) => prev.filter(
            (s) => !(s.name === c.name && (s.region || "") === (c.region || "")),
          ))}
          disabled={disabled}
        />
      </GeoOption>
      <GeoOption id="nationwide" label="Nationwide" short="United States"
        selected={mode === "nationwide"} onSelect={() => setMode("nationwide")} disabled={disabled}
      />
      <GeoOption id="states" label="Specific states" short="For regional products or compliance"
        selected={mode === "states"} onSelect={() => setMode("states")} disabled={disabled}
      >
        <StatesPanel
          selectedStates={selectedStates}
          filteredStates={filteredStates}
          search={stateSearch}
          onSearch={setStateSearch}
          onToggle={(code) =>
            setSelectedStates((prev) => prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code])
          }
          disabled={disabled}
        />
      </GeoOption>
      <GeoOption id="countries" label="Multiple countries" short="Expand reach internationally"
        selected={mode === "countries"} onSelect={() => setMode("countries")} disabled={disabled}
      >
        <CountriesPanel
          selectedCountries={selectedCountries}
          countryList={COUNTRY_LIST}
          onToggle={(code) =>
            setSelectedCountries((prev) => prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code])
          }
          disabled={disabled}
        />
      </GeoOption>
    </div>
  );
}
