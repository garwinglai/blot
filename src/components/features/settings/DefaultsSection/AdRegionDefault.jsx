"use client";

import { useState, useMemo, useEffect } from "react";
import { XMarkIcon, CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import { useCampaignDefaults } from "@/hooks/settings";

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
  "VA","WA","WV","WI","WY","DC",
];
const STATE_NAMES = {
  AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",
  DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",
  KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",
  MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",
  NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",
  OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",
  TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",
  WI:"Wisconsin",WY:"Wyoming",DC:"Washington DC",
};
const COUNTRY_LIST = [
  { code: "US", name: "United States" }, { code: "CA", name: "Canada" },
  { code: "GB", name: "United Kingdom" }, { code: "AU", name: "Australia" },
  { code: "NZ", name: "New Zealand" }, { code: "IE", name: "Ireland" },
  { code: "DE", name: "Germany" }, { code: "FR", name: "France" },
  { code: "ES", name: "Spain" }, { code: "IT", name: "Italy" },
  { code: "NL", name: "Netherlands" }, { code: "MX", name: "Mexico" },
  { code: "BR", name: "Brazil" }, { code: "JP", name: "Japan" },
  { code: "SG", name: "Singapore" },
];
const RADIUS_OPTIONS = [5, 10, 25, 50];

function intentToMode(intent) {
  if (!intent) return null;
  return intent.type || null;
}

/**
 * Settings → Defaults → Ad region.
 *
 * Sets business_profiles.campaign_defaults.geo so future strategist intakes
 * skip the geo card. Mirrors IntakeGeoCard's option set: local radius,
 * nationwide US, specific states, multiple countries.
 *
 * Save is explicit (button) because the local mode has multiple fields the
 * user assembles before committing; saving on every keystroke would feel
 * wrong. "Clear default" returns to "no default set" so the strategist asks
 * during intake again.
 */
