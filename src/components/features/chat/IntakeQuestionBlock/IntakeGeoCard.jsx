"use client";

import { useState, useMemo, useEffect } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { AddressAutocomplete } from "@/components/ui/AddressAutocomplete";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import IntakeFooter from "./IntakeFooter";

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
  "VA","WA","WV","WI","WY","DC",
];

const STATE_NAMES = {
  AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",
  CO:"Colorado",CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",
  HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",
  KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",
  MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",
  NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",
  NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",
  OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",
  SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",
  VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",
  DC:"Washington DC",
};

// Short country list for the Multiple Countries option. Focused on Meta's
// highest-volume English-speaking + Tier-1 markets; users can ask to add more.
const COUNTRY_LIST = [
  { code: "US", name: "United States" },
  { code: "CA", name: "Canada" },
  { code: "GB", name: "United Kingdom" },
  { code: "AU", name: "Australia" },
  { code: "NZ", name: "New Zealand" },
  { code: "IE", name: "Ireland" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "ES", name: "Spain" },
  { code: "IT", name: "Italy" },
  { code: "NL", name: "Netherlands" },
  { code: "MX", name: "Mexico" },
  { code: "BR", name: "Brazil" },
  { code: "JP", name: "Japan" },
  { code: "SG", name: "Singapore" },
];

// Industries where a physical address and radius targeting typically make sense.
const LOCAL_INDUSTRIES = [
  "restaurant", "cafe", "bar", "salon", "barbershop", "spa", "dentist", "medical",
  "veterinarian", "gym", "fitness", "yoga", "law", "accountant", "real_estate",
  "home_services", "plumber", "electrician", "contractor", "retail", "auto",
];

const RADIUS_OPTIONS = [5, 10, 25, 50];
const DEFAULT_RADIUS = 25;

/**
 * Recommend a radius (miles) based on industry-typical travel distance.
 * Returns one of the RADIUS_OPTIONS values (5, 10, 25, 50) so the preselected
 * chip matches a real choice the user can see. Falls back to 25 when nothing
 * matches. Practitioner norms, not hard rules — users can always override.
 */
function inferRadius(industry) {
  const i = (industry || "").toLowerCase();
  // Hyperlocal — foot-traffic businesses where customers come to you.
  if (/restaurant|cafe|coffee|bar\b|pub|eatery|bakery|deli|diner/.test(i)) return 10;
  if (/salon|barber|spa|nails|hair|beauty|tattoo/.test(i)) return 10;
  if (/gym|fitness|yoga|pilates|crossfit|studio/.test(i)) return 10;
  // Medium-range — specialized services people travel for.
  if (/dentist|dental|medical|clinic|hospital|vet|veterinary|doctor|physician|chiropract|optometr/.test(i)) return 25;
  if (/auto|mechanic|detailing|car wash|body shop|tire/.test(i)) return 25;
  if (/retail|store|boutique|shop/.test(i)) return 25;
  // Wide-range — professional + service-area businesses (you travel to them).
  if (/law|lawyer|attorney|legal|accountant|cpa|tax|bookkeep|real estate|realtor|realty/.test(i)) return 50;
  if (/plumb|electric|hvac|contractor|handyman|landscap|roofing|pest|home service|cleaning service/.test(i)) return 50;
  return DEFAULT_RADIUS;
}

function inferDefault(industry, hasAddress) {
  const i = (industry || "").toLowerCase();
  if (LOCAL_INDUSTRIES.some((l) => i.includes(l)) && hasAddress) return "local";
  return "nationwide";
}

/**
 * Step 6: Geo targeting — Rams-style radio list with inline expansion.
 * Four options: Local (address + radius), Nationwide (US default),
 * Specific states, Multiple countries. Blot pre-picks based on brand-kit
 * industry + address availability. Address typed inline can be saved back
 * to the brand kit via the checkbox at the bottom of the Local section.
 */
