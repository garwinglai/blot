/**
 * What a website crawl came back without.
 *
 * ⚠️ Computed ONCE, from the crawl's own output, and never re-derived from
 * whatever the fields hold later. The banner this feeds says "we couldn't pull
 * these from your site" — a claim about an event, so only a reading taken at
 * that event can answer it. Reading it off live state was the bug: an owner who
 * deleted their own voice examples got told the crawl had missed them.
 *
 * Nothing is stored. The gaps belong to the moment the import finished, so a
 * reload clears them and a re-import takes a fresh reading.
 */

const isBlankText = (value) => !String(value || "").trim();
const isEmptyList = (value) => !Array.isArray(value) || value.length === 0;

/**
 * Every field a crawl is expected to fill, and how to tell it came back empty.
 * Keyed by storage column so both callers — the signed-in import response and
 * the lead row — hand in the same names.
 */
const FIELDS = {
  business_description: (kit) => isBlankText(kit.business?.business_description),
  target_audience: (kit) => isBlankText(kit.business?.target_audience),
  industry: (kit) => isBlankText(kit.business?.industry),
  brand_voice: (kit) => isEmptyList(kit.brand_voice),
  brand_voice_examples: (kit) => isEmptyList(kit.brand_voice_examples),
  positioning_notes: (kit) => isBlankText(kit.positioning_notes),
  pain_points: (kit) => isEmptyList(kit.pain_points),
  use_cases: (kit) => isEmptyList(kit.use_cases),
};

/**
 * Which fields each tab can actually fix, and what that tab calls them. A scope
 * names only its own: pointing at a field the page does not have is a dead end.
 *
 * `target_audience` appears twice on purpose. It is "audience" beside the
 * business description and "who they are" beside the pain points.
 */
const SCOPE_LABELS = {
  business: {
    business_description: "description",
    target_audience: "audience",
    industry: "industry",
  },
  brand: { brand_voice: "tone of voice" },
  voice: { brand_voice_examples: "brand voice examples", positioning_notes: "positioning" },
  avatar: { target_audience: "who they are", pain_points: "pain points", use_cases: "use cases" },
};

/**
 * ⚠️ A withheld field is not a gap. On /start the pain points and use cases are
 * stripped server-side before the row reaches the browser, so both arrays
 * arrive empty even when Blot found them. Named as the lead panel lists them.
 */
const WITHHELD_COLUMNS = { painPoints: "pain_points", useCases: "use_cases" };

/** The crawl's empty fields, as column keys. `null` input means no crawl ran. */
export function scrapeGapsFrom(kit, { withheld = [] } = {}) {
  if (!kit) return [];
  const hidden = new Set(withheld.map((key) => WITHHELD_COLUMNS[key] || key));
  return Object.keys(FIELDS).filter((key) => !hidden.has(key) && FIELDS[key](kit));
}

/** The gaps one tab owns, in that tab's words. Order follows SCOPE_LABELS. */
export function gapLabelsForScope(gaps, scope) {
  const labels = SCOPE_LABELS[scope];
  if (!labels || !Array.isArray(gaps)) return [];
  return Object.keys(labels)
    .filter((key) => gaps.includes(key))
    .map((key) => labels[key]);
}