export default function AdRegionDefault() {
  const { brandKit, updateBusiness } = useBrandKit();
  const { geo: defaultGeo, setSection } = useCampaignDefaults();
  const storedAddress = brandKit?.business?.address;
  const hasStoredAddress = !!(storedAddress?.lat && storedAddress?.lng);

  const savedIntent = defaultGeo?.intent || null;
  const initialMode = intentToMode(savedIntent) || (hasStoredAddress ? "local" : "nationwide");

  const [mode, setMode] = useState(initialMode);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [justSaved, setJustSaved] = useState(false);

  const [localAddress, setLocalAddress] = useState(() =>
    savedIntent?.type === "local" && savedIntent.address ? savedIntent.address
    : hasStoredAddress ? storedAddress : null
  );
  const [radius, setRadius] = useState(savedIntent?.type === "local" ? savedIntent.radius || 25 : 25);
  const [saveAddress, setSaveAddress] = useState(true);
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
    if (mode === "states") return selectedStates.length > 0;
    if (mode === "countries") return selectedCountries.length > 0;
    return true;
  }, [mode, localAddress, selectedStates, selectedCountries]);

  const buildIntent = () => {
    if (mode === "local") {
      const loc = [localAddress.city, localAddress.region].filter(Boolean).join(", ");
      return {
        type: "local",
        address: localAddress,
        radius,
        unit: "mile",
        country: localAddress.country || "US",
        states: [],
        label: `Within ${radius} mi of ${loc || localAddress.line1}`,
      };
    }
    if (mode === "states") {
      return {
        type: "states", country: "US", states: selectedStates,
        label: selectedStates.length <= 3 ? selectedStates.join(", ") : `${selectedStates.length} states`,
      };
    }
    if (mode === "countries") {
      const names = selectedCountries.map((c) => COUNTRY_LIST.find((x) => x.code === c)?.name || c);
      return {
        type: "countries", countries: selectedCountries, states: [],
        label: names.length <= 3 ? names.join(", ") : `${names.length} countries`,
      };
    }
    return { type: "nationwide", country: "US", states: [], label: "United States" };
  };

  const handleSave = async () => {
    setSaving(true); setError(null); setJustSaved(false);
    try {
      const intent = buildIntent();
      if (mode === "local" && saveAddress && !hasStoredAddress && updateBusiness && brandKit?.business) {
        await updateBusiness({ ...brandKit.business, address: localAddress });
      }
      await setSection("geo", { intent, behavior: "use_default" });
      setJustSaved(true);
    } catch (err) {
      setError(err.message || "Couldn't save default");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true); setError(null); setJustSaved(false);
    try {
      await setSection("geo", null);
    } catch (err) {
      setError(err.message || "Couldn't clear default");
    } finally {
      setSaving(false);
    }
  };

  const hasDefault = !!savedIntent;

  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-ink">Default ad region</h2>
          <p className="text-sm text-slate mt-1">
            Where Blot defaults new campaigns to show ads.
          </p>
        </div>
        {hasDefault && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-plum/10 text-plum text-[11px] font-medium shrink-0">
            <CheckCircleIcon className="w-3 h-3" />
            {savedIntent.label}
          </span>
        )}
      </div>

      <div className="space-y-0.5">
        <GeoOption id="local" label="Near my business" short="Local radius targeting"
          selected={mode === "local"} onSelect={() => setMode("local")} disabled={saving}
        >
          <LocalPanel
            address={localAddress}
            onAddressSelect={setLocalAddress}
            onAddressClear={() => setLocalAddress(null)}
            radius={radius} onRadiusChange={setRadius}
            saveAddress={saveAddress} onToggleSave={setSaveAddress}
            hasStoredAddress={hasStoredAddress} disabled={saving}
          />
        </GeoOption>
        <GeoOption id="nationwide" label="Nationwide" short="United States"
          selected={mode === "nationwide"} onSelect={() => setMode("nationwide")} disabled={saving}
        />
        <GeoOption id="states" label="Specific states" short="For regional products or compliance"
          selected={mode === "states"} onSelect={() => setMode("states")} disabled={saving}
        >
          <StatesPanel
            selectedStates={selectedStates}
            filteredStates={filteredStates}
            search={stateSearch}
            onSearch={setStateSearch}
            onToggle={(code) =>
              setSelectedStates((prev) => prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code])
            }
            disabled={saving}
          />
        </GeoOption>
        <GeoOption id="countries" label="Multiple countries" short="Expand reach internationally"
          selected={mode === "countries"} onSelect={() => setMode("countries")} disabled={saving}
        >
          <CountriesPanel
            selectedCountries={selectedCountries}
            onToggle={(code) =>
              setSelectedCountries((prev) => prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code])
            }
            disabled={saving}
          />
        </GeoOption>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-500/20 bg-red-500/10">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      )}

      <div className="mt-5 flex items-center justify-end gap-2">
        {hasDefault && (
          <button
            type="button"
            onClick={handleClear}
            disabled={saving}
            className="px-3 py-1.5 text-[13px] text-ink/65 hover:text-ink transition-colors disabled:cursor-not-allowed"
          >
            Clear default
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave || saving}
          className="px-3 py-1.5 rounded-md bg-coal text-cream text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving…" : justSaved ? "Saved" : "Save as default"}
        </button>
      </div>
    </div>
  );
}

function GeoOption({ label, short, selected, onSelect, disabled, children }) {
  return (
    <div>
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-left transition-colors
          ${selected ? "bg-coal/5" : "hover:bg-slate/5"}
          ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <span className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
          ${selected ? "border-ink" : "border-slate/30"}`}
        >
          {selected && <span className="w-2 h-2 rounded-full bg-coal" />}
        </span>
        <span className="text-[13px] font-medium text-ink w-36 shrink-0">{label}</span>
        <span className="text-[12px] text-ink/55 flex-1 truncate">{short}</span>
      </button>
      {selected && children && <div className="pl-7 pr-2 py-2">{children}</div>}
    </div>
  );
}

function LocalPanel({ address, onAddressSelect, onAddressClear, radius, onRadiusChange, saveAddress, onToggleSave, hasStoredAddress, disabled }) {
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
      {address?.lat && !hasStoredAddress && (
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

function StatesPanel({ selectedStates, filteredStates, search, onSearch, onToggle, disabled }) {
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

function CountriesPanel({ selectedCountries, onToggle, disabled }) {
  return (
    <div className="space-y-2">
      {selectedCountries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCountries.map((c) => {
            const name = COUNTRY_LIST.find((x) => x.code === c)?.name || c;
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
        {COUNTRY_LIST.map((country) => (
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
