/**
 * Per-column filters for the prospects table.
 *
 * ⚠️ THE SIZE BANDS ARE NOT ARBITRARY — they come from reading the first sweep
 * (1,014 businesses, 2026-09-02). 64% of it was ICP-shaped and the rest was
 * noise of three distinct kinds, so the bands are cut to isolate them:
 *   under 500   — 133 rows, too small or dormant, probably not spending
 *   500-150k    — 647 rows, the actual avatar ($50-200k/mo owner-operators)
 *   over 1M     —  67 rows, Amazon / SHEIN / Walmart / L'Oréal / Temu, who have
 *                  in-house teams and will never buy
 * "Right size" is the band worth working, and it is the whole point of the filter.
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

/** Apply every active filter. Pure, so it is cheap to test and cheap to run. */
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
