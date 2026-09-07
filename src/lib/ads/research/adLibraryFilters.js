/**
 * The Ad Library search filters, and only the ones Meta's data actually answers.
 *
 * ⚠️ EVERY OPTION HERE WAS PROBED AGAINST THE LIVE PROVIDER ON 2026-09-01, using
 * "protein powder" / US, and only the ones that CHANGED the result set survived:
 *
 *   media_type=IMAGE_AND_MEME → 0 of 30 ads carried video (baseline: 15) ✓
 *   media_type=MEME           → a different first page entirely             ✓
 *   status=INACTIVE           → 0 of 30 live (baseline: 30 of 30)           ✓
 *   status=ALL                → 13 of 30 live                               ✓
 *   country=GB                → its own corpus                              ✓
 *   languages=es              → byte-identical to baseline                  ✗
 *   platform=INSTAGRAM        → byte-identical to baseline                  ✗
 *
 * Meta's own library offers language, platform and advertiser. Ours cannot, and
 * shipping a control that silently does nothing is worse than shipping none: the
 * owner reads the unchanged grid as the filtered answer. If the provider gains
 * them later, re-probe before adding — "the API takes the param" is not the test,
 * "the results move" is.
 *
 * ⚠️ THE DEFAULTS ARE THE PROVIDER'S OWN. ACTIVE because a stopped ad is not
 * evidence of anything working, which is the premise of showing run length; US
 * because reading a rival's global library reports ads nobody in their market can
 * see (measured on Allbirds: 0 US, 30 worldwide).
 */

export const AD_LIBRARY_DEFAULTS = { country: "US", mediaType: "ALL", status: "ACTIVE" };

/**
 * The markets an owner in our band actually buys in.
 *
 * ⚠️ NOT EVERY COUNTRY META LISTS. Meta's own picker is a 200-entry dropdown,
 * which for a $50-200k/month owner-operator is 195 rows of noise around the four
 * they sell in. Anything missing is a keyword search away in Meta's own library,
 * and a shorter list is readable at a glance.
 */
const COUNTRIES = [
  ["US", "United States"], ["CA", "Canada"], ["GB", "United Kingdom"],
  ["AU", "Australia"], ["NZ", "New Zealand"], ["IE", "Ireland"],
  ["DE", "Germany"], ["FR", "France"], ["NL", "Netherlands"], ["SE", "Sweden"],
];

/**
 * ⚠️ COUNTRY IS THE ONLY GROUP LEFT, AND THE OTHER TWO WERE MOVED, NOT DROPPED.
 * Active status is now a control in AdLibraryToolbar, beside the filters it
 * belongs with — it was the one thing in this popover an owner reached for often,
 * and it was two clicks behind a button labelled "Filters". Media type went to
 * the toolbar's Format control as a FREE view filter: one unfiltered search
 * covers every format, so narrowing to video client-side costs nothing where
 * narrowing the search costs a call and throws away the images it already
 * fetched. Country stays here because it is genuinely rare — most owners set it
 * once, if ever.
 *
 * `mediaType` remains in AD_LIBRARY_DEFAULTS at "ALL" on purpose: searches still
 * send it, cursors are still filed under it, and nothing in the UI can move it.
 */
export const AD_LIBRARY_GROUPS = [
  {
    key: "country",
    label: "Country",
    options: COUNTRIES.map(([key, label]) => ({ key, label })),
  },
];

/**
 * How many filters are set to something other than the default.
 *
 * ⚠️ IT COUNTS DEVIATIONS, NOT FILTERS. All three always have a value, so
 * counting values would badge "3" on a search nobody narrowed — which tells the
 * owner nothing and makes the badge permanent furniture.
 */
export function activeFilterCount(value = {}) {
  return Object.entries(AD_LIBRARY_DEFAULTS)
    .filter(([k, d]) => (value[k] ?? d) !== d).length;
}

/** Merge a partial value onto the defaults, so a missing key is never undefined. */
export function withDefaults(value = {}) {
  return { ...AD_LIBRARY_DEFAULTS, ...value };
}
