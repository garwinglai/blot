/**
 * Per-column filters for the prospects table.
 *
 * Size bands, by page likes:
 *   under 500  : too small or dormant, probably not spending
 *   500-150k   : the avatar ($50-200k/mo owner-operators). "Right size".
 *   over 1M    : giant brands with in-house teams, will never buy
 */

export const SIZE_BANDS = [
  { key: "all", label: "All sizes" },
  { key: "icp", label: "Right size (500-150k)" },
  { key: "tiny", label: "Under 500" },
  { key: "large", label: "150k - 1M" },
  { key: "giant", label: "Over 1M" },
];

export const IG_STATES = [
  { key: "all", label: "All" },
  { key: "has", label: "Has handle" },
  { key: "none", label: "Checked, none" },
  { key: "unchecked", label: "Not checked" },
];

export const YES_NO = [
  { key: "all", label: "All" },
  { key: "yes", label: "Yes" },
  { key: "no", label: "No" },
];

export const EMPTY_FILTERS = {
  page_name: "",
  page_likes: "all",
  instagram_handle: "all",
  tiktok_handle: "all",
  linkedin_slug: "all",
  contacted: "all",
  contacted_linkedin: "all",
  contacted_instagram: "all",
  contacted_tiktok: "all",
  replied: "all",
};

function inBand(likes, band) {
  if (band === "all") return true;
  // An unknown size cannot be claimed for any band — it is absent, not small.
  if (!Number.isFinite(likes)) return false;
  if (band === "icp") return likes >= 500 && likes <= 150000;
  if (band === "tiny") return likes < 500;
  if (band === "large") return likes > 150000 && likes <= 1000000;
  return likes > 1000000;
}

function igMatches(handle, state) {
  if (state === "all") return true;
  if (state === "has") return Boolean(handle);
  // "" is a resolved miss; null is never-checked. They are different answers.
  if (state === "none") return handle === "";
  return handle === null || handle === undefined;
}

const boolMatches = (v, state) => state === "all" || (state === "yes" ? Boolean(v) : !v);

/** Apply every active filter. Pure. */
export function filterProspects(rows, f = EMPTY_FILTERS) {
  const q = f.page_name.trim().toLowerCase();
  return rows.filter((r) =>
    (!q || r.page_name?.toLowerCase().includes(q) || r.category?.toLowerCase().includes(q)) &&
    inBand(r.page_likes, f.page_likes) &&
    igMatches(r.instagram_handle, f.instagram_handle) &&
    boolMatches(r.tiktok_handle, f.tiktok_handle) &&
    boolMatches(r.linkedin_slug, f.linkedin_slug) &&
    boolMatches(r.contacted, f.contacted) &&
    boolMatches(r.contacted_linkedin, f.contacted_linkedin) &&
    boolMatches(r.contacted_instagram, f.contacted_instagram) &&
    boolMatches(r.contacted_tiktok, f.contacted_tiktok) &&
    boolMatches(r.replied, f.replied));
}

/** Is anything actually filtering? Drives the "clear" affordance. */
export function isFiltered(f) {
  return Object.entries(f).some(([k, v]) => v !== EMPTY_FILTERS[k]);
}