export default function IntakeGeoCard({ previousData, onSelect, onPrev, onChatAbout, disabled }) {
  const { brandKit, updateBusiness } = useBrandKit();
  const storedAddress = brandKit?.business?.address;
  const hasStoredAddress = !!(storedAddress?.lat && storedAddress?.lng);
  const industry = brandKit?.business?.industry;

  const recommended = useMemo(() => inferDefault(industry, hasStoredAddress), [industry, hasStoredAddress]);

  const [mode, setMode] = useState(previousData?.type || recommended);

  // Local state
  const [localAddress, setLocalAddress] = useState(() => {
    if (previousData?.type === "local" && previousData.address) return previousData.address;
    if (hasStoredAddress) return storedAddress;
    return null;
  });
  // Radius seeded from practitioner norms per industry (hyperlocal 10mi for
  // food/salon/gym, 25mi for medical/retail, 50mi for pro services and home
  // services). User's previously-saved choice always wins.
  const recommendedRadius = useMemo(() => inferRadius(industry), [industry]);
  const [radius, setRadius] = useState(previousData?.radius || recommendedRadius);
  const [saveAddress, setSaveAddress] = useState(true);

  // Hydrate address from brand kit once it loads (covers the case where
  // brandKit is slow to arrive and mount picks up the null).
  useEffect(() => {
    if (!localAddress && hasStoredAddress) setLocalAddress(storedAddress);
  }, [hasStoredAddress, storedAddress, localAddress]);

  // States state
  const [selectedStates, setSelectedStates] = useState(previousData?.states || []);
  const [stateSearch, setStateSearch] = useState("");

  // Countries state
  const [selectedCountries, setSelectedCountries] = useState(previousData?.countries || ["US"]);

  // "Save as my default for future campaigns" — when checked, the parent
  // intake submitter mirrors the geo intent into business_profiles.campaign_defaults
  // so future conversations skip this card. Default unchecked = apply once.
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const toggleState = (code) => {
    setSelectedStates((prev) => prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]);
  };
  const toggleCountry = (code) => {
    setSelectedCountries((prev) => prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]);
  };

  const filteredStates = stateSearch
    ? US_STATES.filter((s) =>
        STATE_NAMES[s].toLowerCase().includes(stateSearch.toLowerCase()) ||
        s.toLowerCase().includes(stateSearch.toLowerCase())
      )
    : US_STATES;

  const canContinue = (() => {
    if (mode === "local") return !!(localAddress?.lat && localAddress?.lng);
    if (mode === "states") return selectedStates.length > 0;
    if (mode === "countries") return selectedCountries.length > 0;
    return true; // nationwide
  })();

  const handleContinue = () => {
    if (mode === "local") {
      const loc = [localAddress.city, localAddress.region].filter(Boolean).join(", ");
      // Save to brand kit if the user opted in and the address differs from stored
      if (saveAddress && updateBusiness && brandKit?.business) {
        updateBusiness({ ...brandKit.business, address: localAddress });
      }
      onSelect({
        type: "local",
        address: localAddress,
        radius,
        unit: "mile",
        // Keep country + states for downstream compatibility; Meta's custom
        // location already carries the actual targeting so these are just metadata.
        country: localAddress.country || "US",
        states: [],
        label: `Within ${radius} mi of ${loc || localAddress.line1}`,
        save_as_default: saveAsDefault,
      });
      return;
    }
    if (mode === "states") {
      onSelect({
        type: "states",
        country: "US",
        states: selectedStates,
        label: selectedStates.length <= 3
          ? selectedStates.join(", ")
          : `${selectedStates.length} states`,
        save_as_default: saveAsDefault,
      });
      return;
    }
    if (mode === "countries") {
      const names = selectedCountries.map((c) => COUNTRY_LIST.find((x) => x.code === c)?.name || c);
      onSelect({
        type: "countries",
        countries: selectedCountries,
        states: [],
        label: names.length <= 3 ? names.join(", ") : `${names.length} countries`,
        save_as_default: saveAsDefault,
      });
      return;
    }
    // Nationwide
    onSelect({ type: "nationwide", country: "US", states: [], label: "United States", save_as_default: saveAsDefault });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        <GeoOption
          id="local"
          label="Near my business"
          short="Local radius targeting"
          selected={mode === "local"}
          recommended={recommended === "local"}
          onSelect={() => setMode("local")}
          disabled={disabled}
        >
          <LocalPanel
            address={localAddress}
            onAddressSelect={setLocalAddress}
            onAddressClear={() => setLocalAddress(null)}
            radius={radius}
            onRadiusChange={setRadius}
            saveAddress={saveAddress}
            onToggleSave={setSaveAddress}
            hasStoredAddress={hasStoredAddress}
            disabled={disabled}
          />
        </GeoOption>

        <GeoOption
          id="nationwide"
          label="Nationwide"
          short="United States"
          selected={mode === "nationwide"}
          recommended={recommended === "nationwide"}
          onSelect={() => setMode("nationwide")}
          disabled={disabled}
        />

        <GeoOption
          id="states"
          label="Specific states"
          short="For regional products or compliance"
          selected={mode === "states"}
          recommended={false}
          onSelect={() => setMode("states")}
          disabled={disabled}
        >
          <StatesPanel
            selectedStates={selectedStates}
            filteredStates={filteredStates}
            search={stateSearch}
            onSearch={setStateSearch}
            onToggle={toggleState}
            disabled={disabled}
          />
        </GeoOption>

        <GeoOption
          id="countries"
          label="Multiple countries"
          short="Expand reach internationally"
          selected={mode === "countries"}
          recommended={false}
          onSelect={() => setMode("countries")}
          disabled={disabled}
        >
          <CountriesPanel
            selectedCountries={selectedCountries}
            onToggle={toggleCountry}
            disabled={disabled}
          />
        </GeoOption>
      </div>

      <label className="flex items-start gap-2 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={saveAsDefault}
          onChange={(e) => setSaveAsDefault(e.target.checked)}
          disabled={disabled}
          className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
        />
        <span className="text-[12px] leading-snug">
          <span className="text-ink/80">Save as default</span>
          <span className="text-ink/45"> · Can edit in settings</span>
        </span>
      </label>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueDisabled={!canContinue}
        disabled={disabled}
      />
    </div>
  );
}

