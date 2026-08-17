// Shared region-targeting constants + intent builder. Used by the Settings
// "Default ad region" panel and the plan-brief Region editor so both offer the
// identical option set and produce the identical geo intent shape.

export const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
  "VA","WA","WV","WI","WY","DC",
];

export const STATE_NAMES = {
  AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",
  DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",
  KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",
  MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",
  NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",
  OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",
  TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",
  WI:"Wisconsin",WY:"Wyoming",DC:"Washington DC",
};

export const COUNTRY_LIST = [
  { code: "US", name: "United States" }, { code: "CA", name: "Canada" },
  { code: "GB", name: "United Kingdom" }, { code: "AU", name: "Australia" },
  { code: "NZ", name: "New Zealand" }, { code: "IE", name: "Ireland" },
  { code: "DE", name: "Germany" }, { code: "FR", name: "France" },
  { code: "ES", name: "Spain" }, { code: "IT", name: "Italy" },
  { code: "NL", name: "Netherlands" }, { code: "MX", name: "Mexico" },
  { code: "BR", name: "Brazil" }, { code: "JP", name: "Japan" },
  { code: "SG", name: "Singapore" },
];

export const RADIUS_OPTIONS = [5, 10, 25, 50];

export function intentToMode(intent) {
  if (!intent) return null;
  return intent.type || null;
}

/**
 * Build a geo intent (the shape stored in campaign_defaults.geo.intent) from the
 * picker's current selection. Returns null when the selection isn't complete.
 */
export function buildIntent({ mode, localAddress, radius, selectedStates, selectedCountries, selectedCities }) {
  // Cities need no address and no coordinates, which is the whole reason this
  // option exists: it is the local shape available to a business that never
  // saved a street address. Entries carry the Meta key when the picker resolved
  // one, and always carry the name + region so push can resolve it later.
  if (mode === "cities") {
    if (!selectedCities?.length) return null;
    const names = selectedCities.map((c) => c.name);
    return {
      type: "cities",
      cities: selectedCities.map((c) => ({
        name: c.name,
        region: c.region || "",
        country: c.country || "US",
        ...(c.key ? { key: String(c.key) } : {}),
      })),
      states: [],
      label: names.length <= 3 ? names.join(", ") : `${names.length} cities`,
    };
  }
  if (mode === "local") {
    if (!(localAddress?.lat && localAddress?.lng)) return null;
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
    if (!selectedStates?.length) return null;
    return {
      type: "states", country: "US", states: selectedStates,
      label: selectedStates.length <= 3 ? selectedStates.join(", ") : `${selectedStates.length} states`,
    };
  }
  if (mode === "countries") {
    if (!selectedCountries?.length) return null;
    const names = selectedCountries.map((c) => COUNTRY_LIST.find((x) => x.code === c)?.name || c);
    return {
      type: "countries", countries: selectedCountries, states: [],
      label: names.length <= 3 ? names.join(", ") : `${names.length} countries`,
    };
  }
  return { type: "nationwide", country: "US", states: [], label: "United States" };
}
