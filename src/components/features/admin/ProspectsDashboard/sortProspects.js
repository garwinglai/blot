/**
 * Column definitions and sorting for the prospects table.
 *
 * ⚠️ EACH COLUMN'S FIRST CLICK GOES THE USEFUL WAY, NOT ALWAYS ASCENDING. A
 * worklist sorted "smallest business first" or "already contacted first" is the
 * answer nobody wants, and making people click twice to get the obvious view is
 * the sort being wrong rather than the user being slow. So: names open A-Z,
 * numbers open biggest-first, and checkboxes open with the ticked ones on top.
 */

export const COLUMNS = [
  { key: "index", label: "#", align: "left", sortable: true, dir: "asc", width: "w-12" },
  { key: "page_name", label: "Business", align: "left", sortable: true, dir: "asc" },
  { key: "page_likes", label: "Page likes", align: "right", sortable: true, dir: "desc" },
  { key: "adlib", label: "Ad library", align: "left", sortable: false },
  { key: "instagram_handle", label: "Instagram", align: "left", sortable: true, dir: "desc" },
  { key: "tiktok_handle", label: "TikTok page", align: "left", sortable: true, dir: "desc" },
  { key: "linkedin_slug", label: "LinkedIn page", align: "left", sortable: true, dir: "desc" },
  { key: "contacted", label: "Contacted", align: "center", sortable: true, dir: "desc" },
  { key: "contacted_linkedin", label: "LinkedIn", align: "center", sortable: true, dir: "desc" },
  { key: "contacted_instagram", label: "IG", align: "center", sortable: true, dir: "desc" },
  { key: "contacted_tiktok", label: "TikTok", align: "center", sortable: true, dir: "desc" },
  { key: "replied", label: "Replied", align: "center", sortable: true, dir: "desc" },
];

const BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

/** The direction a fresh click on this column should use. */
export function defaultDir(key) {
  return BY_KEY[key]?.dir || "asc";
}

/** Comparable value for one row. Nulls always sort last, both directions. */
function value(row, key) {
  if (key === "instagram_handle") {
    // "" means "we looked and there is none" — that is a real answer and ranks
    // between a handle and never-checked, so the column sorts into three bands.
    if (row.instagram_handle) return 2;
    return row.instagram_handle === "" ? 1 : 0;
  }
  // Present-or-not is the only useful order for a handle column.
  if (key === "tiktok_handle" || key === "linkedin_slug") return row[key] ? 1 : 0;
  if (key === "page_likes") return Number.isFinite(row.page_likes) ? row.page_likes : null;
  if (key.startsWith("contacted") || key === "replied") return row[key] ? 1 : 0;
  if (key === "page_name") return String(row.page_name || "").toLowerCase();
  return null;
}

/**
 * @param {Array} rows — already in their stored order (likes desc)
 * @param {string|null} key — column to sort by, or null for stored order
 * @param {"asc"|"desc"} dir
 */
export function sortProspects(rows, key, dir = "asc") {
  if (!key || key === "index" || !BY_KEY[key]?.sortable) {
    return dir === "desc" ? [...rows].reverse() : rows;
  }
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = value(a, key), y = value(b, key);
    // Nulls last regardless of direction: an unknown is not "the smallest".
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    if (x === y) return String(a.page_name).localeCompare(String(b.page_name));
    return x > y ? sign : -sign;
  });
}