function GeoOption({ label, short, selected, recommended, onSelect, disabled, children }) {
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
        <span
          className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
            ${selected ? "border-ink" : "border-slate/30"}`}
        >
          {selected && <span className="w-2 h-2 rounded-full bg-coal" />}
        </span>
        <span className="text-[13px] font-medium text-ink w-36 shrink-0">{label}</span>
        <span className="text-[12px] text-ink/55 flex-1 truncate">{short}</span>
        {recommended && (
          <span className="text-[11px] text-plum/75 font-medium shrink-0">Blot recommends</span>
        )}
      </button>
      {selected && children && (
        <div className="pl-7 pr-2 py-2">{children}</div>
      )}
    </div>
  );
}

function LocalPanel({
  address, onAddressSelect, onAddressClear, radius, onRadiusChange,
  saveAddress, onToggleSave, hasStoredAddress, disabled,
}) {
  const displayedLine1 = address?.line1 || "";
  const locationLabel = address
    ? [address.city, address.region, address.postal_code].filter(Boolean).join(", ")
    : "";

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
          <p className="text-[11px] text-ink/45 leading-snug mt-1">
            {locationLabel}
          </p>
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
                ${radius === r
                  ? "border-ink bg-coal text-cream"
                  : "border-slate/20 text-ink/70 hover:border-slate/40"
                }`}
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
            <button
              key={s}
              type="button"
              onClick={() => onToggle(s)}
              disabled={disabled}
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
          <button
            key={code}
            type="button"
            onClick={() => onToggle(code)}
            disabled={disabled}
            className={`px-2 py-1 text-[11px] rounded transition-colors text-left ${
              selectedStates.includes(code)
                ? "bg-plum/15 text-plum font-medium"
                : "text-ink/70 hover:bg-slate/10"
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
              <button
                key={c}
                type="button"
                onClick={() => onToggle(c)}
                disabled={disabled}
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
          <button
            key={country.code}
            type="button"
            onClick={() => onToggle(country.code)}
            disabled={disabled}
            className={`px-2 py-1.5 text-[12px] rounded transition-colors text-left ${
              selectedCountries.includes(country.code)
                ? "bg-plum/15 text-plum font-medium"
                : "text-ink/70 hover:bg-slate/10"
            }`}
          >
            {country.name}
          </button>
        ))}
      </div>
    </div>
  );
}
